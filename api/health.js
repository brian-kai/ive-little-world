"use strict";

const { sendJson, getClientIp, enforceRateLimit, createApiHandler } = require("./_lib/http");
const { getStore } = require("./_lib/store");
const { hashIdentifier } = require("./_lib/validation");

module.exports = createApiHandler({
  methods: ["GET", "OPTIONS"],
  tag: "api/health",
  includeReasonCode: true,
  async run(req, res) {
    const ipHash = hashIdentifier(getClientIp(req));
    const store = getStore();
    await enforceRateLimit(store, res, {
      primaryKey: `health:${ipHash}`,
      action: "health",
      message: "請求太頻繁，請稍候再試"
    });
    const health = await store.health();
    return sendJson(res, 200, {
      ok: true,
      service: "atelier-ive-letters-api",
      storage: (health && health.storage) || store.storageType,
      timestamp: new Date().toISOString()
    });
  }
});
