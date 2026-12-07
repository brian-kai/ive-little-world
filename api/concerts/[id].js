"use strict";

const {
  sendJson,
  sendError,
  getConcertIdFromRequest,
  getClientIp,
  requireTokenHash,
  enforceRateLimit,
  createApiHandler
} = require("../_lib/http");
const { isValidConcertId } = require("../_lib/concert-validation");
const { getStore } = require("../_lib/store");
const { hashIdentifier } = require("../_lib/validation");

module.exports = createApiHandler({
  methods: ["DELETE", "OPTIONS"],
  tag: "api/concerts/[id]",
  async run(req, res) {
    const ownerHash = requireTokenHash(req);
    const id = getConcertIdFromRequest(req);
    if (!id || !isValidConcertId(id)) return sendError(res, 400, "INVALID_ID", "無效的演唱會編號");

    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();
    await enforceRateLimit(store, res, {
      primaryKey: `delete:concerts:${ipHash}:${ownerHash}`,
      action: "delete",
      ipKey: `delete-ip:concerts:${ipHash}`,
      ipAction: "deleteIp",
      message: "操作太頻繁，請稍候再試"
    });

    const result = await store.deleteConcert({ id, ownerHash });
    if (!result || !result.ok) {
      return result && result.reason === "FORBIDDEN"
        ? sendError(res, 403, "FORBIDDEN", "僅原發表裝置可移除這則演唱會影像")
        : sendError(res, 404, "CONCERT_NOT_FOUND", "找不到指定的演唱會影像");
    }
    return sendJson(res, 200, { ok: true, deleted: true, id: result.id });
  }
});
