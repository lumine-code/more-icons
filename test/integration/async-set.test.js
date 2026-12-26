const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("native icon set initialization ownership", () => {
  let pack, loader, service;
  const target = { path: "/p/main.js", hints: {} };
  const deferred = () => {
    let resolve;
    const promise = new Promise((complete) => {
      resolve = complete;
    });
    return { promise, resolve };
  };

  beforeEach(() => {
    lumine.config.set("more-icons.set", "file-icons");
    pack = lumine.packages.loadPackage("more-icons");
    pack.requireMainModule();
    loader = require("../../lib/set-loader");
  });
  afterEach(async () => {
    await lumine.packages.deactivatePackage("more-icons");
    lumine.config.unset("more-icons.set");
  });

  it("does not install or read a set after deactivation during its import", async (t) => {
    const loading = deferred();
    const next = { load: t.mock.fn() };
    t.mock.method(loader, "load", () => loading.promise);
    await lumine.packages.activatePackage("more-icons");
    await lumine.packages.deactivatePackage("more-icons");
    loading.resolve(next);
    await flushMicrotasks();
    assert.equal(next.load.mock.callCount(), 0);
    assert.equal(document.head.querySelector('style[data-dynamic-style="more-icons"]'), null);
  });

  it("ignores an old import after the configured icon set changes", async (t) => {
    const actualSeti = await loader.load("seti");
    const loading = deferred();
    const retired = { load: t.mock.fn() };
    t.mock.method(loader, "load", (name) =>
      name === "file-icons" ? loading.promise : Promise.resolve(actualSeti),
    );
    await lumine.packages.activatePackage("more-icons");
    service = pack.mainModule.provideIcons();
    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service.iconFor(target)?.classes.some((name) => name.startsWith("mi-s-")),
    );
    loading.resolve(retired);
    await flushMicrotasks();
    assert.equal(retired.load.mock.callCount(), 0);
    assert.equal(
      service.iconFor(target).classes.some((name) => name.startsWith("mi-s-")),
      true,
    );
  });

  it("keeps the core fallback after a failed import and retries on a later request", async (t) => {
    const actualLoad = loader.load.bind(loader);
    let first = true;
    t.mock.method(loader, "load", (name) => {
      if (first) {
        first = false;
        return Promise.reject(new Error("Cannot import icon set"));
      }
      return actualLoad(name);
    });
    const warning = t.mock.method(lumine.notifications, "addError", () => {});
    await lumine.packages.activatePackage("more-icons");
    service = pack.mainModule.provideIcons();
    await conditionPromise(() => warning.mock.callCount() > 0);
    assert.equal(service.iconFor(target), null);
    await conditionPromise(() => service.iconFor(target) !== null);
    assert.ok(service.iconFor(target).classes.includes("mi-g-js-icon"));
  });
});
