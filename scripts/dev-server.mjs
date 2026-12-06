import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const REAL_ROOT = fs.realpathSync(ROOT);
const require = createRequire(import.meta.url);

const healthHandler = require("../api/health.js");
const lettersIndexHandler = require("../api/letters/index.js");
const letterByIdHandler = require("../api/letters/[id].js");
const letterLikeHandler = require("../api/letters/[id]/like.js");
const concertsIndexHandler = require("../api/concerts/index.js");
const concertByIdHandler = require("../api/concerts/[id].js");

const MAX_URL_LENGTH = 2048;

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

/**
 * Parse a single-range `Range: bytes=start-end` header (RFC 7233).
 * Returns { start, end } (inclusive), "unsatisfiable", or null when the
 * header is absent / malformed / multi-range (caller then serves 200 full body).
 */
export function parseByteRange(header, size) {
  if (typeof header !== "string" || !Number.isInteger(size) || size < 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === "" && rawEnd === "") return null;

  let start;
  let end;
  if (rawStart === "") {
    const suffix = Number(rawEnd);
    if (!Number.isSafeInteger(suffix) || suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === "" ? size - 1 : Math.min(Number(rawEnd), size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
    if (rawEnd !== "" && Number(rawEnd) < start) return null;
  }

  if (size === 0 || start >= size || start > end) return "unsatisfiable";
  return { start, end };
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

function sendJsonResponse(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...API_SECURITY_HEADERS
  });
  res.end(JSON.stringify(payload));
}

function sendPlainError(res, statusCode, text, extraHeaders = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    ...STATIC_SECURITY_HEADERS,
    ...extraHeaders
  });
  res.end(text);
}

function buildQueryObject(searchParams, extra = {}) {
  const query = {};
  for (const [key, value] of searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      if (Array.isArray(query[key])) {
        query[key].push(value);
      } else {
        query[key] = [query[key], value];
      }
    } else {
      query[key] = value;
    }
  }
  return { ...query, ...extra };
}

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function resolveAllowedStaticFile(rawPathname) {
  if (!rawPathname || rawPathname.includes("\\") || rawPathname.includes("\0")) {
    return null;
  }

  const decoded = safeDecode(rawPathname);
  if (!decoded || decoded.includes("\\") || decoded.includes("\0")) {
    return null;
  }

  const segments = decoded.split("/").slice(1);
  if (segments.some((seg) => seg === "." || seg === ".." || seg.startsWith("."))) {
    return null;
  }

  if (decoded.endsWith(".mjs")) {
    return null;
  }

  let normalized = decoded;
  if (normalized === "/") {
    normalized = "/index.html";
  } else if (
    normalized === "/member" ||
    normalized === "/member/" ||
    normalized === "/member.html" ||
    /^\/members\/[a-z0-9-]+\/?$/i.test(normalized)
  ) {
    normalized = "/member.html";
  } else if (
    normalized === "/concerts" ||
    normalized === "/concerts/" ||
    normalized === "/concerts.html"
  ) {
    normalized = "/concerts.html";
  }

  if (normalized.endsWith(".mjs")) {
    return null;
  }

  const isAllowed =
    normalized === "/index.html" ||
    normalized === "/member.html" ||
    normalized === "/concerts.html" ||
    normalized === "/robots.txt" ||
    normalized.startsWith("/assets/") ||
    normalized.startsWith("/styles/") ||
    /^\/scripts\/[^/]+\.js$/.test(normalized);

  if (!isAllowed) {
    return null;
  }

  const absPath = path.resolve(ROOT, "." + normalized);
  if (!absPath.startsWith(ROOT + path.sep)) {
    return null;
  }

  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return null;
  }

  if (!stat.isFile()) {
    return null;
  }

  let realPath;
  try {
    realPath = fs.realpathSync(absPath);
  } catch {
    return null;
  }

  if (!realPath.startsWith(REAL_ROOT + path.sep)) {
    return null;
  }

  return { filePath: realPath, size: stat.size };
}

