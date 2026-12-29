"use strict";

// Decoder and matcher for the vendored file-icons match table.
//
// `sets/file-icons/icondb.js` is upstream's auto-generated database. Each row
// is [cssClass, [darkColour, lightColour], matchRegExp, priority, matchPath,
// interpreter, scope, lang, signature], and the accompanying index arrays hold
// offsets into that row list.
//
// Only `byName` and `byPath` are used today. The other four indexes back the
// hashbang / modeline / linguist / grammar-override strategies, which are not
// ported — they are decoded anyway so adding them later needs no re-vendoring.

const RAW = require("../sets/file-icons/icondb.js");

function decode(table) {
  const [rows, indexes] = table;

  const icons = rows.map((row, index) => ({
    index,
    icon: row[0],
    colour: row[1],
    match: row[2],
    priority: row[3] == null ? 1 : row[3],
    matchPath: row[4] || false,
    interpreter: row[5] || null,
    scope: row[6] || null,
    lang: row[7] || null,
    signature: row[8] || null,
  }));

  const [byInterpreter, byLanguage, byPath, byScope, bySignature] = indexes.map((index) =>
    index.map((offset) => icons[offset]),
  );

  return { byName: icons, byInterpreter, byLanguage, byPath, byScope, bySignature };
}

const directories = decode(RAW[0]);
const files = decode(RAW[1]);

// Most filename rules end in a fixed ASCII word followed by the end anchor.
// Skip obvious misses before V8 compiles those expressions for the first tab.
// Only take a whole, unescaped word. Alternations, escapes such as \d and
// nonstandard matching modes stay on the original path.
const nameSuffixes = files.byName.map(({ match }) => {
  if ((match.flags && match.flags !== "i") || match.source.includes("|")) return null;
  return /(?:^|[^\\\w])(\w+)\$$/.exec(match.source)?.[1].toLowerCase();
});

// Keep table order, including all rules without a required suffix. Build
// each candidate list once on demand. Only letters and digits present in
// the bundled table become keys, never arbitrary user-supplied names.
const nameBuckets = new Map();
const generalNames = [];
for (const icon of files.byName) {
  const suffix = nameSuffixes[icon.index];
  if (suffix) nameBuckets.set(suffix.at(-1), null);
  else generalNames.push(icon);
}

function nameCandidates(lower) {
  const last = lower.at(-1);
  let candidates = nameBuckets.get(last);
  if (candidates === undefined) return generalNames;
  if (candidates === null) {
    candidates = files.byName.filter(({ index }) => {
      const suffix = nameSuffixes[index];
      return !suffix || suffix.endsWith(last);
    });
    nameBuckets.set(last, candidates);
  }
  return candidates;
}

// Upstream's PathStrategy#filter: ignore backup and template suffixes so
// `main.js.tpl` and `config.json~orig` keep their real icons.
function filter(value) {
  return value
    .replace(/~(?:orig|previous)$/, "")
    .replace(/^([^.]*\.[^.]+)\.(?:inc?|dist|tm?pl|te?mp|ti?dy)$/i, "$1");
}

const caches = {
  name: new Map(),
  path: new Map(),
};

function scan(icons, subject, lower) {
  for (let i = 0, l = icons.length; i < l; ++i) {
    // A matching suffix is only a candidate. The original expression still
    // decides case, context and precedence in table order.
    const icon = icons[i];
    const suffix = lower && nameSuffixes[icon.index];
    if (suffix && !lower.endsWith(suffix)) continue;
    icon.match.lastIndex = 0;
    if (icon.match.test(subject)) return icon;
  }
  return null;
}

function matchName(name, directory = false) {
  const key = directory ? `d:${name}` : `f:${name}`;
  if (caches.name.has(key)) return caches.name.get(key);
  const lower = directory ? null : name.toLowerCase();
  const icon = directory
    ? scan(directories.byName, name)
    : scan(nameCandidates(lower), name, lower);
  caches.name.set(key, icon);
  return icon;
}

function matchPath(filePath, directory = false) {
  const table = directory ? directories : files;
  const key = directory ? `d:${filePath}` : `f:${filePath}`;
  if (caches.path.has(key)) return caches.path.get(key);
  const icon = scan(table.byPath, filePath);
  caches.path.set(key, icon);
  return icon;
}

// Path rules are the more specific of the two, so they win — this mirrors
// upstream PathStrategy#matchIcon.
function match(filePath, name, directory = false) {
  const filteredName = filter(name) || name;
  const filteredPath = filteredName === name ? filePath : filter(filePath);

  let icon = matchPath(filteredPath, directory) || matchName(filteredName, directory);

  // A filtered name that only matched a low-priority generic rule is worse
  // than matching the unfiltered name outright.
  if (filteredName !== name && (icon === null || icon.priority < 1)) {
    icon = matchName(name, directory) || icon;
  }

  return icon;
}

function clearCache() {
  caches.name.clear();
  caches.path.clear();
}

module.exports = { match, matchName, matchPath, clearCache, directories, files };
