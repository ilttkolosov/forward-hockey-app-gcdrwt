const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const session = read("services/messengerSession.ts");
const api = read("services/messengerApi.ts");
const auth = read("contexts/MessengerAuthContext.tsx");
const register = read("app/messenger/register.tsx");
assert.match(session, /SESSION_RECOVERY_KEY/);
assert.match(session, /SESSION_PRESENT_KEY/);
assert.match(session, /hasMessengerSessionMarker/);
assert.match(api, /requestMessengerRefresh/);
assert.match(api, /auth\.refresh\.legacy_fallback/);
assert.match(api, /TERMINAL_REFRESH_ERROR_CODES/);
assert.doesNotMatch(api, /if \(error\.status === 401\) await clearMessengerSession/);
assert.match(auth, /hasMessengerSessionMarker/);
assert.match(register, /authStatus === "loading"/);
const secure = new Map();
const storage = new Map();
let unavailable = false;
let nextId = 0;
function startProcess() {
  const exports = {};
  const modules = {
    "expo-secure-store": {
      isAvailableAsync: async () => true,
      getItemAsync: async key => {
        if (unavailable) throw Error("Keychain temporarily locked");
        return secure.get(key) ?? null;
      },
      setItemAsync: async (key, value) => { secure.set(key, value); },
      deleteItemAsync: async key => { secure.delete(key); },
    },
    "@react-native-async-storage/async-storage": {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => { storage.set(key, value); },
      removeItem: async key => { storage.delete(key); },
    },
    "expo-crypto": { randomUUID: () => String(++nextId) },
  };
  vm.runInNewContext(ts.transpileModule(session, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { exports, require: name => modules[name] });
  return exports;
}

(async () => {
  const initial = {
    user: { id: "first" }, access_token: "access-1", refresh_token: "refresh-1",
    refresh_token_expires_at: "2036-11-28T00:00:00Z",
  };
  let app = startProcess();
  const deviceIds = await Promise.all([app.getMessengerDeviceId(), app.getMessengerDeviceId()]);
  assert.equal(deviceIds[0], deviceIds[1]);
  await app.saveMessengerSession(initial);

  app = startProcess();
  unavailable = true;
  assert.equal(await app.loadMessengerSession(), null);
  assert.equal(await app.hasMessengerSessionMarker(), true);
  unavailable = false;
  assert.equal((await app.loadMessengerSession()).refresh_token, initial.refresh_token);
  assert.equal(await app.getMessengerDeviceId(), deviceIds[0]);
  const newer = { ...initial, access_token: "access-2" };
  await app.updateMessengerSessionIfCurrent(initial, () => newer);
  assert.equal((await startProcess().loadMessengerSession()).access_token, newer.access_token);

  const second = { ...initial, user: { id: "second" }, refresh_token: "refresh-2" };
  await Promise.all([
    app.saveMessengerSession(second),
    app.updateMessengerSessionIfCurrent(initial, () => null),
  ]);
  assert.equal((await app.loadMessengerSession()).user.id, "second");
  await Promise.all([
    app.clearMessengerSession(),
    app.updateMessengerSessionIfCurrent(second, () => second),
  ]);
  assert.equal(await app.loadMessengerSession(), null);
  assert.equal(await startProcess().loadMessengerSession(), null);
  console.log("Messenger persistent session, device ID, Keychain recovery and logout races passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
