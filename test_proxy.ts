const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
    console.error("❌ Error: OPENAI_API_KEY environment variable is not set!");
    process.exit(1);
}

async function runTest() {
    console.log("Sending chat request through our AeroCache proxy...");

    const payload = {
        model: "gpt-4o-mini",
        messages: [
            { role: "system", content: "You are a concise engineering assistant." },
            { role: "user", content: "Tell me what reverse proxies are in exactly one short sentence." }
        ],
        temperature: 0.7,
        stream: true
    };

    const response = await fetch("http://localhost:3000/v1/chat/completions", {
        method: "POST", 
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorText = await response.text();
        console.error(`❌ Proxy request failed (HTTP ${response.status}):`, errorText);
        return;
    }

    console.log("\n--- Live Streamed Response from AeroCache Proxy ---");
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();

    if (!reader) {
        console.error("No readable stream in response body.");
        return;
    }

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n").filter(line => line.trim() !== "");

        for (const line of lines) {
            if (line.startsWith("data: ")) {
                const dataStr = line.slice(6);
                if (dataStr === "[DONE]") {
                    break;
                }

                try {
                    const parsed = JSON.parse(dataStr);
                    const content = parsed.choices[0]?.delta?.content || "";
                    process.stdout.write(content);
                } catch (e) {

                }
            }
        }
    }
    console.log("\n-------------------------------------------------");
}

runTest().catch(console.error);