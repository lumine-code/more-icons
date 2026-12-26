const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("Seti grammar-dependent icon ownership", () => {
  let main, service, subscriptions;
  const classesFor = (filePath) => service.iconFor({ path: filePath, hints: {} }).classes;

  beforeEach(async () => {
    lumine.config.set("theme.mode", "dark");
    await lumine.packages.activatePackage("language-python");
    await lumine.packages.activatePackage("language-javascript");
    lumine.config.set("more-icons.set", "seti");
    await lumine.packages.activatePackage(path.join(__dirname, "../.."));
    main = lumine.packages.getActivePackage("more-icons").mainModule;
    service = main.provideIcons();
    await conditionPromise(() => service.iconFor({ path: "/p/main.js", hints: {} }) !== null);
    subscriptions = [];
  });

  afterEach(async () => {
    for (const subscription of subscriptions) subscription.dispose();
    await lumine.packages.deactivatePackage("more-icons");
  });

  const iconElement = (filePath) => {
    const element = document.createElement("span");
    subscriptions.push(
      lumine.icons.applyTo(element, { path: filePath, context: "spec", hints: {} }),
    );
    return element;
  };

  it("keeps path-specific grammar icons separate for the same basename", () => {
    lumine.config.set("core.customFileTypes", {
      "source.python": ["python/entry.auditicon"],
      "source.js": ["javascript/entry.auditicon"],
    });

    assert.ok(classesFor("/p/python/entry.auditicon").includes("mi-s-_python"));
    assert.ok(classesFor("/p/javascript/entry.auditicon").includes("mi-s-_javascript"));
  });

  it("refreshes the actual provider and DOM after custom file types change", async (t) => {
    const file = "/p/entry.auditicon";
    lumine.config.set("core.customFileTypes", { "source.python": ["auditicon"] });
    const element = iconElement(file);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_python"), true);
    const changed = t.mock.fn();
    subscriptions.push(service.onDidChange(changed));

    lumine.config.set("core.customFileTypes", { "source.js": ["auditicon"] });

    assert.ok(classesFor(file).includes("mi-s-_javascript"));
    assert.ok(changed.mock.callCount() > 0);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_javascript"), true);
    assert.equal(element.classList.contains("mi-s-_python"), false);
  });

  it("refreshes cached fallback icons when a grammar is registered", async (t) => {
    await lumine.packages.deactivatePackage("language-javascript");
    const file = "/p/entry.auditicon";
    lumine.config.set("core.customFileTypes", { "source.js": ["auditicon"] });
    const element = iconElement(file);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_default"), true);
    const changed = t.mock.fn();
    subscriptions.push(service.onDidChange(changed));

    await lumine.packages.activatePackage("language-javascript");

    assert.ok(classesFor(file).includes("mi-s-_javascript"));
    assert.ok(changed.mock.callCount() > 0);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_javascript"), true);
  });

  it("refreshes icons when their grammar is removed", async (t) => {
    const file = "/p/entry.auditicon";
    lumine.config.set("core.customFileTypes", { "source.js": ["auditicon"] });
    const element = iconElement(file);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_javascript"), true);
    const changed = t.mock.fn();
    subscriptions.push(service.onDidChange(changed));

    await lumine.packages.deactivatePackage("language-javascript");

    assert.ok(classesFor(file).includes("mi-s-_default"));
    assert.ok(changed.mock.callCount() > 0);
    await flushMicrotasks();
    assert.equal(element.classList.contains("mi-s-_default"), true);
  });

  it("keeps static name and extension matches ahead of grammar selection", (t) => {
    const select = t.mock.method(lumine.grammars, "selectGrammar");
    const seti = require("../../lib/set-seti");

    assert.ok(seti.resolve("/p/file.apex").includes("mi-s-_salesforce"));
    assert.deepEqual(
      select.mock.calls.map((call) => call.arguments).filter(([file]) => file === "/p/file.apex"),
      [],
    );
  });

  it("preserves the style and font lifetime during grammar invalidation", async () => {
    const style = document.head.querySelector('style[data-dynamic-style="more-icons"]');
    const font = Array.from(style.sheet.cssRules).find(
      (rule) => rule.type === CSSRule.FONT_FACE_RULE,
    );
    classesFor("/p/script.py");
    const ruleCount = style.sheet.cssRules.length;
    lumine.config.set("core.customFileTypes", { "source.python": ["auditicon"] });
    await lumine.packages.deactivatePackage("language-javascript");

    assert.equal(document.head.querySelector('style[data-dynamic-style="more-icons"]'), style);
    assert.ok(Array.from(style.sheet.cssRules).includes(font));
    assert.equal(style.sheet.cssRules.length, ruleCount);
  });

  it("releases grammar and config listeners when the provider deactivates", async (t) => {
    const seti = require("../../lib/set-seti");
    const clear = t.mock.method(seti, "clearCache");
    await lumine.packages.deactivatePackage("more-icons");
    lumine.config.set("core.customFileTypes", { "source.js": ["auditicon"] });
    await lumine.packages.deactivatePackage("language-javascript");
    await lumine.packages.activatePackage("language-javascript");

    assert.equal(clear.mock.callCount(), 0);
    assert.equal(document.head.querySelector('style[data-dynamic-style="more-icons"]'), null);
  });
});
