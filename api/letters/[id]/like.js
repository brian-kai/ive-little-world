const {
  setStandardHeaders,
  sendJson,
  sendError,
  getLetterIdFromRequest,
  getDeviceToken,
  getClientIp,
  handleOptions
} = require("../../_lib/http");
const { getRateLimitConfig } = require("../../_lib/rate-limit");
const { getStore } = require("../../_lib/store");
const { validateDeviceToken, hashIdentifier } = require("../../_lib/validation");

const ALLOWED_METHODS = ["POST", "OPTIONS"];

module.exports = async function handler(req, res) {
  setStandardHeaders(res);

  try {
    if (handleOptions(req, res, ALLOWED_METHODS)) {
      return;
    }

    const method = String(req.method || "").toUpperCase();
    if (method !== "POST") {
      return sendError(
        res,
        405,
        "METHOD_NOT_ALLOWED",
        "不支援的請求方法",
        { Allow: ALLOWED_METHODS.join(", ") }
      );
    }

    const rawToken = getDeviceToken(req);
    const tokenCheck = validateDeviceToken(rawToken);
    if (!tokenCheck || !tokenCheck.valid) {
      return sendError(
        res,
        400,
        "INVALID_TOKEN",
        "缺少或無效的裝置識別碼，請重新整理頁面"
      );
    }

    const id = getLetterIdFromRequest(req);
    if (!id) {
      return sendError(res, 400, "INVALID_ID", "無效的短箋編號");
    }

    const voterHash = hashIdentifier(tokenCheck.token);
    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();

    const rlConfig = getRateLimitConfig("like");
    const rl = await store.checkRateLimit({
      key: `like:${ipHash}:${voterHash}`,
      limit: rlConfig.limit,
      windowSec: rlConfig.windowSec
    });

    if (!rl.allowed) {
      return sendError(
        res,
        429,
        "RATE_LIMITED",
        "操作太頻繁，請稍候再試",
        { "Retry-After": String(rl.retryAfterSec) }
      );
    }

    const result = await store.toggleLike({ id, voterHash });

    return sendJson(res, 200, {
      ok: true,
      id: result.id,
      liked: result.liked,
      hearts: result.hearts
    });
  } catch (err) {
    if (err && err.statusCode && err.code) {
      return sendError(res, err.statusCode, err.code, err.message);
    }
    console.error("[api/letters/[id]/like] Unhandled error:", err);
    return sendError(
      res,
      500,
      "INTERNAL_ERROR",
      "伺服器發生預期外錯誤，請稍後再試"
    );
  }
};
