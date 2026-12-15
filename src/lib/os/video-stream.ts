// Private playback of a submitted video interview (stored as 45 MB parts in the private recruitment-videos bucket).
// First choice: public/os/video-sw.js streams the parts, so playback starts after the first bytes. Fallback (no service
// worker, or the browser refuses the stream): download in small pieces that retry and resume, with real progress.
// Links are signed for 10 minutes under the reviewer's own session (storage RLS) and renewed only while the page is open.
// Tested in tests/video-stream.test.mjs.

export const VIDEO_PART_BYTES = 45 * 1024 * 1024; // RecruitmentJourney.tsx uploads in parts of exactly this size
export const SIGNED_SECONDS = 600;
const RENEW_MS = (SIGNED_SECONDS - 120) * 1000;
const PIECE = 8 * 1024 * 1024;
const STALL_MS = 30_000;

export type VideoUpload = { upload_id: string; parts: number; size: number; mime: string };
export type VideoSource = { urls: string[]; size: number; partSize: number; mime: string };
export type Sign = (paths: string[]) => Promise<string[]>;

export const partPaths = (appId: string, u: VideoUpload) => Array.from({ length: u.parts }, (_, i) => `${appId}/${u.upload_id}/part-${String(i).padStart(3, "0")}`);

// iPhone .mov files are the same container family as MP4, but some browsers refuse "video/quicktime" by name.
export const playableMime = (mime: string) => (!mime || mime === "video/quicktime" || mime === "video/x-m4v" ? "video/mp4" : mime);

/** Signed links for the parts, reused for 8 minutes and then renewed. Simultaneous callers share one request. */
export function videoSource(appId: string, u: VideoUpload, sign: Sign, now: () => number = Date.now) {
  let cached: { at: number; src: VideoSource } | null = null;
  let pending: Promise<VideoSource> | null = null;
  return (fresh = false): Promise<VideoSource> => {
    // "fresh" after a failed read: skip links younger than 3 s, which another failed read has just renewed.
    if (cached && now() - cached.at < (fresh ? 3000 : RENEW_MS)) return Promise.resolve(cached.src);
    pending ??= sign(partPaths(appId, u)).then((urls) => {
      if (urls.length !== u.parts || urls.some((x) => !x)) throw new Error("sign");
      cached = { at: now(), src: { urls, size: u.size, partSize: VIDEO_PART_BYTES, mime: playableMime(u.mime) } };
      return cached.src;
    }).finally(() => { pending = null; });
    return pending;
  };
}

export const pieces = (size: number) => {
  const out: { part: number; from: number; to: number }[] = [];
  for (let part = 0; part * VIDEO_PART_BYTES < size; part++) {
    const len = Math.min(VIDEO_PART_BYTES, size - part * VIDEO_PART_BYTES);
    for (let from = 0; from < len; from += PIECE) out.push({ part, from, to: Math.min(from + PIECE, len) - 1 });
  }
  return out;
};

/** Download everything, three pieces at a time. Finished pieces stay in `done`, so trying again only fetches the rest. */
export async function downloadVideo(source: (fresh?: boolean) => Promise<VideoSource>, size: number, done: Map<number, Blob>, onProgress: (fraction: number) => void,
  { signal, tries = 5, fetcher = fetch, pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) }: { signal?: AbortSignal; tries?: number; fetcher?: typeof fetch; pause?: (ms: number) => Promise<void> } = {}): Promise<Blob[]> {
  const all = pieces(size);
  const todo = all.map((_, i) => i).filter((i) => !done.has(i));
  const report = () => onProgress([...done.values()].reduce((s, b) => s + b.size, 0) / size);
  report();
  let failed: unknown = null;
  const worker = async () => {
    for (let i = todo.shift(); i !== undefined && !failed; i = todo.shift()) {
      const p = all[i];
      for (let n = 1; ; n++) {
        if (signal?.aborted) throw new Error("aborted");
        const c = new AbortController();
        const stop = () => c.abort();
        signal?.addEventListener("abort", stop);
        const timer = setTimeout(stop, STALL_MS * 2);
        try {
          const s = await source(n > 1);
          const r = await fetcher(s.urls[p.part], { headers: { Range: `bytes=${p.from}-${p.to}` }, signal: c.signal });
          if (r.status !== 206) throw new Error(`storage ${r.status}`);
          const b = await r.blob();
          if (b.size !== p.to - p.from + 1) throw new Error("short read");
          done.set(i, b); report();
          break;
        } catch (e) {
          if (n >= tries || signal?.aborted) { failed ??= e; throw e; }
          await pause(Math.min(500 * 2 ** (n - 1), 5000));
        } finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); }
      }
    }
  };
  const results = await Promise.allSettled([worker(), worker(), worker()]);
  const bad = results.find((r) => r.status === "rejected");
  if (bad) throw (bad as PromiseRejectedResult).reason;
  return all.map((_, i) => done.get(i)!);
}

/** True when the streaming worker controls this page; false (never an error) when the browser can't use it. */
export async function videoWorkerReady(timeoutMs = 6000): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  const sw = navigator.serviceWorker;
  const controlled = () => !!sw.controller?.scriptURL.endsWith("/os/video-sw.js");
  try {
    const reg = await sw.register("/os/video-sw.js", { scope: "/os/" });
    if (controlled()) return true;
    reg.active?.postMessage({ type: "os-video-claim" }); // after a hard reload the page starts uncontrolled
    return await new Promise<boolean>((resolve) => {
      const finish = () => { clearTimeout(t); sw.removeEventListener("controllerchange", finish); resolve(controlled()); };
      const t = setTimeout(finish, timeoutMs);
      sw.addEventListener("controllerchange", finish);
    });
  } catch { return false; }
}

/** Answer the worker's questions about one player. Returns the function that stops answering. */
export function answerVideoWorker(token: string, source: (fresh?: boolean) => Promise<VideoSource>): () => void {
  const onMessage = (e: MessageEvent) => {
    if (e.data?.type !== "os-video-source" || e.data.token !== token || !e.ports[0]) return;
    source(!!e.data.fresh).then((s) => e.ports[0].postMessage(s), () => e.ports[0].postMessage({ error: true }));
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  navigator.serviceWorker.startMessages();
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}
