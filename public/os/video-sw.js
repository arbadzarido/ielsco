// Company OS: private playback of recruitment video interviews. Registered by src/lib/os/video-stream.ts, scope /os/.
//
// A submission is stored as private parts (45 MB each). This worker answers the <video> element's range requests on
// /os/video-stream/<token> by reading the matching bytes from those parts, so a video starts within seconds instead of
// after a full download. It holds no access of its own: for every read it asks the open candidate page for the current
// signed links (10 minutes, issued under that reviewer's own permissions).
//
// Egress (17 Dec 2026): browsers ask for the same stretch of a video again and again (metadata probes, seeks, replays,
// open-ended "bytes=N-" requests they cancel after a few hundred KB). Reading storage directly for each of those cost
// about 9x the video's size in Supabase cached egress. So storage is now read only in aligned 1 MB blocks, each block is
// fetched once and kept in this worker's memory (bounded, newest kept), and a cancelled read wastes at most one block.
// Nothing is written to disk, and the memory goes when the browser stops the worker.
const ROUTE = /^\/os\/video-stream\/([\w-]+)$/;
const MAX_RESPONSE = 16 * 1024 * 1024; // the player asks for the next stretch itself
const BLOCK = 1024 * 1024; // storage read size; 45 MB parts are a whole number of blocks
const CACHE_BYTES = 128 * 1024 * 1024; // memory kept across requests, oldest dropped first
const STALL_MS = 20000;
const TRIES = 5;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => { if (e.data && e.data.type === "os-video-claim") e.waitUntil(self.clients.claim()); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const m = url.origin === self.location.origin && ROUTE.exec(url.pathname);
  if (m) e.respondWith(serve(e, m[1]).catch(() => new Response("Video unavailable", { status: 503 })));
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error("stalled")), ms); })]).finally(() => clearTimeout(t)); };

// { urls, size, partSize, mime } from the page that owns this player; `fresh` asks it to sign new links.
function ask(client, token, fresh) {
  const ch = new MessageChannel();
  return withTimeout(new Promise((resolve, reject) => {
    ch.port1.onmessage = (m) => (m.data && m.data.urls ? resolve(m.data) : reject(new Error("no source")));
    client.postMessage({ type: "os-video-source", token, fresh }, [ch.port2]);
  }), STALL_MS).finally(() => ch.port1.close());
}

// ── Block cache: key "object path|offset" → bytes. Map order is the recency order. ──
const cache = new Map();
let cached = 0;
const inflight = new Map(); // key → { promise, abort, users }
function keep(key, bytes) {
  if (cache.has(key)) return;
  cache.set(key, bytes); cached += bytes.length;
  for (const [k, v] of cache) { if (cached <= CACHE_BYTES) break; cache.delete(k); cached -= v.length; }
}
function hit(key) { const b = cache.get(key); if (b) { cache.delete(key); cache.set(key, b); } return b; }

// Read one whole block from storage, retrying a dropped or stalled read with renewed links.
async function readBlock(client, token, part, from, to, signal) {
  for (let failures = 0; ; failures++) {
    if (signal.aborted) throw new Error("cancelled");
    try {
      const s = await ask(client, token, failures > 0);
      const r = await withTimeout(fetch(s.urls[part], { headers: { Range: `bytes=${from}-${to}` }, signal, cache: "no-store" }), STALL_MS);
      if (r.status !== 206 || !r.body) throw new Error(`storage ${r.status}`);
      const out = new Uint8Array(to - from + 1); let got = 0;
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await withTimeout(reader.read(), STALL_MS);
        if (done) break;
        out.set(value.subarray(0, out.length - got), got); got += Math.min(value.length, out.length - got);
      }
      if (got !== out.length) throw new Error("short read");
      return out;
    } catch (err) {
      if (signal.aborted || failures + 1 >= TRIES) throw err;
      await wait(Math.min(400 * 2 ** failures, 4000));
    }
  }
}

// The block holding byte `pos` of the video: from memory, from a read already under way, or from storage (once).
function block(client, token, src, pos, users) {
  const part = Math.floor(pos / src.partSize), partLen = Math.min(src.partSize, src.size - part * src.partSize);
  const from = Math.floor((pos - part * src.partSize) / BLOCK) * BLOCK, to = Math.min(from + BLOCK, partLen) - 1;
  const key = `${src.urls[part].split("?")[0]}|${from}`; // the object, not the link: renewed links share blocks
  const start = part * src.partSize + from;
  const have = hit(key);
  if (have) return { start, promise: Promise.resolve(have) };
  let f = inflight.get(key);
  if (!f) {
    const abort = new AbortController();
    f = { abort, users: 0, promise: readBlock(client, token, part, from, to, abort.signal).then((b) => { keep(key, b); return b; }).finally(() => inflight.delete(key)) };
    f.promise.catch(() => {});
    inflight.set(key, f);
  }
  f.users += 1; users.add(f);
  return { start, promise: f.promise.finally(() => { f.users -= 1; users.delete(f); }) };
}

async function serve(event, token) {
  const client = event.clientId && (await self.clients.get(event.clientId));
  if (!client) return new Response("Not found", { status: 404 });
  const src = await ask(client, token, false);
  const m = /^bytes=(\d*)-(\d*)$/.exec(event.request.headers.get("range") || "bytes=0-");
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : src.size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, src.size - Number(m[2])); end = src.size - 1; }
  end = Math.min(end, src.size - 1, start + MAX_RESPONSE - 1);
  if (!m || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${src.size}` } });

  let pos = start;
  const users = new Set(); // block reads this response is waiting on
  const body = new ReadableStream({
    async pull(c) {
      try {
        const b = block(client, token, src, pos, users);
        const bytes = await b.promise;
        const chunk = bytes.subarray(pos - b.start, Math.min(bytes.length, end - b.start + 1));
        pos += chunk.length;
        c.enqueue(chunk);
        if (pos > end) c.close();
      } catch (err) { c.error(err); }
    },
    // The player moved on (a seek): stop any storage read that no other response is waiting for.
    cancel() { for (const f of users) if (f.users <= 1) f.abort.abort(); },
  });
  return new Response(body, { status: 206, headers: {
    "Content-Type": src.mime, "Content-Range": `bytes ${start}-${end}/${src.size}`, "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes", "Cache-Control": "no-store",
  } });
}
