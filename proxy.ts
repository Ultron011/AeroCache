import { serve } from "bun";
import { initCacheDb, getCacheRecords, saveToCache } from "./cache_db";
import { getEmbedding, cosineSimilarity, bufferToVector } from "./embeddings";

initCacheDb();

const UPSTREAM_URL = "https://api.openai.com";
const CACHE_THRESHOLD = 0.75;

/**
 * Normalizes message histories to generate a stable prompt key for the vector cache.
 */
function extractPromptKey(body: any): string {
    if (!body.messages || !Array.isArray(body.messages)) return "";
    return body.messages.map((m: any) => `${m.role}: ${m.content}`).join("\n");
}

/**
 * Intelligent syntactic complexity evaluator.
 * Determines if a query requires premium reasoning/generation.
 */

function evaluatePromptComplexity(prompt: string): "SIMPLE" | "COMPLEX" {
    const complexKeywords = [
        "solve", "calculate", "prove", "analyze", "evaluate", "optimize", 
        "refactor", "debug", "implement", "architect", "step by step", "complex"
    ];
    const codeIndicators = [
        "{", "}", "function", "const", "let", "class", "def ", "import ", "select ", "from ", "where "
    ];

    const lowerPrompt = prompt.toLowerCase();

    // Rule 1: Look for code syntax
    for (const indicator of codeIndicators) {
        if (prompt.includes(indicator)) return "COMPLEX";
    }

    // Rule 2: Look for complex cognitive tasks
    for (const keyword of complexKeywords) {
        if (lowerPrompt.includes(keyword)) return "COMPLEX";
    }

    return "SIMPLE";
}

/**
 * Background consumer that intercepts stream chunks, extracts SSE completions,
 * reconstructs the full payload, and writes it to our SQLite cache.
 */
async function consumeAndCacheStream(
    stream: ReadableStream,
    prompt: string,
    embedding: Float32Array,
    model: string,
    apiKey: string
) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let fullContent = "";
    let samplePayload: any = null;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split("\n").filter(line => line.trim() !== "");

            for (const line of lines) {
                if (line.startsWith("data: ")) {
                    const dataStr = line.slice(6);
                    if (dataStr === "[DONE]") break;

                    try {
                        const parsed = JSON.parse(dataStr);
                        if (!samplePayload) samplePayload = parsed;

                        const delta = parsed.choices[0]?.delta?.content || "";
                        fullContent += delta;
                    } catch (e) {
                        // Silence chunk-split JSON errors
                    }
                }
            }
        }

        if (fullContent && samplePayload) {
            const syntheticResponse = {
                id: `cache-${samplePayload.id || Math.random().toString(36).substr(2, 9)}`,
                object: "chat.completion",
                created: Math.floor(Date.now() / 1000),
                model: model,
                choices: [
                    {
                        index: 0,
                        message: {
                            role: "assistant",
                            content: fullContent
                        }, 
                        finish_reason: "stop"
                    }
                ],
                usage: {
                    prompt_tokens: 0,
                    completion_tokens: 0,
                    total_tokens: 0
                }
            };

            console.log(`💾 [AeroCache] Saving newly streamed response to SQLite cache (Prompt length: ${prompt.length} chars).`);
            saveToCache(prompt, embedding, syntheticResponse, model);
        }
    } catch (err: any) {
        console.error("❌ [AeroCache] Background streaming cache recording failed:", err.message);
    }
}

