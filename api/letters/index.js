"use strict";

const {
  sendJson,
  sendError,
  readJsonBody,
  getQueryParams,
  getClientIp,
  resolveViewerHash,
  requireTokenHash,
  enforceRateLimit,
  createApiHandler
} = require("../_lib/http");
const { requireJsonContentType } = require("../_lib/security");
const { getStore } = require("../_lib/store");
const { hashIdentifier, validateLetterInput, parseListQuery } = require("../_lib/validation");

module.exports = createApiHandler({
  methods: ["GET", "POST", "OPTIONS"],
  tag: "api/letters",
  async run(req, res, method) {
    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();

    if (method === "GET") {
      await enforceRateLimit(store, res, { primaryKey: `read:${ipHash}`, action: "read", message: "請求太頻繁，請稍候再試" });
      const query = parseListQuery(getQueryParams(req));
      const result = await store.listLetters({ ...query, viewerHash: resolveViewerHash(req) });
      return sendJson(res, 200, { ok: true, storage: store.storageType, ...result });
    }

    const ctCheck = requireJsonContentType(req);
    if (!ctCheck.ok) return sendError(res, ctCheck.status, ctCheck.code, ctCheck.message);

    const authorHash = requireTokenHash(req);
    await enforceRateLimit(store, res, {
      primaryKey: `post:${ipHash}:${authorHash}`,
      action: "post",
      ipKey: `post-ip:${ipHash}`,
      ipAction: "postIp",
      message: "發送太頻繁，請稍候再試"
    });

    const validation = validateLetterInput(await readJsonBody(req));
    if (!validation.ok) {
      return sendError(res, validation.status || 400, validation.code || "VALIDATION_ERROR", validation.message);
    }

    const letter = await store.createLetter({ ...validation.data, authorHash });
    return sendJson(res, 201, { ok: true, letter });
  }
});
