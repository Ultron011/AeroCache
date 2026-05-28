const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
  console.error("❌ Error: OPENAI_API_KEY is not set!");
  process.exit(1);
}

async function sendRequest(prompt: string) {
    const payload = {
        model: "gpt-4o-mini",
        messages: [
            { role: "user", content: prompt }
        ],
        temperature: 0.7,
        stream: false
    };

    const startTime = Date.now();
    const response = await fetch("http://localhost:3000/v1/chat/completions", {
        method: "POST",
        headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    const duration = Date.now() - startTime;

    if (!response.ok) {
        const errorText = await response.text();
        console.error(`❌ Request failed (HTTP ${response.status}):`, errorText);
        return;
    }

    const result= (await response.json()) as any;
    const answer = result.choices[0].message.content;

    console.log(`⏱️ Latency: ${duration}ms`);
    console.log(`💡 Answer:  "${answer.trim().substring(0, 100)}..."`);
}

async function main() {
    console.log("=========================================");
    console.log("🔥 RUNNING SEMANTIC VECTOR CACHE TEST");
    console.log("=========================================");

    console.log("\n1. Asking: 'What is the capital city of France?'");
    await sendRequest("What is the capital city of France?");

    await new Promise((resolve) => setTimeout(resolve, 500));

    console.log("\n2. Asking: 'Tell me what France's capital is.'");
    await sendRequest("Tell me what France's capital is.");

    console.log("\n3. Asking: 'How do I bake Italian pizza?'");
    await sendRequest("How do I bake Italian pizza?");  
}

main().catch(console.error);