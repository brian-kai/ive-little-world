"use strict";

const {
  sendJson,
  sendError,
  getLetterIdFromRequest,
  getClientIp,
  requireTokenHash,
  enforceRateLimit,
  createApiHandler
} = require("../_lib/http");
const { isValidLetterId } = require("../_lib/security");
const { getStore } = require("../_lib/store");
const { hashIdentifier } = require("../_lib/validation");

module.exports = createApiHandler({
  methods: ["DELETE", "OPTIONS"],
  tag: "api/letters/[id]",
  async run(req, res) {
    const authorHash = requireTokenHash(req);
    const id = getLetterIdFromRequest(req);
    if (!id || !isValidLetterId(id)) return sendError(res, 400, "INVALID_ID", "無效的短箋編號");

    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();
    await enforceRateLimit(store, res, {
      primaryKey: `delete:${ipHash}:${authorHash}`,
      action: "delete",
      ipKey: `delete-ip:${ipHash}`,
      ipAction: "deleteIp",
      message: "操作太頻繁，請稍候再試"
    });

    const result = await store.deleteLetter({ id, authorHash });
    return sendJson(res, 200, { ok: true, deletedId: result.deletedId });
  }
});
