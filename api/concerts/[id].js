"use strict";

const {
  setStandardHeaders,
  sendJson,
  sendError,
  getConcertIdFromRequest,
  getDeviceToken,
  getClientIp,
  handleOptions
} = require("../_lib/http");
const { getRateLimitConfig } = require("../_lib/rate-limit");
const {
  isUrlTooLong,
  verifySameOriginRequest,
  verifyClientHeader,
  applyRateLimitHeaders
} = require("../_lib/security");
const { getStore } = require("../_lib/store");
const { validateDeviceToken, hashIdentifier } = require("../_lib/validation");
const { isValidConcertId } = require("../_lib/concert-validation");

const ALLOWED_METHODS = ["DELETE", "OPTIONS"];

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
    if (method !== "DELETE") {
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

    const id = getConcertIdFromRequest(req);
    if (!id || !isValidConcertId(id)) {
      return sendError(res, 400, "INVALID_ID", "無效的演唱會編號");
    }

    const ownerHash = hashIdentifier(tokenCheck.token);
    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();

    const rlConfig = getRateLimitConfig("delete");
    const rl = await store.checkRateLimit({
      key: `delete:concerts:${ipHash}:${ownerHash}`,
      limit: rlConfig.limit,
      windowSec: rlConfig.windowSec
    });
    if (!rl.allowed) {
      applyRateLimitHeaders(res, rl, rlConfig.limit);
      return sendError(
        res,
        429,
        "RATE_LIMITED",
        "操作太頻繁，請稍候再試",
        { "Retry-After": String(rl.retryAfterSec) }
      );
    }

    const rlIpConfig = getRateLimitConfig("deleteIp");
    const rlIp = await store.checkRateLimit({
        key: `delete-ip:concerts:${ipHash}`,
      limit: rlIpConfig.limit,
      windowSec: rlIpConfig.windowSec
    });
    if (!rlIp.allowed) {
      applyRateLimitHeaders(res, rlIp, rlIpConfig.limit);
      return sendError(
        res,
        429,
        "RATE_LIMITED",
        "操作太頻繁，請稍候再試",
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

    const result = await store.deleteConcert({ id, ownerHash });
    if (!result || !result.ok) {
      if (result && result.reason === "FORBIDDEN") {
        return sendError(res, 403, "FORBIDDEN", "僅原發表裝置可移除這則演唱會影像");
      }
      return sendError(res, 404, "CONCERT_NOT_FOUND", "找不到指定的演唱會影像");
    }

    return sendJson(res, 200, {
      ok: true,
      deleted: true,
      id: result.id
    });
  } catch (err) {
    if (err && err.statusCode && err.code) {
      return sendError(res, err.statusCode, err.code, err.message);
    }
    console.error("[api/concerts/[id]] Unhandled error:", err);
    return sendError(
      res,
      500,
      "INTERNAL_ERROR",
      "伺服器發生預期外錯誤，請稍後再試"
    );
  }
};
