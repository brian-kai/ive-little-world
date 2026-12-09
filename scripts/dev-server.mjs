import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const REAL_ROOT = fs.realpathSync(ROOT);
const require = createRequire(import.meta.url);

const HANDLERS = {
  health: require("../api/health.js"),
  letters: require("../api/letters/index.js"),
  letterId: require("../api/letters/[id].js"),
  letterLike: require("../api/letters/[id]/like.js"),
  concerts: require("../api/concerts/index.js"),
  concertId: require("../api/concerts/[id].js")
};

const MAX_URL_LENGTH = 2048;
const STATIC_CACHE_MAX_BYTES = 2 * 1024 * 1024;
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".vtt": "text/vtt; charset=utf-8"
};

export function parseByteRange(header, size) {
  if (typeof header !== "string" || !Number.isInteger(size) || size < 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = !match[2] ? size - 1 : Math.min(Number(match[2]), size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || (match[2] && Number(match[2]) < start)) return null;
  }
  return size === 0 || start >= size || start > end ? "unsatisfiable" : { start, end };
}

export const STATIC_SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com; font-src 'self'; connect-src 'self'; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin"
};

const API_SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow"
};

const sendJson = (res, status, payload) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...API_SECURITY_HEADERS });
  res.end(JSON.stringify(payload));
};

const sendPlainError = (res, status, text, extra = {}) => {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...STATIC_SECURITY_HEADERS, ...extra });
  res.end(text);
};

function buildQueryObject(searchParams, extra = {}) {
  const q = {};
  for (const [k, v] of searchParams.entries()) {
    q[k] = Object.prototype.hasOwnProperty.call(q, k) ? (Array.isArray(q[k]) ? [...q[k], v] : [q[k], v]) : v;
  }
  return { ...q, ...extra };
}

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return null; } };

// Native ES modules of the Anime.js motion layer (scripts/motion/*.js and its vendor bundle).
// package.json, .d.ts and .mjs files under scripts/ stay private.
const MOTION_MODULE_RE = /^\/scripts\/motion\/(?:vendor\/)?[a-z0-9][a-z0-9.-]*\.js$/;

function resolveAllowedStaticFile(rawPathname) {
  if (!rawPathname || rawPathname.includes("\\") || rawPathname.includes("\0")) return null;
  const decoded = safeDecode(rawPathname);
  if (!decoded || decoded.includes("\\") || decoded.includes("\0")) return null;
  if (decoded.split("/").slice(1).some((s) => s === "." || s === ".." || s.startsWith(".")) || decoded.endsWith(".mjs")) return null;

  let norm = decoded;
  if (norm === "/") norm = "/index.html";
  else if (norm === "/member" || norm === "/member/" || norm === "/member.html" || /^\/members\/[a-z0-9-]+\/?$/i.test(norm)) norm = "/member.html";
  else if (norm === "/concerts" || norm === "/concerts/" || norm === "/concerts.html") norm = "/concerts.html";
  if (norm.endsWith(".mjs")) return null;

  const allowed = norm === "/index.html" || norm === "/member.html" || norm === "/concerts.html" || norm === "/robots.txt" || norm.startsWith("/assets/") || norm.startsWith("/styles/") || /^\/scripts\/[^/]+\.js$/.test(norm) || MOTION_MODULE_RE.test(norm);
  if (!allowed) return null;

  const abs = path.resolve(ROOT, "." + norm);
  if (!abs.startsWith(ROOT + path.sep)) return null;
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile()) return null;
    const realPath = fs.realpathSync(abs);
    return realPath.startsWith(REAL_ROOT + path.sep) ? { filePath: realPath, size: stat.size } : null;
  } catch { return null; }
}

const API_ROUTES = [
  [/^\/api\/health\/?$/, HANDLERS.health, null],
  [/^\/api\/letters\/?$/, HANDLERS.letters, null],
  [/^\/api\/concerts\/?$/, HANDLERS.concerts, null],
  [/^\/api\/letters\/([^/]+)\/like\/?$/, HANDLERS.letterLike, "無效的短箋編號"],
  [/^\/api\/letters\/([^/]+)\/?$/, HANDLERS.letterId, "無效的短箋編號"],
  [/^\/api\/concerts\/([^/]+)\/?$/, HANDLERS.concertId, "無效的演唱會編號"]
];

