"use strict";

const { createFileStore } = require("./store-file");
const { createPostgresStore } = require("./store-postgres");

let testingStore = null;
let cachedStore = null;
let cachedKey = null;

function getStore() {
  if (testingStore) {
    return testingStore;
  }

  const connectionString =
    process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  const filePath = process.env.ATELIER_DATA_FILE || "";
  const nextKey = connectionString
    ? `pg:${connectionString}`
    : `file:${filePath}`;

  if (!cachedStore || cachedKey !== nextKey) {
    if (connectionString) {
      cachedStore = createPostgresStore({ connectionString });
    } else {
      cachedStore = createFileStore(filePath ? { filePath } : {});
    }
    cachedKey = nextKey;
  }

  return cachedStore;
}

function setStoreForTesting(store) {
  testingStore = store || null;
}

function resetStore() {
  testingStore = null;
  cachedStore = null;
  cachedKey = null;
}

module.exports = {
  getStore,
  createFileStore,
  createPostgresStore,
  setStoreForTesting,
  resetStore
};
