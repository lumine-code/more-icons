const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const glyphs = require("../../sets/file-icons/glyphs.json");
const fonts = require("../../sets/file-icons/fonts.json");
const palette = require("../../sets/file-icons/palette.json");
const iconTable = require("../../lib/icon-table");
const fileIcons = require("../../lib/set-file-icons");
const seti = require("../../lib/set-seti");

describe("file-icons", () => {
  describe("the vendored data", () => {
    it("carries every glyph rule the upstream stylesheet defined", () => {
      // 929 = .fi 804 + .devicons 51 + .fa 33 + .mf 21 + .octicons 20. If a
      // refresh changes this, re-run `npm run build:glyphs` and check the diff.
      assert.equal(Object.keys(glyphs).length, 929);
    });

    it("gives every glyph a font and a codepoint", () => {
      const broken = Object.entries(glyphs).filter(
        ([, glyph]) => !glyph.font || !/^[0-9a-f]+$/.test(glyph.char),
      );
      assert.deepEqual(broken, []);
    });

    it("has a light and a dark value for all thirty colours", () => {
      assert.equal(Object.keys(palette.dark).length, 30);
      assert.equal(Object.keys(palette.light).length, 30);
      const notHex = Object.values(palette.dark)
        .concat(Object.values(palette.light))
        .filter((value) => !/^#[0-9a-f]{6}$/.test(value));
      assert.deepEqual(notHex, []);
    });

    it("decodes the match table into its six indexes", () => {
      assert.deepEqual(
        [
          iconTable.directories.byName.length,
          iconTable.directories.byInterpreter.length,
          iconTable.directories.byLanguage.length,
          iconTable.directories.byPath.length,
          iconTable.directories.byScope.length,
          iconTable.directories.bySignature.length,
        ],
        [54, 0, 0, 1, 0, 0],
      );
      assert.deepEqual(
        [
          iconTable.files.byName.length,
          iconTable.files.byInterpreter.length,
          iconTable.files.byLanguage.length,
          iconTable.files.byPath.length,
          iconTable.files.byScope.length,
          iconTable.files.bySignature.length,
        ],
        [2087, 232, 553, 45, 600, 147],
      );
      for (const icon of iconTable.files.byName) {
        assert.equal(icon.match instanceof RegExp, true);
      }
    });

    it("resolves every icon class to a glyph or a core octicon class", () => {
      const unresolved = iconTable.files.byName
        .concat(iconTable.directories.byName)
        .map((icon) => icon.icon)
        .filter((name) => !Object.hasOwn(glyphs, name) && !name.startsWith("icon-"));
      assert.deepEqual(unresolved, []);
    });

    it("carries a font default for every family a glyph names", () => {
      const families = new Set(Object.values(glyphs).map((glyph) => glyph.font));
      for (const family of families) {
        const font = fonts[family];
        assert.notEqual(font, undefined);
        assert.ok(font.size >= 13);
        assert.ok(font.size <= 16);
        assert.ok(font.top >= 0);
        assert.ok(font.top <= 3);
        assert.equal(typeof font.nudge, "number");
      }
    });
  });

  describe("the file-icons set", () => {
    it("keeps recent lookups across a cache rotation and releases retired names", (t) => {
      const rust = iconTable.matchName("old.rs");
      const test = t.mock.method(rust.match, "test");
      iconTable.clearCache();
      t.after(() => iconTable.clearCache());
      assert.equal(iconTable.matchName("old.rs"), rust);
      for (let i = 0; i < 2046; i++) iconTable.matchName(i + ".swp");
      assert.equal(iconTable.matchName("recent.rs"), rust);
      iconTable.matchName("next.swp");
      assert.equal(iconTable.matchName("recent.rs"), rust);
      assert.equal(test.mock.callCount(), 2);
      for (let i = 2046; i < 4096; i++) iconTable.matchName(i + ".swp");
      assert.equal(iconTable.matchName("old.rs"), rust);
      assert.equal(test.mock.callCount(), 3);
    });

    it("drops file and path answers when the set is unloaded", (t) => {
      const file = "/repo/test/01-module.js";
      const rule = iconTable.matchPath(file);
      const name = iconTable.matchName("old.rs");
      const pathTest = t.mock.method(rule.match, "test");
      const nameTest = t.mock.method(name.match, "test");
      fileIcons.unload();
      assert.equal(iconTable.matchPath(file), rule);
      assert.equal(pathTest.mock.callCount(), 1);
      assert.equal(iconTable.matchName("old.rs"), name);
      assert.equal(nameTest.mock.callCount(), 1);
    });

    it("skips unrelated suffixes on the first lookup of a filename", (t) => {
      const rust = iconTable.matchName("main.rs");
      const test = t.mock.method(rust.match, "test");
      iconTable.clearCache();
      assert.equal(iconTable.matchName("unknown.no-such-extension"), null);
      assert.equal(test.mock.callCount(), 0);
      assert.equal(iconTable.matchName("example.RS"), rust);
      assert.equal(test.mock.callCount(), 1);
    });

    it("returns the first matching rule from the full table, including duplicate extensions", () => {
      const names = new Set([
        "index.JS",
        "test.mjs",
        "angular.min.js",
        "sample.geojson",
        "README.md",
        ".gitignore",
        ".ALIAS",
        "file.alias",
        "Gemfile",
        "package.json",
        "tramp",
        "δοκιμή.rs",
        "main.rs\n",
        "photo.K",
        "a.3",
        "no-extension",
        "",
      ]);
      for (const { match } of iconTable.files.byName) {
        const extension = /^\\\.([\w-]+)\$$/.exec(match.source)?.[1];
        if (extension) names.add("sample." + extension);
      }
      iconTable.clearCache();
      for (const name of names) {
        const first = iconTable.files.byName.find(({ match }) => {
          match.lastIndex = 0;
          return match.test(name);
        });
        assert.equal(iconTable.matchName(name), first ?? null, name);
      }
      iconTable.clearCache();
    });

    it("keeps path rules ahead of cached filename matches", () => {
      for (const [file, name] of [
        ["/app/test/01-module.js", "01-module.js"],
        ["C:\\app\\test\\01-module.js", "01-module.js"],
        ["/project/roles/name/tasks/config.yml", "config.yml"],
        ["/repo/.config/GIMP/filters/GimpFoo.settings", "GimpFoo.settings"],
      ]) {
        const ordinary = iconTable.matchName(name);
        const specific = iconTable.matchPath(file);
        assert.ok(ordinary && specific && ordinary !== specific, file);
        assert.equal(iconTable.match(file, name), specific, file);
        assert.equal(iconTable.match("/src/" + name, name), ordinary, file);
      }
      assert.notEqual(iconTable.matchName(".lumine", true), iconTable.matchName(".lumine"));
    });

    it("matches by extension", () => {
      assert.ok(fileIcons.resolve("/p/main.js").includes("mi-g-js-icon"));
      assert.ok(fileIcons.resolve("/p/script.py").includes("mi-g-python-icon"));
      assert.ok(fileIcons.resolve("/p/main.rs").includes("mi-g-rust-icon"));
    });

    it("matches by exact filename ahead of extension", () => {
      assert.ok(fileIcons.resolve("/p/Gemfile").includes("mi-g-bundler-icon"));
      assert.ok(fileIcons.resolve("/p/.gitignore").includes("mi-g-git-icon"));
    });

    it("recognises the refreshed upstream filenames", () => {
      const cases = [
        ["/p/go.work", "mi-g-config-go-icon"],
        ["/p/.ninja_deps", "mi-g-shuriken-icon"],
        ["/p/.ninja_log", "mi-g-shuriken-icon"],
        ["/p/CACHEDIR.TAG", "mi-g-tag-icon"],
        ["/p/lib.pc", "mi-g-package-icon"],
        ["/p/key.pgp", "mi-g-key-icon"],
        ["/p/links.uri", "mi-g-toc-icon"],
        ["/p/case.ztst", "mi-g-test-generic-icon"],
        ["/p/theme.colorscheme", "mi-g-config-icon"],
        ["/p/spec.doap", "mi-g-code-icon"],
        ["/p/_clang-format", "mi-g-llvm-icon"],
        ["/p/foo.Rapp.history", "mi-g-r-icon"],
        ["/p/expr-dist", "mi-g-r-icon"],
        ["/p/FEATURES", "mi-g-book-icon"],
        ["/p/MACHINES", "mi-g-book-icon"],
        ["/p/refs.refer", "mi-g-book-icon"],
      ];

      for (const [filePath, icon] of cases) {
        assert.ok(fileIcons.resolve(filePath).includes(icon));
      }
    });

    it("recognises the refreshed upstream path rules", () => {
      assert.ok(
        fileIcons.resolve("/usr/share/games/fortunes/cookie").includes("mi-g-database-icon"),
      );
      assert.ok(
        fileIcons
          .resolve("/home/u/.config/GIMP/filters/GimpFoo.settings")
          .includes("mi-g-gimp-icon"),
      );
      assert.ok(
        fileIcons.resolve("/usr/share/groff/current/tmac/papers/Index").includes("mi-g-book-icon"),
      );
    });

    it("recognises Emacs data and build files without replacing nearby file types", () => {
      const cases = [
        ["data.eld", "dark-cyan"],
        ["tramp", "medium-green"],
        ["dynvars", "medium-cyan"],
        [".dynvars", "medium-cyan"],
        ["project.dynvars", "medium-cyan"],
        ["Keg", "dark-orange"],
        ["Eldev", "medium-orange"],
      ];
      for (const [name, colour] of cases) {
        assert.ok(fileIcons.resolve(path.join("owned-icons", name)).includes("mi-g-emacs-icon"));
        assert.ok(fileIcons.resolve(path.join("owned-icons", name)).includes(`mi-c-${colour}`));
      }
      assert.ok(fileIcons.resolve("owned-icons/dynvars.json").includes("mi-g-json-icon"));
      assert.ok(fileIcons.resolve("owned-icons/Keg.js").includes("mi-g-js-icon"));
      assert.equal(fileIcons.resolve("owned-icons/trampoline"), null);
    });

    it("retains the Info-directory signature in the decoded source index", () => {
      const entry = iconTable.files.bySignature.find((icon) =>
        icon.signature.test("This is the file /usr/share/info/dir, an index of available manuals."),
      );
      assert.equal(entry?.icon, "icon-file-text");
      assert.equal(entry.scope.test("text.info"), true);
    });

    it("recognises the Lefthook support directory", () => {
      assert.ok(
        fileIcons.resolve("/p/.lefthook-local", { directory: true }).includes("mi-g-lefthook-icon"),
      );
    });

    it("keeps the imported table adapted to Lumine", () => {
      const cases = [
        ["/p/.lumineproject.json", "mi-g-lumine-icon"],
        ["/p/.lpmrc", "mi-g-lumine-icon"],
        ["/p/.lumineignore", "mi-g-lumine-icon"],
        ["/p/.lumine-socket-main.1", "mi-g-tag-icon"],
        ["/p/LUMINE_COMMIT_EDITMSG", "mi-g-git-commit-icon"],
      ];

      for (const [filePath, icon] of cases) {
        assert.ok(fileIcons.resolve(filePath).includes(icon));
      }
      assert.ok(fileIcons.resolve("/p/.lumine", { directory: true }).includes("mi-g-lumine-icon"));
      assert.ok(!fileIcons.resolve("/p/.atomproject.json").includes("mi-g-lumine-icon"));
    });

    it("renders the Lumine mark for the user configuration directory", () => {
      assert.ok(fileIcons.resolve("/p/.lumine", { directory: true }).includes("mi-g-lumine-icon"));

      const rule = fileIcons.ruleFor("mi-g-lumine-icon");
      assert.ok(rule.includes("data:image/svg+xml;base64,"));
      assert.ok(rule.includes("mask:"));
      assert.ok(!rule.includes("font-family: Devicons"));
      assert.ok(!rule.includes('content: "\\e664"'));
    });

    it("ignores template and backup suffixes", () => {
      assert.ok(fileIcons.resolve("/p/main.js.tpl").includes("mi-g-js-icon"));
      assert.ok(fileIcons.resolve("/p/config.json~orig").includes("mi-g-json-icon"));
    });

    it("passes core octicon classes through untouched", () => {
      const classes = fileIcons.resolve("/p/notes.txt");
      assert.ok(classes.includes("icon-file-text"));
      assert.ok(!classes.includes("mi-icon"));
    });

    it("picks the colour that matches the interface theme", () => {
      // 203 file rules name a different tone per mode; bower is one of them.
      assert.ok(
        fileIcons.resolve("/p/bower.json", { mode: "dark" }).includes("mi-c-medium-yellow"),
      );
      assert.ok(
        fileIcons.resolve("/p/bower.json", { mode: "light" }).includes("mi-c-medium-orange"),
      );
    });

    it("builds a declaration for every class it hands out", () => {
      for (const className of fileIcons.resolve("/p/main.js")) {
        if (className === "mi-icon") continue;
        assert.ok(fileIcons.ruleFor(className));
      }
      assert.ok(fileIcons.ruleFor("mi-g-js-icon").includes('content: "\\f129"'));
      assert.equal(fileIcons.ruleFor("mi-c-medium-yellow"), "color: var(--mi-medium-yellow);");
    });

    it("returns null for a class it does not own", () => {
      assert.equal(fileIcons.ruleFor("icon-file-text"), null);
      assert.equal(fileIcons.ruleFor("mi-g-not-a-real-icon"), null);
    });

    // Contract-mode emission: every glyph resolves to its upstream absolute
    // size (per-font default from fonts.json unless the glyph recorded a
    // deviation), emitted as a ratio of the contract box. No upstream `top`
    // survives — the contract's content-area centring replaces the whole
    // family of them — leaving one measured nudge per font.
    describe("under the icon contract", () => {
      it("emits the font's default size as a box ratio", () => {
        // js-icon is Mfizz (14px default) with no size of its own.
        const rule = fileIcons.ruleFor("mi-g-js-icon");
        assert.ok(rule.includes("font-size: calc(var(--ui-icon-size, 16px) * 14 / 16);"));
        assert.ok(!rule.includes("top:"));
      });

      it("keeps a glyph's own size deviation", () => {
        // bootstrap-icon deviates from Devicons' 16px default down to 15px.
        const rule = fileIcons.ruleFor("mi-g-bootstrap-icon");
        assert.ok(rule.includes("* 15 / 16"));
      });

      it("moves a glyph by its font's nudge alone, whatever top it recorded", () => {
        // Upstream's tops positioned a glyph inside a baseline-aligned box.
        // The contract centres the glyph's content area instead, so those
        // values do not transfer: carrying them over left the common ones
        // looking right and outliers — tex-icon records top 4 — sitting low.
        // Every glyph of a font now shifts by that font's measured nudge.
        for (const name of ["mi-g-js-icon", "mi-g-agda-icon", "mi-g-bootstrap-icon"]) {
          assert.ok(fileIcons.ruleFor(name).includes("translate: 0px 1px;"));
        }
        // tex-icon records the largest deviation in the set; it moves like the
        // rest of its font rather than 3px further down.
        assert.ok(fileIcons.ruleFor("mi-g-tex-icon").includes("translate: 0px 1px;"));
        // The octicon-font glyphs need no nudge, so they emit none at all.
        assert.ok(!fileIcons.ruleFor("mi-g-database-icon").includes("translate:"));
      });

      it("emits no translate for a glyph its font already centres", () => {
        // database-icon: octicons defaults, octicons nudge 0.
        assert.ok(fileIcons.ruleFor("mi-g-database-icon").includes("* 16 / 16"));
        assert.ok(!fileIcons.ruleFor("mi-g-database-icon").includes("translate:"));
      });

      it("keeps horizontal offsets", () => {
        // swift-icon carries left: -1; horizontal offsets stay, since they
        // correct the ink inside an advance the contract centres unchanged.
        assert.ok(fileIcons.ruleFor("mi-g-swift-icon").includes("translate: -1px 1px;"));
      });

      it("leaves colour classes alone", () => {
        assert.equal(fileIcons.ruleFor("mi-c-medium-yellow"), "color: var(--mi-medium-yellow);");
      });
    });
  });

  describe("the seti set", () => {
    beforeEach(async () => {
      seti.load();
      // Seti routes mainstream languages through `languageIds`, which is
      // resolved from the grammar the editor picks. The spec runner starts
      // with no language packages active, so activate the two used below.
      await lumine.packages.activatePackage("language-javascript");
      await lumine.packages.activatePackage("language-python");
    });

    afterEach(() => seti.unload());

    it("matches the longest extension first", () => {
      // `apex` is one of the few extensions Seti maps directly rather than
      // routing through a language id.
      assert.ok(seti.resolve("/p/thing.apex").includes("mi-s-_salesforce"));
    });

    it("routes mainstream languages through languageIds", () => {
      // Seti has no `js` or `py` entry under fileExtensions at all — these only
      // resolve because the grammar lookup supplies a language id.
      assert.ok(seti.resolve("/p/main.js").includes("mi-s-_javascript"));
      assert.ok(seti.resolve("/p/script.py").includes("mi-s-_python"));
    });

    it("falls back to the default icon", () => {
      assert.ok(seti.resolve("/p/unknown.zzzz").includes("mi-s-_default"));
    });

    it("uses the light definitions on a light interface theme", () => {
      assert.ok(seti.resolve("/p/main.js", { mode: "light" }).includes("mi-s-_javascript_light"));
    });

    it("reuses the light mappings while scanning different files and switching modes", () => {
      const theme = seti.load();
      let copies = 0;
      theme.light.fileExtensions = new Proxy(theme.light.fileExtensions, {
        ownKeys(target) {
          copies++;
          return Reflect.ownKeys(target);
        },
      });
      for (let index = 0; index < 64; index++) {
        const file = "/p/example" + index + ".apex";
        assert.ok(seti.resolve(file, { mode: "light" }).includes("mi-s-_salesforce_light"));
        assert.ok(seti.resolve(file, { mode: "dark" }).includes("mi-s-_salesforce"));
      }
      assert.ok(copies <= 1);
    });

    it("treats prototype names as ordinary file names and extensions", () => {
      for (const file of ["constructor", "__proto__", "sample.constructor", "sample.__proto__"]) {
        assert.ok(seti.resolve("/p/" + file)?.includes("mi-s-_default"));
        assert.ok(seti.resolve("/p/" + file, { mode: "light" })?.includes("mi-s-_default_light"));
      }
    });

    it("leaves directories alone", () => {
      assert.equal(seti.resolve("/p/src", { directory: true }), null);
    });

    it("bounds resolved paths and releases both batches on grammar invalidation", () => {
      const current = seti.load();
      for (let i = 0; i < 6000; i++) seti.resolve("/project/" + i + ".apex");
      assert.ok(current.cache.size > 0 && current.cache.size <= 4096);
      assert.ok(seti.resolve("/project/0.apex").includes("mi-s-_salesforce"));
      seti.clearCache();
      assert.equal(current.cache.size, 0);
    });

    it("builds a font declaration from the manifest", () => {
      const rule = seti.ruleFor("mi-s-_javascript");
      assert.ok(rule.includes("font-family: seti;"));
      assert.ok(rule.includes("font-size: 150%;"));
      assert.match(rule, /content: "\\E[0-9A-F]+";/);
      assert.match(rule, /color: #[0-9a-f]{6};/);
    });

    it("keeps the manifest's designed size under the icon contract", () => {
      // Seti's 150% is row-relative by design (the VS Code manifest declares
      // it); the contract centres the oversized ink instead of scaling it.
      const rule = seti.ruleFor("mi-s-_javascript");
      assert.ok(rule.includes("font-size: 150%;"));
      // The calibrated set-wide nudge down to the octicon reference position.
      assert.ok(rule.includes("translate: 0px 1px;"));
    });

    it("rejects a folder with no manifest", () => {
      assert.throws(() => seti.load(path.join(__dirname, "../../spec/fixtures")));
    });
  });
});