function invokeApi(handler, req, res) {
  Promise.resolve(handler(req, res)).catch((err) => {
    console.error("[dev-server] Unhandled API handler error:", err);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: { code: "INTERNAL_ERROR", message: "伺服器發生預期外錯誤，請稍後再試" } });
    else if (!res.writableEnded) res.end();
  });
}

export function createAppServer() {
  const staticCache = new Map();

  return http.createServer((req, res) => {
    const rawUrl = String(req.url || "/");
    if (rawUrl.length > MAX_URL_LENGTH) {
      const p = rawUrl.split(/[?#]/, 1)[0];
      return (p === "/api" || p.startsWith("/api/"))
        ? sendJson(res, 414, { ok: false, error: { code: "URI_TOO_LONG", message: "請求網址過長" } })
        : sendPlainError(res, 414, "URI Too Long");
    }

    let parsedUrl;
    try { parsedUrl = new URL(rawUrl, "http://127.0.0.1"); }
    catch { return sendJson(res, 400, { ok: false, error: { code: "BAD_REQUEST", message: "Invalid request URL" } }); }

    const pathname = parsedUrl.pathname;
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      for (const [re, handler, errMsg] of API_ROUTES) {
        const m = pathname.match(re);
        if (!m) continue;
        let extra = {};
        if (m[1] !== undefined) {
          const id = safeDecode(m[1]);
          if (id === null) return sendJson(res, 400, { ok: false, error: { code: "INVALID_ID", message: errMsg } });
          extra = { id };
        }
        req.query = buildQueryObject(parsedUrl.searchParams, extra);
        return invokeApi(handler, req, res);
      }
      return sendJson(res, 404, { ok: false, error: { code: "NOT_FOUND", message: "API endpoint not found" } });
    }

    let resolved = staticCache.get(pathname);
    if (!resolved) {
      resolved = resolveAllowedStaticFile(pathname);
      if (!resolved) return sendPlainError(res, 404, "Not Found");
      resolved.contentType = MIME_TYPES[path.extname(resolved.filePath).toLowerCase()] || "application/octet-stream";
      if (resolved.size <= STATIC_CACHE_MAX_BYTES) {
        try { resolved.buffer = fs.readFileSync(resolved.filePath); } catch { resolved.buffer = null; }
      }
      staticCache.set(pathname, resolved);
    }

    const method = String(req.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") return sendPlainError(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });

    const range = req.headers?.range ? parseByteRange(String(req.headers.range), resolved.size) : null;
    if (range === "unsatisfiable") return sendPlainError(res, 416, "Range Not Satisfiable", { "Content-Range": `bytes */${resolved.size}`, "Accept-Ranges": "bytes" });

    const isPartial = range !== null;
    const start = isPartial ? range.start : 0;
    const end = isPartial ? range.end : resolved.size - 1;
    const contentLength = resolved.size === 0 ? 0 : end - start + 1;
    const headers = {
      "Content-Type": resolved.contentType,
      "Content-Length": String(contentLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      ...STATIC_SECURITY_HEADERS,
      ...(isPartial ? { "Content-Range": `bytes ${start}-${end}/${resolved.size}` } : {})
    };

    res.writeHead(isPartial ? 206 : 200, headers);
    if (method === "HEAD" || contentLength === 0) return res.end();
    if (resolved.buffer) return res.end(isPartial ? resolved.buffer.subarray(start, end + 1) : resolved.buffer);

    const stream = fs.createReadStream(resolved.filePath, { start, end });
    stream.on("error", (err) => {
      console.error("[dev-server] Static file read error:", err);
      if (!res.headersSent) sendPlainError(res, 500, "Internal Server Error");
      else res.destroy(err);
    });
    stream.pipe(res);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const rawPort = process.env.PORT;
  const p = rawPort ? Number(rawPort) : 3000;
  const port = Number.isInteger(p) && p >= 0 && p <= 65535 ? p : 3000;
  const server = createAppServer();
  server.listen(port, "127.0.0.1", () => console.log(`ATELIER IVE dev server listening at http://127.0.0.1:${server.address()?.port ?? port}`));
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
