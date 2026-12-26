const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

describe("icon mapping source contracts", () => {
  let service;
  let container;

  beforeEach(async () => {
    await lumine.packages.deactivatePackage("more-icons");
    if (lumine.packages.getLoadedPackage("more-icons")) {
      await lumine.packages.unloadPackage("more-icons");
    }
    lumine.config.set("more-icons.set", "file-icons");
    lumine.config.set("more-icons.customThemePath", "");
    lumine.config.set("more-icons.coloured", true);
    const pack = await lumine.packages.activatePackage("more-icons");
    service = pack.mainModule.provideIcons();
    await conditionPromise(() => service.iconFor({ path: "/p/main.js", hints: {} }) !== null);
    container = document.createElement("div");
    container.style.color = "rgb(17, 23, 29)";
    document.body.appendChild(container);
  });

  afterEach(async () => {
    container.remove();
    await lumine.packages.deactivatePackage("more-icons");
    lumine.config.unset("more-icons.set");
    lumine.config.unset("more-icons.customThemePath");
    lumine.config.unset("more-icons.coloured");
  });

  it("keeps Mirah glyphs independent of earlier filenames and cache resets", () => {
    const fileIcons = require("../../lib/set-file-icons");
    for (const extension of ["mirah", "druby"]) {
      for (const name of ["one", "two", "three", "four"]) {
        const target = { path: path.join("owned-icons", `${name}.${extension}`), hints: {} };
        assert.ok(service.iconFor(target)?.classes.includes("mi-g-mirah-icon"));
        fileIcons.clearCache();
        assert.ok(service.iconFor(target)?.classes.includes("mi-g-mirah-icon"));
      }
    }
    assert.ok(service.iconFor({ path: "ordinary.js", hints: {} }).classes.includes("mi-g-js-icon"));
  });

  it("uses text colour for Seti glyphs when colouring is disabled and restores it", async () => {
    lumine.config.set("more-icons.set", "seti");
    await conditionPromise(() =>
      service
        .iconFor({ path: "/p/main.js", hints: {} })
        ?.classes.some((name) => name.startsWith("mi-s-")),
    );
    const target = { path: "owned-icons/example.apex", hints: {} };
    const element = document.createElement("span");
    const update = () => {
      element.className = ["icon", ...service.iconFor(target).classes].join(" ");
    };
    update();
    container.appendChild(element);
    const coloured = getComputedStyle(element, "::before").color;
    const text = getComputedStyle(container).color;
    assert.notEqual(coloured, text);

    lumine.config.set("more-icons.coloured", false);
    update();
    assert.equal(getComputedStyle(element, "::before").color, text);

    lumine.config.set("more-icons.coloured", true);
    update();
    assert.equal(getComputedStyle(element, "::before").color, coloured);
  });
});
