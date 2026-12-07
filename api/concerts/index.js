"use strict";

const {
  sendJson,
  sendError,
  readJsonBody,
  getClientIp,
  resolveViewerHash,
  requireTokenHash,
  enforceRateLimit,
  createApiHandler
} = require("../_lib/http");
const { requireJsonContentType } = require("../_lib/security");
const { getStore } = require("../_lib/store");
const { hashIdentifier } = require("../_lib/validation");
const { validateConcertInput } = require("../_lib/concert-validation");

module.exports = createApiHandler({
  methods: ["GET", "POST", "OPTIONS"],
  tag: "api/concerts",
  async run(req, res, method) {
    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();

    if (method === "GET") {
      await enforceRateLimit(store, res, { primaryKey: `read:concerts:${ipHash}`, action: "read", message: "請求太頻繁，請稍候再試" });
      const result = await store.listConcerts({ viewerHash: resolveViewerHash(req) });
      return sendJson(res, 200, { ok: true, storage: store.storageType, concerts: result.concerts, total: result.total });
    }

    const ctCheck = requireJsonContentType(req);
    if (!ctCheck.ok) return sendError(res, ctCheck.status, ctCheck.code, ctCheck.message);

    const ownerHash = requireTokenHash(req);
    await enforceRateLimit(store, res, {
      primaryKey: `post:concerts:${ipHash}:${ownerHash}`,
      action: "post",
      ipKey: `post-ip:concerts:${ipHash}`,
      ipAction: "postIp",
      message: "發送太頻繁，請稍候再試"
    });

    const validation = validateConcertInput(await readJsonBody(req));
    if (!validation.valid) return sendError(res, 400, "VALIDATION_ERROR", validation.errors.join("; "));

    const concert = await store.createConcert({ ...validation.data, ownerHash });
    return sendJson(res, 201, { ok: true, concert });
  }
});
