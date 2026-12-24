// Copies every key (with its TTL) from FROM_URL to TO_URL and checks the counts.
// Run inside the api image from packages/core. Prints counts only, never keys or values.
const { Redis } = require("ioredis");
const from = new Redis(process.env.FROM_URL, { maxRetriesPerRequest: 3 });
const to = new Redis(process.env.TO_URL, { maxRetriesPerRequest: 3 });
(async () => {
  if ((await to.dbsize()) > 0) {
    if (process.env.TO_MAY_HAVE_DATA !== "1") throw new Error("target is not empty");
    await to.flushdb();
  }
  const source = await from.dbsize();
  let cursor = "0", copied = 0, gone = 0;
  do {
    const [next, keys] = await from.scanBuffer(cursor, "COUNT", 200);
    cursor = next.toString();
    for (const key of keys) {
      const [ttl, dump] = [await from.pttl(key), await from.dumpBuffer(key)];
      if (dump === null || ttl === -2) { gone++; continue; }
      await to.restore(key, ttl > 0 ? ttl : 0, dump, "REPLACE");
      copied++;
    }
  } while (cursor !== "0");
  const target = await to.dbsize();
  console.log(JSON.stringify({ source, copied, expired_meanwhile: gone, target }));
  if (copied + gone < source || target === 0 && source > 0) throw new Error("copy is incomplete");
  await from.quit(); await to.quit();
})().catch((e) => { console.error("copy failed:", e.message); process.exit(1); });
