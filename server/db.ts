import { MongoClient, type Db } from "mongodb";

const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/tripcircle";

export const client = new MongoClient(MONGODB_URI);

let db: Db;

export async function connectDb() {
  await client.connect();
  db = client.db();
  return db;
}

export function getDb() {
  if (!db) {
    throw new Error("Database is not connected.");
  }
  return db;
}
