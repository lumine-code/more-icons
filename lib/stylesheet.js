"use strict";

// Core mirrors the rules in every window. Generate each glyph only once,
// even when the registry reuses a cached descriptor in a new document.
const SELECTOR = (className) => `.icon.${className}::before`;

class Stylesheet {
  constructor() {
    this.sheet = null;
    this.written = new Set();
  }

  attach() {
    this.sheet ??= lumine.styles.addDynamicStyleSheet("more-icons");
  }

  detach() {
    this.sheet?.dispose();
    this.sheet = null;
    this.written.clear();
  }

  // Called on every set or theme-mode change: the generated rules embed both.
  reset(set, mode) {
    const { sheet } = this;
    if (!sheet) return;

    sheet.clear();
    this.written.clear();

    for (const face of set.fontFaces()) {
      this.insert(
        `@font-face { font-family: "${face.family}"; font-weight: normal; font-style: normal; ` +
          `src: url("data:font/${face.format};charset=utf-8;base64,${face.data}") format("${face.format}"); }`,
      );
    }

    // Each document's core stylesheet owns the icon box.
    this.insert(
      ".icon.mi-icon::before { font-weight: normal; font-style: normal; " +
        "-webkit-font-smoothing: antialiased; }",
    );

    // Seti keeps its colour in the glyph rule; the extra class also lets those
    // glyphs follow text colour without replacing fonts or generated rules.
    this.insert(".icon.mi-icon.mi-uncoloured::before { color: inherit; }");

    const declarations = set.rootDeclarations(mode);
    if (declarations) this.insert(`:root { ${declarations} }`);
  }

  insert(rule) {
    try {
      this.sheet.insertRule(rule);
      return true;
    } catch {
      // A malformed glyph in a third-party manifest should cost that one icon,
      // not the whole stylesheet.
      return false;
    }
  }

  // Ensure every class in `classes` has a rule, generating it on first use.
  ensure(set, classes) {
    if (!this.sheet) return;
    for (const className of classes) {
      if (this.written.has(className)) continue;
      this.written.add(className);
      const declarations = set.ruleFor(className);
      if (declarations) this.insert(`${SELECTOR(className)} { ${declarations} }`);
    }
  }
}

module.exports = Stylesheet;
