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
const LookupCache = require("./lookup-cache");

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

// The keys come from the table, never from arbitrary user-supplied names.
const nameBuckets = new Map();
const generalNames = [];
for (const icon of files.byName) {
  const suffix = nameSuffixes[icon.index];
  if (!suffix) {
    generalNames.push(icon);
    continue;
  }
  const last = suffix.at(-1);
  if (!nameBuckets.has(last)) nameBuckets.set(last, []);
  nameBuckets.get(last).push(icon);
}

// A miss on a combined expression rules out a batch of general patterns.
// Different flags and references to capture groups must be tested alone.
// Share the batches across all suffixes, including extensionless filenames.
const BATCH_SIZE = 32;
const nameGroups = [];
for (let start = 0; start < generalNames.length; start += BATCH_SIZE) {
  const rows = generalNames.slice(start, start + BATCH_SIZE);
  const separate = [];
  const sources = [];
  for (const icon of rows) {
    const { flags, source } = icon.match;
    if (flags === "i" && !/\\[1-9k]|\(\?</.test(source)) sources.push(source);
    else separate.push(icon);
  }
  const probe = sources.length ? new RegExp(sources.join("|"), "i") : null;
  nameGroups.push({ rows, separate, probe });
}

function scanFileName(name) {
  const lower = name.toLowerCase();
  const bucket = nameBuckets.get(lower.at(-1));
  const bySuffix = bucket && scan(bucket, name, lower);
  // Only an earlier general rule can beat the first exact suffix match.
  // The original expressions always make the final decision in table order.
  const limit = bySuffix?.index ?? Infinity;
  for (const { rows, separate, probe } of nameGroups) {
    if (rows[0].index >= limit) break;
    const result = scan(probe?.test(name) ? rows : separate, name);
    if (result && result.index < limit) return result;
  }
  return bySuffix ?? null;
}

// Upstream's PathStrategy#filter: ignore backup and template suffixes so
// `main.js.tpl` and `config.json~orig` keep their real icons.
function filter(value) {
  return value
    .replace(/~(?:orig|previous)$/, "")
    .replace(/^([^.]*\.[^.]+)\.(?:inc?|dist|tm?pl|te?mp|ti?dy)$/i, "$1");
}

const caches = {
  name: new LookupCache(),
  path: new LookupCache(),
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
  const cached = caches.name.get(key);
  if (cached !== undefined) return cached;
  const icon = directory ? scan(directories.byName, name) : scanFileName(name);
  caches.name.set(key, icon);
  return icon;
}

function matchPath(filePath, directory = false) {
  const table = directory ? directories : files;
  const key = directory ? `d:${filePath}` : `f:${filePath}`;
  const cached = caches.path.get(key);
  if (cached !== undefined) return cached;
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
