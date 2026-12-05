const {
  setStandardHeaders,
  sendJson,
  sendError,
  getClientIp,
  handleOptions
} = require("./_lib/http");
const { getRateLimitConfig } = require("./_lib/rate-limit");
const {
  isUrlTooLong,
  verifySameOriginRequest,
  verifyClientHeader,
  applyRateLimitHeaders
} = require("./_lib/security");
const { getStore } = require("./_lib/store");
const { hashIdentifier } = require("./_lib/validation");

const ALLOWED_METHODS = ["GET", "OPTIONS"];

module.exports = async function handler(req, res) {
  setStandardHeaders(res);

  try {
    if (handleOptions(req, res, ALLOWED_METHODS)) {
      return;
    }

    if (isUrlTooLong(req)) {
      return sendError(res, 414, "URI_TOO_LONG", "請求網址長度超過上限");
    }

    const originCheck = verifySameOriginRequest(req);
    if (!originCheck.ok) {
      return sendError(res, originCheck.status, originCheck.code, originCheck.message);
    }

    const clientCheck = verifyClientHeader(req);
    if (!clientCheck.ok) {
      return sendError(res, clientCheck.status, clientCheck.code, clientCheck.message);
    }

    const method = String(req.method || "").toUpperCase();
    if (method !== "GET") {
      return sendError(
        res,
        405,
        "METHOD_NOT_ALLOWED",
        "不支援的請求方法",
        { Allow: ALLOWED_METHODS.join(", ") }
      );
    }

    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();
    const rlConfig = getRateLimitConfig("health");
    const rl = await store.checkRateLimit({
      key: `health:${ipHash}`,
      limit: rlConfig.limit,
      windowSec: rlConfig.windowSec
    });
    applyRateLimitHeaders(res, rl, rlConfig.limit);
    if (!rl.allowed) {
      return sendError(
        res,
        429,
        "RATE_LIMITED",
        "請求太頻繁，請稍候再試",
        { "Retry-After": String(rl.retryAfterSec) }
      );
    }

    const health = await store.health();

    return sendJson(res, 200, {
      ok: true,
      service: "atelier-ive-letters-api",
      storage: (health && health.storage) || store.storageType,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    if (err && err.statusCode && err.code) {
      return sendError(res, err.statusCode, err.code, err.message);
    }
    console.error("[api/health] Unhandled error:", err);
    const reasonCode =
      err && typeof err.code === "string" && /^[A-Za-z0-9_-]{2,48}$/.test(err.code)
        ? err.code
        : undefined;
    return sendJson(res, 500, {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "伺服器發生預期外錯誤，請稍後再試",
        ...(reasonCode ? { reasonCode } : {})
      }
    });
  }
};
