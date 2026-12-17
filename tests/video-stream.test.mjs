// Private video playback: signed-link renewal, the resumable download, and the streaming service worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { VIDEO_PART_BYTES, SIGNED_SECONDS, downloadVideo, partPaths, pieces, playableMime, videoSource } from "../src/lib/os/video-stream.ts";

const U = { upload_id: "up", parts: 2, size: VIDEO_PART_BYTES + 1000, mime: "video/quicktime" };

test("links last 10 minutes and match the applicant's upload part size", () => {
  assert.equal(SIGNED_SECONDS, 600);
  assert.match(readFileSync(new URL("../src/components/careers/RecruitmentJourney.tsx", import.meta.url), "utf8"), /const PART = 45 \* 1024 \* 1024/);
  assert.equal(VIDEO_PART_BYTES, 45 * 1024 * 1024);
  assert.deepEqual(partPaths("app", U), ["app/up/part-000", "app/up/part-001"]);
});

test("iPhone .mov is offered to the player as MP4", () => {
  assert.equal(playableMime("video/quicktime"), "video/mp4");
  assert.equal(playableMime("video/mp4"), "video/mp4");
});

test("links are shared, renewed before they expire, and renewed on demand after a failure", async () => {
  let now = 0, signed = 0;
  const source = videoSource("app", U, async (paths) => { signed++; return paths.map((p) => `https://s/${p}?t=${signed}`); }, () => now);
  const [a, b] = await Promise.all([source(), source()]);
  assert.equal(signed, 1); assert.equal(a, b);
  now = 7 * 60_000; await source(); assert.equal(signed, 1);
  now = 8 * 60_000; await source(); assert.equal(signed, 2, "renewed two minutes before expiry");
  now += 1000; await source(true); assert.equal(signed, 2, "just renewed");
  now += 5000; await source(true); assert.equal(signed, 3);
});

test("a missing part link is an error, not a broken video", async () => {
  await assert.rejects(videoSource("app", U, async () => ["https://s/0", ""])(), /sign/);
});

test("pieces cover every byte once", () => {
  const all = pieces(U.size);
  assert.equal(all.reduce((s, p) => s + p.to - p.from + 1, 0), U.size);
  assert.deepEqual(all.at(-1), { part: 1, from: 0, to: 999 });
});

const src = { urls: ["u0", "u1"], size: U.size, partSize: VIDEO_PART_BYTES, mime: "video/mp4" };
const answer = (init) => { const [, f, t] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range); return new Response(new Uint8Array(t - f + 1), { status: 206 }); };

test("a dropped piece is retried with renewed links instead of failing the whole video", async () => {
  let calls = 0; const fresh = [];
  const blobs = await downloadVideo(async (f) => { fresh.push(!!f); return src; }, U.size, new Map(), () => {}, { pause: async () => {},
    fetcher: async (_u, init) => { calls++; if (calls === 2) throw new TypeError("Failed to fetch"); if (calls === 4) return new Response("expired", { status: 400 }); return answer(init); } });
  assert.equal(blobs.reduce((s, b) => s + b.size, 0), U.size);
  assert.equal(fresh.filter(Boolean).length, 2);
});

test("after giving up, trying again fetches only what is missing", async () => {
  const done = new Map(); let down = false, calls = 0; const seen = [];
  const fetcher = async (u, init) => { calls++; if (u === "u1" && !down) throw new TypeError("offline"); return answer(init); };
  await assert.rejects(downloadVideo(async () => src, U.size, done, (p) => seen.push(p), { tries: 2, pause: async () => {}, fetcher }));
  const kept = done.size; assert.ok(kept > 0);
  down = true; calls = 0;
  await downloadVideo(async () => src, U.size, done, (p) => seen.push(p), { fetcher });
  assert.equal(calls, pieces(U.size).length - kept);
  assert.equal(seen.at(-1), 1);
});

