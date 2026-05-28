import { Database } from "bun:sqlite";
import { vectorToBuffer } from "./embeddings";

const db = new Database("aerocache.db");

export interface CacheRecord {
    id: number;
    prompt: string;
    embedding: Buffer;
    completion_payload: string;
    model_user: string;
    created_at: string;
}

export function initCacheDb() {
    db.run("PRAGMA journal_mode = WAL;");

    db.run(`
        CREATE TABLE IF NOT EXISTS semantic_cache (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prompt TEXT NOT NULL,
            embedding  BLOB NOT NULL,
            completion_payload TEXT NOT NULL,
            model_used TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `)
}

/**
 * Saves a new completion and its prompt embedding into the semantic cache database.
 */
export function saveToCache(
    prompt: string,
    embedding: Float32Array,
    completionPayload: any,
    model: string
) {
    const query = db.prepare(`
        INSERT INTO semantic_cache (prompt , embedding, completion_payload, model_used)
        VALUES ($prompt, $embedding, $completionPayload, $model)    
    `);

    query.run({
        $prompt: prompt,
        $embedding: vectorToBuffer(embedding),
        $completionPayload: JSON.stringify(completionPayload),
        $model: model
    });
}

/**
 * Fetches all cache records from the database to perform our fast in-memory linear search.
 */
export function getCacheRecords(): CacheRecord[] {
  const query = db.prepare("SELECT * FROM semantic_cache");
  return query.all() as CacheRecord[];
}