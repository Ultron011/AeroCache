/**
 * Utility to fetch embeddings, compute similarity, and serialize vectors.
 */
/**
 * Calls OpenAI to generate a 1536-dimensional semantic embedding vector.
 */

export async function getEmbedding(text: string, apiKey: string): Promise<Float32Array> {
    const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`,
        }, 
        body: JSON.stringify({
            model: "text-embedding-3-small",
            input: text,
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Embedding generation failed (HTTP ${response.status}): ${errText}`);
    }

    const payload: any = await response.json();
    const rawVector: number[] = payload.data[0].embedding;

    return new Float32Array(rawVector);
}

/**
 * Computes the cosine similarity (which is just the dot product of pre-normalized vectors).
 * Contiguous float iteration is extremely fast in V8/Bun!
 */

export function cosineSimilarity(u: Float32Array, v: Float32Array): number {
    if (u.length !== v.length) {
        throw new Error(`Dimension mismatch: vector U has size ${u.length}, vector V has size ${v.length}`);
    }

    let dotProduct = 0.0;
    for (let i = 0; i < u.length; i++) {
        dotProduct += u[i]! * v[i]!;
    }
    return dotProduct;
}

/**
 * Serializes a Float32Array to a Node Buffer in O(1) time without copying.
 * Flat Float32 memory space is mapped directly to a byte array.
 */
export function vectorToBuffer(vector: Float32Array): Buffer {
    return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength);
}

/**
 * Deserializes a Node Buffer back to a contiguous Float32Array in O(1) time.
 */
export function bufferToVector(buffer: Buffer): Float32Array {
    const arrayBuffer = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength
    );
    return new Float32Array(arrayBuffer);
}