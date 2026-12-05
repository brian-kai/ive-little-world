const {
  setStandardHeaders,
  sendJson,
  sendError,
  readJsonBody,
  getQueryParams,
  getDeviceToken,
  getClientIp,
  handleOptions
} = require("../_lib/http");
const { getRateLimitConfig } = require("../_lib/rate-limit");
const {
  isUrlTooLong,
  verifySameOriginRequest,
  verifyClientHeader,
  requireJsonContentType,
  applyRateLimitHeaders
} = require("../_lib/security");
const { getStore } = require("../_lib/store");
const {
  validateDeviceToken,
  hashIdentifier,
  validateLetterInput,
  parseListQuery
} = require("../_lib/validation");

const ALLOWED_METHODS = ["GET", "POST", "OPTIONS"];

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

    if (method === "GET") {
      const ipHash = hashIdentifier(getClientIp(req));
      const store = getStore();
      const rlConfig = getRateLimitConfig("read");
      const rl = await store.checkRateLimit({
        key: `read:${ipHash}`,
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

      const rawToken = getDeviceToken(req);
      let viewerHash = null;
      if (rawToken) {
        const tokenCheck = validateDeviceToken(rawToken);
        if (tokenCheck && tokenCheck.valid) {
          viewerHash = hashIdentifier(tokenCheck.token);
        }
      }

      const query = parseListQuery(getQueryParams(req));
      const result = await store.listLetters({
        to: query.to,
        sort: query.sort,
        limit: query.limit,
        offset: query.offset,
        viewerHash
      });

      return sendJson(res, 200, {
        ok: true,
        storage: store.storageType,
        ...result
      });
    }

    if (method === "POST") {
      const ctCheck = requireJsonContentType(req);
      if (!ctCheck.ok) {
        return sendError(res, ctCheck.status, ctCheck.code, ctCheck.message);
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

      const authorHash = hashIdentifier(tokenCheck.token);
      const ipHash = hashIdentifier(getClientIp(req));
      const store = getStore();

      const rlConfig = getRateLimitConfig("post");
      const rl = await store.checkRateLimit({
        key: `post:${ipHash}:${authorHash}`,
        limit: rlConfig.limit,
        windowSec: rlConfig.windowSec
      });
      if (!rl.allowed) {
        applyRateLimitHeaders(res, rl, rlConfig.limit);
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          "發送太頻繁，請稍候再試",
          { "Retry-After": String(rl.retryAfterSec) }
        );
      }

      const rlIpConfig = getRateLimitConfig("postIp");
      const rlIp = await store.checkRateLimit({
        key: `post-ip:${ipHash}`,
        limit: rlIpConfig.limit,
        windowSec: rlIpConfig.windowSec
      });
      if (!rlIp.allowed) {
        applyRateLimitHeaders(res, rlIp, rlIpConfig.limit);
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          "發送太頻繁，請稍候再試",
          { "Retry-After": String(rlIp.retryAfterSec) }
        );
      }

      const useIpHeader =
        rlIp.remaining < rl.remaining ||
        (rlIp.remaining === rl.remaining && rlIpConfig.limit < rlConfig.limit);
      applyRateLimitHeaders(
        res,
        useIpHeader ? rlIp : rl,
        useIpHeader ? rlIpConfig.limit : rlConfig.limit
      );

      const body = await readJsonBody(req);
      const validation = validateLetterInput(body);
      if (!validation.ok) {
        return sendError(
          res,
          validation.status || 400,
          validation.code || "VALIDATION_ERROR",
          validation.message
        );
      }

      const letter = await store.createLetter({
        to: validation.data.to,
        toLabel: validation.data.toLabel,
        author: validation.data.author,
        body: validation.data.body,
        authorHash
      });

      return sendJson(res, 201, {
        ok: true,
        letter
      });
    }

    return sendError(
      res,
      405,
      "METHOD_NOT_ALLOWED",
      "不支援的請求方法",
      { Allow: ALLOWED_METHODS.join(", ") }
    );
  } catch (err) {
    if (err && err.statusCode && err.code) {
      return sendError(res, err.statusCode, err.code, err.message);
    }
    console.error("[api/letters] Unhandled error:", err);
    return sendError(
      res,
      500,
      "INTERNAL_ERROR",
      "伺服器發生預期外錯誤，請稍後再試"
    );
  }
};