function invokeApiHandler(handler, req, res) {
  Promise.resolve(handler(req, res)).catch((err) => {
    console.error("[dev-server] Unhandled API handler error:", err);
    if (!res.headersSent) {
      sendJsonResponse(res, 500, {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "伺服器發生預期外錯誤，請稍後再試"
        }
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });
}

export function createAppServer() {
  return http.createServer((req, res) => {
    const rawUrl = String(req.url || "/");
    if (rawUrl.length > MAX_URL_LENGTH) {
      const pathPart = rawUrl.split(/[?#]/, 1)[0];
      const isApiRoute = pathPart === "/api" || pathPart.startsWith("/api/");
      if (isApiRoute) {
        sendJsonResponse(res, 414, {
          ok: false,
          error: {
            code: "URI_TOO_LONG",
            message: "請求網址過長"
          }
        });
      } else {
        sendPlainError(res, 414, "URI Too Long");
      }
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, "http://127.0.0.1");
    } catch {
      sendJsonResponse(res, 400, {
        ok: false,
        error: {
          code: "BAD_REQUEST",
          message: "Invalid request URL"
        }
      });
      return;
    }

    const pathname = parsedUrl.pathname;

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      if (pathname === "/api/health" || pathname === "/api/health/") {
        req.query = buildQueryObject(parsedUrl.searchParams);
        invokeApiHandler(healthHandler, req, res);
        return;
      }

      if (pathname === "/api/letters" || pathname === "/api/letters/") {
        req.query = buildQueryObject(parsedUrl.searchParams);
        invokeApiHandler(lettersIndexHandler, req, res);
        return;
      }

      if (pathname === "/api/concerts" || pathname === "/api/concerts/") {
        req.query = buildQueryObject(parsedUrl.searchParams);
        invokeApiHandler(concertsIndexHandler, req, res);
        return;
      }

      const likeMatch = pathname.match(/^\/api\/letters\/([^/]+)\/like\/?$/);
      if (likeMatch) {
        const decodedId = safeDecode(likeMatch[1]);
        if (decodedId === null) {
          sendJsonResponse(res, 400, {
            ok: false,
            error: {
              code: "INVALID_ID",
              message: "無效的短箋編號"
            }
          });
          return;
        }
        req.query = buildQueryObject(parsedUrl.searchParams, { id: decodedId });
        invokeApiHandler(letterLikeHandler, req, res);
        return;
      }

      const idMatch = pathname.match(/^\/api\/letters\/([^/]+)\/?$/);
      if (idMatch) {
        const decodedId = safeDecode(idMatch[1]);
        if (decodedId === null) {
          sendJsonResponse(res, 400, {
            ok: false,
            error: {
              code: "INVALID_ID",
              message: "無效的短箋編號"
            }
          });
          return;
        }
        req.query = buildQueryObject(parsedUrl.searchParams, { id: decodedId });
        invokeApiHandler(letterByIdHandler, req, res);
        return;
      }

      const concertIdMatch = pathname.match(/^\/api\/concerts\/([^/]+)\/?$/);
      if (concertIdMatch) {
        const decodedId = safeDecode(concertIdMatch[1]);
        if (decodedId === null) {
          sendJsonResponse(res, 400, {
            ok: false,
            error: {
              code: "INVALID_ID",
              message: "無效的演唱會編號"
            }
          });
          return;
        }
        req.query = buildQueryObject(parsedUrl.searchParams, { id: decodedId });
        invokeApiHandler(concertByIdHandler, req, res);
        return;
      }

      sendJsonResponse(res, 404, {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "API endpoint not found"
        }
      });
      return;
    }

    const resolved = resolveAllowedStaticFile(pathname);
    if (!resolved) {
      sendPlainError(res, 404, "Not Found");
      return;
    }

    const method = String(req.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      sendPlainError(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
      return;
    }

    const ext = path.extname(resolved.filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    const rangeHeader = req.headers ? req.headers.range : undefined;
    const range = rangeHeader ? parseByteRange(String(rangeHeader), resolved.size) : null;

    if (range === "unsatisfiable") {
      sendPlainError(res, 416, "Range Not Satisfiable", {
        "Content-Range": `bytes */${resolved.size}`,
        "Accept-Ranges": "bytes"
      });
      return;
    }

    const isPartial = range !== null;
    const start = isPartial ? range.start : 0;
    const end = isPartial ? range.end : resolved.size - 1;
    const contentLength = resolved.size === 0 ? 0 : end - start + 1;

    const headers = {
      "Content-Type": contentType,
      "Content-Length": String(contentLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      ...STATIC_SECURITY_HEADERS
    };
    if (isPartial) {
      headers["Content-Range"] = `bytes ${start}-${end}/${resolved.size}`;
    }

    res.writeHead(isPartial ? 206 : 200, headers);

    if (method === "HEAD" || contentLength === 0) {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolved.filePath, { start, end });
    stream.on("error", (err) => {
      console.error("[dev-server] Static file read error:", err);
      if (!res.headersSent) {
        sendPlainError(res, 500, "Internal Server Error");
      } else {
        res.destroy(err);
      }
    });
    stream.pipe(res);
  });
}

function startCliServer() {
  const rawPort = process.env.PORT;
  const parsedPort = rawPort !== undefined && rawPort !== "" ? Number(rawPort) : 3000;
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535
    ? parsedPort
    : 3000;

  const server = createAppServer();

  server.listen(port, "127.0.0.1", () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : port;
    console.log(`ATELIER IVE dev server listening at http://127.0.0.1:${actualPort}`);
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => {
      process.exit(0);
    });
    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
    const timer = setTimeout(() => process.exit(0), 2000);
    timer.unref();
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  startCliServer();
}