const server = serve({
    port: 3000,
    async fetch(req) {
        const url = new URL(req.url);
        const upstreamPath = url.pathname + url.search;
        const upstreamTarget = `${UPSTREAM_URL}${upstreamPath}`;

        if (req.method !== "POST" || url.pathname !== "/v1/chat/completions") {
            return fetch(upstreamTarget, {
                method: req.method,
                headers: req.headers,
                body: req.body
            })
        }

        const authHeader = req.headers.get("Authorization");
        const apiKey = authHeader ? authHeader.replace("Bearer", ""): "";

        if (!apiKey) {
            return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
                status: 401,
                headers: { "Content-Type": "application/json" }
            });
        }

        console.log(`\n=========================================`);
        console.log(`🌐 [Proxy] Intercepted completions call.`);

        const headers = new Headers();
        for (const [key, value] of req.headers.entries()) {
            const lowerKey = key.toLowerCase();
            if (lowerKey === "host") {
                headers.set(key, "api.openai.com");
            } else if (lowerKey === "accept-encoding") {
                continue;
            } else {
                headers.set(key, value);
            }
        }

        const bodyBuffer = await req.arrayBuffer();
        const bodyJson = JSON.parse(new TextDecoder().decode(bodyBuffer));
        const isStream = bodyJson.stream === true;

        const promptKey = extractPromptKey(bodyJson);
        console.log(`Prompt: "${promptKey.replace(/\n/g, " | ")}"`);

        // ----------------------------------------------------
        // DYNAMIC MODEL ROUTING MIDDLEWARE
        // ----------------------------------------------------
        const complexity = evaluatePromptComplexity(promptKey);
        let originalModel = bodyJson.model;

        if (complexity === "SIMPLE" && originalModel !== "gpt-4o-mini") {
            console.log(`🔀 [Router] Prompt is SIMPLE. Dynamic reroute: [${originalModel}] -> [gpt-4o-mini] (Saving 90%+ cost!)`);
            bodyJson.model = "gpt-4o-mini"
        } else {
            console.log(`🔀 [Router] Prompt is COMPLEX. Retaining premium reasoning model [${originalModel}].`);
        }

        const modifiedBodyBuffer = new TextEncoder().encode(JSON.stringify(bodyJson));

        try {
            console.log("🧬 Calculating prompt embedding...");
            const queryVector = await getEmbedding(promptKey, apiKey);

            console.log("🔍 Scanning vector cache memory logs...");
            const records = getCacheRecords();
            let bestMatch: any = null;
            let highestSimilarity = -1;

            const startTime = Date.now();
            for (const rec of records) {
                const cachedVector = bufferToVector(rec.embedding);
                const similarity = cosineSimilarity(queryVector, cachedVector);

                if (similarity > highestSimilarity) {
                    highestSimilarity = similarity;
                    bestMatch = rec;
                }
            }

            const scanTime = Date.now() - startTime;

            if (highestSimilarity >= CACHE_THRESHOLD && bestMatch) {
                console.log(`🎯 [CACHE HIT] Match found! Similarity: ${highestSimilarity.toFixed(6)} (Scan took ${scanTime}ms).`);
                console.log(`⚡ Serving cached completion instantly!`); 

                const cachedPayload = JSON.parse(bestMatch.completion_payload);

                if  (isStream) {
                    console.log(`📡 Simulating cached text stream...`);
                    const encoder = new TextEncoder();
                    const stream = new ReadableStream({
                        start(controller) {
                            const dataChunk = {
                                id: cachedPayload.id,
                                object: "chat.completion.chunk",
                                created: cachedPayload.created,
                                model: cachedPayload.model,
                                choices: [
                                    {
                                        index: 0,
                                        delta: { content: cachedPayload.choices[0].message.content },
                                        finish_reason: null
                                    }
                                ]
                            };
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify(dataChunk)}\n\n`));

                            const closingChunk = {
                                id: cachedPayload.id,
                                object: "chat.completion.chunk",
                                created: cachedPayload.created,
                                model: cachedPayload.model,
                                choices: [
                                    {
                                        index: 0,
                                        delta: {},
                                        finish_reason: "stop"
                                    }
                                ]
                            };
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify(closingChunk)}\n\n`));
                            controller.enqueue(encoder.encode("data: [DONE]\n\n"));  
                            controller.close();                      
                        }
                    });

                    return new Response(stream, {
                        headers: {
                            "Content-Type": "text/event-stream",
                            "Cache-Control": "no-cache",
                            "Connection": "keep-alive"
                        }
                    })
                }

                return new Response(JSON.stringify(cachedPayload), {
                    headers: { "Content-Type": "application/json" }
                });
            }

            console.log(`⚠️ [CACHE MISS] Similarity: ${highestSimilarity.toFixed(6)} (Max) -> Forwarding upstream.`);  
            const upstreamResponse = await fetch(upstreamTarget, {
                method: "POST",
                headers: headers,
                body: modifiedBodyBuffer
            });

            if (!upstreamResponse.ok) {
                return upstreamResponse;
            }

            if (isStream) {
                const [stream1, stream2] = upstreamResponse.body!.tee();

                consumeAndCacheStream(stream2, promptKey, queryVector, bodyJson.model, apiKey);

                return new Response(stream1, {
                    status: upstreamResponse.status,
                    statusText: upstreamResponse.statusText,
                    headers: upstreamResponse.headers
                })
            }

            const responsePayload = await upstreamResponse.json();

            console.log("💾 [AeroCache] Saving completion response to SQLite cache.");
            saveToCache(promptKey, queryVector, responsePayload, bodyJson.model);

            const responseHeaders = new Headers(upstreamResponse.headers);
            responseHeaders.delete("content-encoding");
            responseHeaders.delete("content-length");

            return new Response(JSON.stringify(responsePayload), {
                headers: responseHeaders
            });
        } catch(err: any) {
            console.error("❌ [Proxy Error]:", err.message);
            return new Response(JSON.stringify({ error: "AeroCache internal error", details: err.message }), {
                status: 500,
                headers: { "Content-Type": "application/json" }
            });
        }
    }
});

console.log(`🚀 AeroCache Proxy server running at http://localhost:${server.port}`);