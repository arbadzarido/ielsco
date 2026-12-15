// Company OS: private playback of recruitment video interviews. Registered by src/lib/os/video-stream.ts, scope /os/.
//
// A submission is stored as private parts (45 MB each). This worker answers the <video> element's range requests on
// /os/video-stream/<token> by reading the matching bytes from those parts, so a video starts within seconds instead of
// after a full download. It answers nothing else, stores nothing, and holds no access of its own: for every read it
// asks the open candidate page for the current signed links (10 minutes, issued under that reviewer's own permissions).
const ROUTE = /^\/os\/video-stream\/([\w-]+)$/;
const MAX_RESPONSE = 16 * 1024 * 1024; // the player asks for the next stretch itself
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

  let pos = start, reader = null, abort = null, failures = 0, cancelled = false;
  const drop = () => { if (abort) abort.abort(); reader = null; abort = null; };
  const open = async () => {
    const s = await ask(client, token, failures > 0);
    const part = Math.floor(pos / s.partSize), base = part * s.partSize;
    abort = new AbortController();
    const r = await withTimeout(fetch(s.urls[part], { headers: { Range: `bytes=${pos - base}-${Math.min(end, base + s.partSize - 1) - base}` }, signal: abort.signal, cache: "no-store" }), STALL_MS);
    if (r.status !== 206 || !r.body) throw new Error(`storage ${r.status}`);
    reader = r.body.getReader();
  };
  const body = new ReadableStream({
    async pull(c) {
      for (;;) {
        try {
          if (!reader) await open();
          if (cancelled) return drop();
          const { done, value } = await withTimeout(reader.read(), STALL_MS);
          if (done) { reader = null; if (pos > end) return c.close(); failures += 1; if (failures > TRIES) throw new Error("gave up"); continue; }
          const bytes = value.subarray(0, end - pos + 1);
          pos += bytes.length; failures = 0;
          c.enqueue(bytes);
          if (pos > end) { drop(); c.close(); } else if (pos % src.partSize === 0) drop(); // the next part is another object
          return;
        } catch (err) {
          if (cancelled) return; // the player moved on (a seek)
          // A dropped or stalled connection continues from the same byte; nothing already played is fetched again.
          drop(); failures += 1;
          if (failures > TRIES) return c.error(err);
          await wait(Math.min(400 * 2 ** (failures - 1), 4000));
          if (cancelled) return;
        }
      }
    },
    cancel() { cancelled = true; drop(); },
  });
  return new Response(body, { status: 206, headers: {
    "Content-Type": src.mime, "Content-Range": `bytes ${start}-${end}/${src.size}`, "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes", "Cache-Control": "no-store",
  } });
}
