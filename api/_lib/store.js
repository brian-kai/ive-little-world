"use strict";

const { createFileStore } = require("./store-file");
const {
  createPostgresStore,
  resolvePostgresEnvConnectionString
} = require("./store-postgres");

let testingStore = null;
let cachedStore = null;
let cachedKey = null;

function getStore() {
  if (testingStore) {
    return testingStore;
  }

  const connectionString = resolvePostgresEnvConnectionString(process.env);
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
  try {
    delete require.cache[require.resolve("./store-file")];
    delete require.cache[require.resolve("./store-postgres")];
  } catch {
    // ignore
  }
}

module.exports = {
  getStore,
  createFileStore,
  createPostgresStore,
  resolvePostgresEnvConnectionString,
  setStoreForTesting,
  resetStore
};
