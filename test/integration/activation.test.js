const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const PACKAGE_ROOT = path.join(__dirname, "../..");

function styleElement() {
  return document.head.querySelector('style[data-dynamic-style="more-icons"]');
}

function ruleTexts() {
  const element = styleElement();
  return Array.from(element.sheet.cssRules).map((rule) => rule.cssText);
}

describe("activation bootstrap", () => {
  let service, finishImport;
  beforeEach(async (t) => {
    const pack = lumine.packages.loadPackage(PACKAGE_ROOT);
    pack.requireMainModule();
    const loader = require("../../lib/set-loader");
    const actual = await loader.load("file-icons");
    const loading = new Promise((resolve) => {
      finishImport = () => resolve(actual);
    });
    t.mock.method(loader, "load", () => loading);
    await lumine.packages.activatePackage("more-icons");
    service = pack.mainModule.provideIcons();
  });
  afterEach(async () => {
    await lumine.packages.deactivatePackage("more-icons");
  });
  it("publishes a cheap async facade before warming the icon set", async () => {
    assert.equal(service.async, true);
    assert.equal(styleElement(), null);
    assert.equal(service.iconFor({ path: "/p/script.py", hints: {} }), null);
    finishImport();
    await conditionPromise(() => service.iconFor({ path: "/p/script.py", hints: {} }) !== null);
    assert.notEqual(styleElement(), null);
    assert.ok(
      service.iconFor({ path: "/p/script.py", hints: {} }).classes.includes("mi-g-python-icon"),
    );
  });
});
describe("activation", () => {
  let service;

  // The registry hands providers a normalized target; these specs exercise the
  // service directly, so they build one.
  const iconFor = (filePath, hints = {}) => service.iconFor({ path: filePath, hints });
  const classesFor = (filePath, hints) => iconFor(filePath, hints).classes;

  beforeEach(async () => {
    // The colour classes and the Seti definitions both differ by interface
    // mode, and the spec runner's default is light. Pin it so the expectations
    // below name one palette rather than whichever the runner happened to use.
    lumine.config.set("theme.mode", "dark");

    // Seti routes mainstream languages through `languageIds`, resolved from the
    // grammar the editor picks for the path.
    await lumine.packages.activatePackage("language-javascript");

    lumine.packages.loadPackage(PACKAGE_ROOT);
    await lumine.packages.activatePackage("more-icons");

    service = lumine.packages.getActivePackage("more-icons").mainModule.provideIcons();
    await conditionPromise(() => service.iconFor({ path: "/p/main.js", hints: {} }) !== null);
  });

  afterEach(async () => {
    await lumine.packages.deactivatePackage("more-icons");
  });

  it("installs a single stylesheet holding the fonts and glyph styles", () => {
    assert.notEqual(styleElement(), null);

    const fontFaces = ruleTexts().filter((rule) => rule.startsWith("@font-face"));
    // The file-icons set ships four fonts; Octicons comes from the editor.
    assert.equal(fontFaces.length, 4);
    for (const rule of fontFaces) {
      assert.ok(rule.includes("data:font/woff2;charset=utf-8;base64,"));
    }

    assert.equal(
      ruleTexts().some((rule) => rule.includes(".icon.mi-icon::before")),
      true,
    );
  });

  it("sizes glyphs relative to the editor's icon box", () => {
    const icon = document.createElement("span");
    icon.classList.add("icon", ...classesFor("/p/script.py"));
    icon.style.setProperty("--ui-icon-size", "20px");
    globalThis.attachToDOM(icon);
    const style = getComputedStyle(icon, "::before");
    assert.equal(style.width, "20px");
    assert.equal(style.verticalAlign, "text-bottom");

    assert.ok(classesFor("/p/script.py").includes("mi-g-python-icon"));
    const glyph = ruleTexts().find((rule) => rule.includes("mi-g-python-icon"));
    assert.ok(glyph.includes("calc(var(--ui-icon-size, 16px)"));
    assert.ok(!glyph.includes("top:"));
  });

  it("exposes the colour palette as custom properties", () => {
    const root = ruleTexts().find((rule) => rule.startsWith(":root"));
    assert.ok(root.includes("--mi-medium-yellow:"));
    assert.ok(root.includes("--mi-dark-blue:"));
  });

  it("writes a glyph rule the first time a path needs one", () => {
    const before = ruleTexts().length;
    assert.equal(
      ruleTexts().some((rule) => rule.includes("mi-g-python-icon")),
      false,
    );

    assert.ok(classesFor("/p/script.py").includes("mi-g-python-icon"));

    assert.ok(ruleTexts().length > before);
    assert.equal(
      ruleTexts().some((rule) => rule.includes("mi-g-python-icon")),
      true,
    );
  });

  it("writes each rule only once", () => {
    classesFor("/p/a.py");
    const afterFirst = ruleTexts().length;
    classesFor("/p/b.py");
    assert.equal(ruleTexts().length, afterFirst);
  });

  it("ignores paths that are not strings", () => {
    assert.equal(iconFor(null), null);
    assert.equal(iconFor(undefined), null);
  });

  it("only answers for path targets", () => {
    assert.deepEqual(service.handles, ["path"]);
  });

  it("answers with immutable class descriptors", () => {
    const descriptor = iconFor("/p/script.py");
    assert.equal(descriptor.render, "classes");
    assert.ok(descriptor.classes.includes("mi-g-python-icon"));
    assert.equal(Object.isFrozen(descriptor), true);
  });

  // The file-icons set carries a directory table; Seti's manifest defines no
  // folder glyphs at all, so it declines and the editor's own icon answers.
  it("answers for directories on the file-icons set", () => {
    assert.ok(classesFor("/p/node_modules", { directory: true }).includes("mi-icon"));
  });

  it("writes the Lumine logo rule for the user configuration directory", () => {
    assert.ok(classesFor("/p/.lumine", { directory: true }).includes("mi-g-lumine-icon"));

    const glyph = ruleTexts().find((rule) => rule.includes("mi-g-lumine-icon"));
    assert.ok(glyph.includes("data:image/svg+xml;base64,"));
    assert.ok(glyph.includes("mask:"));
    assert.ok(!glyph.includes("Devicons"));
  });

  it("declines directories on the seti set", async () => {
    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service
        .iconFor({ path: "/p/main.js", hints: {} })
        ?.classes.some((name) => name.startsWith("mi-s-")),
    );
    assert.equal(iconFor("/p/node_modules", { directory: true }), null);
  });

  // Nothing here has a glyph saying "this folder is a repository", so these
  // three are left to the editor rather than flattened into a plain folder.
  it("declines the directories that carry their own meaning", () => {
    assert.equal(iconFor("/p/thing", { directory: true, repositoryRoot: true }), null);
    assert.equal(iconFor("/p/thing", { directory: true, submodule: true }), null);
    assert.equal(iconFor("/p/thing", { directory: true, symlink: true }), null);
  });

  it("drops the colour class when colouring is turned off", () => {
    assert.ok(classesFor("/p/main.js").includes("mi-c-medium-yellow"));

    lumine.config.set("more-icons.coloured", false);
    const classes = classesFor("/p/main.js");
    assert.ok(classes.includes("mi-g-js-icon"));
    assert.equal(
      classes.some((name) => name.startsWith("mi-c-")),
      false,
    );
  });

  it("rebuilds the stylesheet when the set changes", async () => {
    assert.ok(classesFor("/p/main.js").includes("mi-g-js-icon"));

    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service
        .iconFor({ path: "/p/main.js", hints: {} })
        ?.classes.some((name) => name.startsWith("mi-s-")),
    );

    assert.equal(
      ruleTexts().some((rule) => rule.includes("mi-g-js-icon")),
      false,
    );
    // Seti ships one font, so the previous four @font-face rules are gone too.
    assert.equal(ruleTexts().filter((rule) => rule.startsWith("@font-face")).length, 1);
    assert.ok(classesFor("/p/main.js").includes("mi-s-_javascript"));
  });

  it("notifies consumers when its answers change", async (t) => {
    const callback = t.mock.fn();
    const subscription = service.onDidChange(callback);

    lumine.config.set("more-icons.coloured", false);
    assert.equal(callback.mock.callCount(), 1);

    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service
        .iconFor({ path: "/p/main.js", hints: {} })
        ?.classes.some((name) => name.startsWith("mi-s-")),
    );
    assert.equal(callback.mock.callCount(), 2);

    subscription.dispose();
    lumine.config.set("more-icons.coloured", true);
    assert.equal(callback.mock.callCount(), 2);
  });

  it("warns and keeps working when a custom theme folder is unusable", async (t) => {
    t.mock.method(lumine.notifications, "addError", () => {});

    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service
        .iconFor({ path: "/p/main.js", hints: {} })
        ?.classes.some((name) => name.startsWith("mi-s-")),
    );
    lumine.config.set("more-icons.customThemePath", path.join(__dirname, "../../spec/fixtures"));

    await conditionPromise(() => lumine.notifications.addError.mock.callCount() > 0);
    await conditionPromise(() =>
      service.iconFor({ path: "/p/main.js", hints: {} })?.classes.includes("mi-g-js-icon"),
    );
    assert.ok(lumine.notifications.addError.mock.callCount() > 0);
    // Falls back to the set that needs no external files.
    assert.ok(classesFor("/p/main.js").includes("mi-g-js-icon"));
  });

  it("removes its stylesheet on deactivation", async () => {
    await lumine.packages.deactivatePackage("more-icons");
    assert.equal(styleElement(), null);
  });
});
