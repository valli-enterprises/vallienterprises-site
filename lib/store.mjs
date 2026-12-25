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

export async function blobStore() {
  const { getStore } = await import("@netlify/blobs");
  const store = getStore("whatsapp-bot");
  return {
    async get(key) {
      return (await store.get(key, { type: "json" })) ?? null;
    },
    async set(key, value) {
      await store.setJSON(key, value);
    },
    async list(prefix) {
      const { blobs } = await store.list({ prefix });
      return blobs.map((b) => b.key);
    },
  };
}
