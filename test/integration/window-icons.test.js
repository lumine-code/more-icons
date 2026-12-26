const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

describe("file icons across editor windows", () => {
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    lumine.config.set("more-icons.set", "file-icons");
    await lumine.packages.activatePackage("tabs");
    await lumine.packages.activatePackage("breadcrumbs");
    await lumine.packages.activatePackage("more-icons");
  });

  afterEach(async () => {
    await lumine.workspace.discardEditorWindows();
    await lumine.packages.deactivatePackage("more-icons");
    await lumine.packages.deactivatePackage("breadcrumbs");
    await lumine.packages.deactivatePackage("tabs");
  });

  function fileIcons(pane) {
    const root = pane.getElement();
    return [
      root.querySelector(".tab > .title"),
      root.querySelector(".breadcrumbs-path:last-child .breadcrumbs-icon"),
    ];
  }

  function expectGlyph(pane, glyph) {
    for (const icon of fileIcons(pane)) {
      const style = icon.ownerDocument.defaultView.getComputedStyle(icon, "::before");
      assert.ok(style.content.includes(glyph), icon.className);
      assert.notEqual(style.display, "none");
    }
  }

  it("keeps the tab and breadcrumb glyphs when moving an image between windows", async () => {
    const workspace = lumine.workspace;
    const main = workspace.getActivePane();
    const image = document.createElement("div");
    image.getPath = () => path.join(__dirname, "photo.JPG");
    image.getTitle = () => "photo.JPG";
    image.canCopy = () => false;
    main.addItem(image);
    main.activateItem(image);
    await conditionPromise(() =>
      fileIcons(main).every((icon) => icon?.classList.contains("mi-g-image-icon")),
    );
    expectGlyph(main, "\uf012");

    // Warm the registry before opening the second window. A cache hit can skip
    // the provider entirely when the same item moves to the new document.
    const extra = await workspace.openEditorWindow({ show: false });
    const detached = extra.getEditorContainer().getActivePane();
    await workspace.movePaneItem(image, { targetPane: detached });
    expectGlyph(detached, "\uf012");

    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      fileIcons(detached).every((icon) => icon?.className.includes("mi-s-_image")),
    );
    expectGlyph(detached, "\ue04c");
    await workspace.movePaneItem(image, { targetPane: main });
    expectGlyph(main, "\ue04c");
  });

  it("replays packaged fonts and restores built-in icons when the provider leaves", async () => {
    const target = { path: "data.json", hints: { directory: false } };
    await conditionPromise(() => lumine.icons.iconFor(target).classes.includes("mi-g-json-icon"));
    const extra = await lumine.workspace.openEditorWindow({ show: false });
    const doc = extra.getDocument();
    const icon = doc.createElement("span");
    doc.body.append(icon);
    const binding = lumine.icons.applyTo(icon, target);
    try {
      const style = doc.defaultView.getComputedStyle(icon, "::before");
      assert.ok(style.fontFamily.includes("file-icons"));
      assert.ok(style.content.includes("\ueabe"));
      const faces = await doc.fonts.load('16px "file-icons"', "\ueabe");
      assert.equal(faces.length, 1);
      assert.equal(faces[0].status, "loaded");

      await lumine.packages.deactivatePackage("more-icons");
      assert.equal(icon.classList.contains("icon-file-text"), true);
      assert.equal(doc.querySelector('style[data-dynamic-style="more-icons"]'), null);
    } finally {
      binding.dispose();
    }
  });
});
