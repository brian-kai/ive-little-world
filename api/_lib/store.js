"use strict";

const { createFileStore } = require("./store-file");
const { createPostgresStore, resolvePostgresEnvConnectionString } = require("./store-postgres");

let testingStore = null;
let cachedStore = null;
let cachedKey = null;

function getStore() {
  if (testingStore) return testingStore;
  const conn = resolvePostgresEnvConnectionString(process.env);
  const filePath = process.env.ATELIER_DATA_FILE || "";
  const nextKey = conn ? `pg:${conn}` : `file:${filePath}`;
  if (!cachedStore || cachedKey !== nextKey) {
    cachedStore = conn
      ? createPostgresStore({ connectionString: conn })
      : createFileStore(filePath ? { filePath } : {});
    cachedKey = nextKey;
  }
  return cachedStore;
}

const setStoreForTesting = (store) => { testingStore = store || null; };

function resetStore() {
  testingStore = cachedStore = cachedKey = null;
  try {
    delete require.cache[require.resolve("./store-file")];
    delete require.cache[require.resolve("./store-postgres")];
  } catch {}
}

module.exports = {
  getStore,
  createFileStore,
  createPostgresStore,
  resolvePostgresEnvConnectionString,
  setStoreForTesting,
  resetStore
};
