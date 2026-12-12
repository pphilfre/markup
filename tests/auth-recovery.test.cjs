const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const source = ts.transpileModule(readFileSync(require.resolve("../src/lib/tauri.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function setup(fetcher) {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const clock = { now: () => 1000 };
  const result = {};
  new Function("exports", "window", "sessionStorage", "localStorage", "fetch", "Date", source)(
    result, { __TAURI_INTERNALS__: {} }, storage, storage, fetcher, clock);
  const token = (sub, exp) => "header." + Buffer.from(JSON.stringify({ sub, exp })).toString("base64url") + ".signature";
  return { auth: result, clock, token };
}
test("offline fallback rechecks expiry and publishes session termination", async () => {
  let context;
  context = setup(async (_url, options) => {
    assert.ok(options.signal);
    context.clock.now = () => 3000;
    throw new Error("offline");
  });
  const { auth, token } = context;
  auth.storeDesktopSession(token("old", 2));
  const events = [];
  auth.subscribeDesktopSession((ended) => events.push(ended));
  const result = await auth.getClientAuthToken();
  assert.equal(result.accessToken, null);
  assert.equal(result.desktopSessionEnded, true);
  assert.equal(auth.getDesktopToken(), null);
  assert.deepEqual(events, [true]);
  auth.storeDesktopSession(token("new", 20));
  assert.deepEqual(events, [true, false]);
});
test("a delayed rejection cannot clear a newer desktop sign-in", async () => {
  let rejectOld;
  const { auth, token } = setup(() => new Promise((resolve) => { rejectOld = resolve; }));
  auth.storeDesktopSession(token("old", 20));
  const pending = auth.getClientAuthToken();
  const newer = token("new", 30);
  auth.storeDesktopSession(newer);
  rejectOld({ ok: false, status: 401 });
  await pending;
  assert.equal(auth.getDesktopToken(), newer);
});
test("temporary outages retain unexpired desktop credentials", async () => {
  const { auth, token } = setup(async () => { throw new Error("offline"); });
  const credential = token("user", 20);
  auth.storeDesktopSession(credential);
  const result = await auth.getClientAuthToken();
  assert.equal(result.accessToken, credential);
  assert.equal(auth.getDesktopToken(), credential);
});
