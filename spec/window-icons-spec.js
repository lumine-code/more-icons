const path = require("node:path");

describe("file icons across editor windows", () => {
  beforeEach(async () => {
    jasmine.useRealClock();
    jasmine.attachToDOM(lumine.workspace.getElement());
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
      expect(style.content).withContext(icon.className).toContain(glyph);
      expect(style.display).not.toBe("none");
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
      expect(style.fontFamily).toContain("file-icons");
      expect(style.content).toContain("\ueabe");
      const faces = await doc.fonts.load('16px "file-icons"', "\ueabe");
      expect(faces.length).toBe(1);
      expect(faces[0].status).toBe("loaded");

      await lumine.packages.deactivatePackage("more-icons");
      expect(icon.classList.contains("icon-file-text")).toBeTrue();
      expect(doc.querySelector('style[data-dynamic-style="more-icons"]')).toBeNull();
    } finally {
      binding.dispose();
    }
  });
});
