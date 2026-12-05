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
  ".ico": "image/x-icon"
};

export const STATIC_SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com; font-src 'self'; connect-src 'self'; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com; media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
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
  }

  if (normalized.endsWith(".mjs")) {
    return null;
  }

  const isAllowed =
    normalized === "/index.html" ||
    normalized === "/member.html" ||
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

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": String(resolved.size),
      "Cache-Control": "no-store",
      ...STATIC_SECURITY_HEADERS
    });

    if (method === "HEAD") {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolved.filePath);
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
