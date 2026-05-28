const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
  console.error("❌ Error: OPENAI_API_KEY is not set!");
  process.exit(1);
}

async function testRoute(prompt: string) {
    const payload = {
        model: "gpt-4o", // We explicitly request the heavy model!
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2
    };   

    const response = await fetch("http://localhost:3000/v1/chat/completions", {
        method: "POST",
        headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    const result: any = await response.json();
    console.log(`🛰️ Response Model Returned: [${result.model}]`);
}

async function main() {
    console.log("=========================================");
    console.log("⚡ TESTING INTERACTIVE MODEL ROUTER");
    console.log("=========================================");
    console.log("\n1. Sending SIMPLE query requesting 'gpt-4o'...");
    await testRoute("Hello! Just wanted to say hi.");
    console.log("\n2. Sending COMPLEX coding query requesting 'gpt-4o'...");
    await testRoute("def binary_search(arr, target): \n    # Solve this algorithm");
}
main().catch(console.error);