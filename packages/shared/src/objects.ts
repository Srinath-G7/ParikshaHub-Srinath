import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

export type ObjectStore = {
  put(bucket: string, key: string, body: Buffer, contentType: string): Promise<void>;
  get(bucket: string, key: string): Promise<Buffer>;
};

async function fileStore(): Promise<ObjectStore> {
  const root = path.resolve(process.env.OBJECT_STORE_DIR || "data/objects");
  return {
    async put(bucket, key, body) {
      const file = path.join(root, bucket, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async get(bucket, key) {
      return readFile(path.join(root, bucket, key));
    },
  };
}

export async function createObjectStore(): Promise<ObjectStore> {
  if (process.env.OBJECT_STORE === "file" || !process.env.MINIO_ENDPOINT) return fileStore();
  const { Client } = await import("minio");
  const client = new Client({
    endPoint: process.env.MINIO_ENDPOINT,
    port: Number(process.env.MINIO_PORT || 9000),
    useSSL: process.env.MINIO_USE_SSL === "true",
    accessKey: process.env.MINIO_ACCESS_KEY || "pariksha",
    secretKey: process.env.MINIO_SECRET_KEY || "pariksha123",
  });
  async function ensure(bucket: string) {
    const exists = await client.bucketExists(bucket);
    if (!exists) await client.makeBucket(bucket);
  }
  return {
    async put(bucket, key, body, contentType) {
      await ensure(bucket);
      await client.putObject(bucket, key, body, body.length, { "Content-Type": contentType });
    },
    async get(bucket, key) {
      const stream = await client.getObject(bucket, key);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return Buffer.concat(chunks);
    },
  };
}