// ── The service worker, run with a fake storage of two small parts ──
function worker({ fetcher, partSize = 10, size = 25, client = true }) {
  const on = {}; const asks = [];
  const bytes = Uint8Array.from({ length: size }, (_, i) => i);
  const page = { postMessage(m, [port]) { asks.push(m); port.postMessage({ urls: ["p0", "p1", "p2"], size, partSize, mime: "video/mp4" }); } };
  const ctx = { self: { location: { origin: "https://os.test" }, addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {}, get: async () => (client ? page : undefined) } },
    URL, Response, ReadableStream, AbortController, MessageChannel, clearTimeout, setTimeout: (f, ms) => setTimeout(f, ms >= 20000 ? 1000 : 0), // kept referenced: a retry waits on it Error, Math, Number, String, Promise,
    fetch: fetcher ?? (async (u, init) => { const [, f, t] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range); const base = Number(u[1]) * partSize; return new Response(bytes.slice(base + +f, base + +t + 1), { status: 206 }); }) };
  vm.runInNewContext(readFileSync(new URL("../public/os/video-sw.js", import.meta.url), "utf8"), ctx);
  const get = async (path, range) => { let r; on.fetch({ request: { url: `https://os.test${path}`, headers: new Headers(range ? { range } : {}) }, clientId: "c", respondWith: (p) => { r = p; } }); return r; };
  return { get, asks, bytes, partSize };
}
const body = async (r) => [...new Uint8Array(await r.arrayBuffer())];

test("the worker joins parts for a range request", async () => {
  const w = worker({}); const r = await w.get("/os/video-stream/abc", "bytes=7-22");
  assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), "bytes 7-22/25"); assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await body(r), [...w.bytes.slice(7, 23)]);
  const tail = await w.get("/os/video-stream/abc", "bytes=-5");
  assert.equal(tail.headers.get("content-range"), "bytes 20-24/25"); assert.deepEqual(await body(tail), [20, 21, 22, 23, 24]);
  assert.equal((await w.get("/os/video-stream/abc", "bytes=99-")).status, 416);
});

test("the worker leaves every other request alone and refuses requests without an open page", async () => {
  assert.equal(await worker({}).get("/os/recruitment/1"), undefined);
  assert.equal((await worker({ client: false }).get("/os/video-stream/abc", "bytes=0-")).status, 404);
});

test("a connection that drops mid-read continues from the same byte with renewed links", async () => {
  let n = 0; const w0 = worker({});
  const w = worker({ fetcher: async (u, init) => {
    const [, f, t] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range); const base = Number(u[1]) * 10; const b = w0.bytes.slice(base + +f, base + +t + 1);
    if (n++ === 0) { let sent = false; return new Response(new ReadableStream({ pull(c) { if (!sent) { sent = true; c.enqueue(b.slice(0, 4)); } else c.error(new TypeError("network")); } }), { status: 206 }); }
    if (n === 3) return new Response("expired", { status: 400 });
    return new Response(b, { status: 206 });
  } });
  assert.deepEqual(await body(await w.get("/os/video-stream/abc", "bytes=0-")), [...w.bytes]);
  assert.ok(w.asks.some((a) => a.fresh));
});

test("once the player cancels a read (a seek), the worker stops asking storage", async () => {
  let n = 0;
  const w = worker({ fetcher: async (_u, init) => { n++; return new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(2)); init.signal.addEventListener("abort", () => c.error(new Error("aborted"))); } }), { status: 206 }); } });
  const reader = (await w.get("/os/video-stream/abc", "bytes=0-")).body.getReader();
  void reader.read().catch(() => {}); await new Promise((r) => setTimeout(r, 20)); // the block read is under way
  await reader.cancel(); await new Promise((r) => setTimeout(r, 60));
  assert.equal(n, 1);
});

// Egress (17 Dec 2026): the player asks for overlapping ranges many times; storage must serve each block once.
test("repeated and overlapping range requests read each storage block only once", async () => {
  const reads = []; const w0 = worker({});
  const w = worker({ fetcher: async (u, init) => { reads.push(`${u} ${init.headers.Range}`); const [, f, t] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range); const base = Number(u[1]) * 10; return new Response(w0.bytes.slice(base + +f, base + +t + 1), { status: 206 }); } });
  assert.deepEqual(await body(await w.get("/os/video-stream/abc", "bytes=0-")), [...w.bytes]);
  assert.deepEqual(await body(await w.get("/os/video-stream/abc", "bytes=3-14")), [...w.bytes.slice(3, 15)]);
  assert.deepEqual(await body(await w.get("/os/video-stream/abc", "bytes=-5")), [20, 21, 22, 23, 24]);
  assert.deepEqual(await body(await w.get("/os/video-stream/other-player", "bytes=0-")), [...w.bytes], "a new player for the same video reuses the blocks");
  assert.deepEqual(reads.sort(), ["p0 bytes=0-9", "p1 bytes=0-9", "p2 bytes=0-4"]);
});

test("storage is read in bounded blocks, never a whole open-ended range", () => {
  const sw = readFileSync(new URL("../public/os/video-sw.js", import.meta.url), "utf8");
  assert.match(sw, /const BLOCK = 1024 \* 1024;/);
  assert.match(sw, /const CACHE_BYTES = 128 \* 1024 \* 1024;/);
});
