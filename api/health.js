const {
  setStandardHeaders,
  sendJson,
  sendError,
  handleOptions
} = require("./_lib/http");
const { getStore } = require("./_lib/store");

const ALLOWED_METHODS = ["GET", "OPTIONS"];

module.exports = async function handler(req, res) {
  setStandardHeaders(res);

  try {
    if (handleOptions(req, res, ALLOWED_METHODS)) {
      return;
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

    const store = getStore();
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
    return sendError(
      res,
      500,
      "INTERNAL_ERROR",
      "伺服器發生預期外錯誤，請稍後再試"
    );
  }
};
