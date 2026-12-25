import { mkdir, readFile, writeFile, rename, readdir } from "node:fs/promises";
import path from "node:path";

export function memoryStore() {
  const data = new Map();
  return {
    async get(key) {
      return data.has(key) ? structuredClone(data.get(key)) : null;
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
    async list(prefix) {
      return [...data.keys()].filter((k) => k.startsWith(prefix));
    },
  };
}

/**
 * Simple JSON-file store: one file per key inside `dir`.
 * Works anywhere there is a writable disk (a VPS, Hostinger Node, AppSail, your PC).
 * NOTE: on serverless/container hosts the disk may be wiped on restart or not shared
 * between instances, so treat it as dev/small-scale storage there.
 */
export function fileStore(dir) {
  const fileFor = (key) => path.join(dir, encodeURIComponent(key) + ".json");
  return {
    async get(key) {
      try {
        return JSON.parse(await readFile(fileFor(key), "utf8"));
      } catch (err) {
        if (err.code === "ENOENT") return null;
        throw err;
      }
    },
    async set(key, value) {
      await mkdir(dir, { recursive: true });
      const target = fileFor(key);
      const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(value));
      await rename(tmp, target);
    },
    async list(prefix) {
      let names;
      try {
        names = await readdir(dir);
      } catch (err) {
        if (err.code === "ENOENT") return [];
        throw err;
      }
      return names
        .filter((n) => n.endsWith(".json"))
        .map((n) => decodeURIComponent(n.slice(0, -".json".length)))
        .filter((k) => k.startsWith(prefix));
    },
  };
}

/** The store the handlers use. Data lives in DATA_DIR (default ./data). */
export async function blobStore(env = process.env) {
  return fileStore(env.DATA_DIR || "data");
}
