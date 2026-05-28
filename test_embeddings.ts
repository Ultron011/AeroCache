import { getEmbedding, cosineSimilarity, vectorToBuffer, bufferToVector } from "./embeddings";

const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
    console.error("❌ Error: OPENAI_API_KEY is not set!");
    process.exit(1);
}

async function main() {
    console.log("=========================================");
    console.log("🧬 Fetched Semantic Embeddings...");
    console.log("=========================================");

    // Similar prompts
    const promptA = "What is the capital city of France?";
    const promptB = "Tell me what France's capital is.";
    // Unrelated prompt
    const promptC = "How do you cook Italian pasta?";

    console.log(`Loading embedding for A: "${promptA}"`);
    const vecA = await getEmbedding(promptA, apiKey!);
    console.log(`Loading embedding for B: "${promptB}"`);
    const vecB = await getEmbedding(promptB, apiKey!);
    console.log(`Loading embedding for C: "${promptC}"`);
    const vecC = await getEmbedding(promptC, apiKey!);

    console.log(`\nVectors dimensions check: A=${vecA.length}, B=${vecB.length}, C=${vecC.length}`); 

    console.log("\n=========================================");
    console.log("🧮 Calculating Similarity Scores");
    console.log("=========================================");

    const simAB = cosineSimilarity(vecA, vecB);
    const simAC = cosineSimilarity(vecA, vecC);

    console.log(`Similarity (A vs B - Highly Similar) -> Expected > 0.85:   ${simAB.toFixed(6)}`);
    console.log(`Similarity (A vs C - Completely Unrelated) -> Expected < 0.40: ${simAC.toFixed(6)}`);

    console.log("\n=========================================");
    console.log("💾 Testing O(1) Binary Buffer Serialization");
    console.log("=========================================");

    const rawBuffer = vectorToBuffer(vecA);
    console.log(`Buffer created! Byte length (1536 floats * 4 bytes): ${rawBuffer.length} bytes`);

    const reconstructedVec = bufferToVector(rawBuffer);
    console.log(`Reconstructed Vector dimension: ${reconstructedVec.length}`);

    // Let's assert that the first 5 elements are exactly identical
    console.log("\nFloat Precision Verification (Original vs Serialized):");
    for (let i = 0; i < 5; i++) {
        console.log(`- Element [${i}]: Original=${vecA[i]!.toFixed(8)} | Serialized=${reconstructedVec[i]!.toFixed(8)}`);
    }
}

main().catch(console.error);