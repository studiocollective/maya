#!/usr/bin/env node
// Option-1 component grammar for Maya's Lit tree — songbird's
// utils/checks/lit-component-grammar.mjs (lit_ui/components/README.md "Rendering model"),
// pointed at lit_ui/ and at the songbird checkout (../songbird or ../../songbird) whose boxes and atoms Maya uses.
// Called by utils/checks/check-hard-rules; prints one violation per line, exits 1 on any.
//
//  1. Every invented tag used in an html`` / svg`` template under lit_ui/components|data is
//     declared exactly once: as a box (a bare tag selector in a components .css, Maya's or
//     songbird's) OR as a registered element (`defineElement('x-y'`), never both.
//  2. Box tags are typed in songbird's lit_ui/components/tags.d.ts or lit_ui/components/tags.d.ts;
//     a registered tag is typed by a `HTMLElementTagNameMap` entry in the file that defines it.
//  3. No <div>: layout boxes are <row>, <column> and <box>; a named part is an invented tag.
//  4. Attributes on native atoms (button, input, label, …) are either standard HTML or declared
//     by an attribute selector in components CSS, and a literal value is one the CSS names.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { songbirdDir } from "../lib/songbird-dir.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// HARD_RULES_ROOT points the check at a fixture tree (utils/checks/tests).
const ROOT = process.env.HARD_RULES_ROOT ? path.resolve(process.env.HARD_RULES_ROOT) : repoRoot;

const UI = path.join(ROOT, "lit_ui");
const songbird = songbirdDir(repoRoot);
if (!songbird) {
  console.log("no songbird at ../songbird or ../../songbird: clone songbird next to this repo (../songbird)");
  process.exit(1);
}
const SONGBIRD_UI = path.join(songbird, "lit_ui");
const TEMPLATE_DIRS = ["components", "data"].map((d) => path.join(UI, d));
const DEFINE_DIRS = [
  ...["components", "data", "utils"].map((d) => path.join(UI, d)),
  ...["components", "utils"].map((d) => path.join(SONGBIRD_UI, d)),
];
const CSS_DIR = path.join(UI, "components");
const SONGBIRD_CSS_DIR = path.join(SONGBIRD_UI, "components");
const TAGS_DTS = [path.join(CSS_DIR, "tags.d.ts"), path.join(SONGBIRD_CSS_DIR, "tags.d.ts")];
const rel = (f) => path.relative(ROOT, f);

// HTML Living Standard elements (+ obsolete ones browsers still parse) and SVG elements.
const HTML = `a abbr address area article aside audio b base bdi bdo blockquote body br button canvas
caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset
figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd
label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p
param picture pre progress q rp rt ruby s samp script search section select slot small source span
strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul
var video wbr acronym applet basefont bgsound big blink center dir font frame frameset isindex keygen
listing marquee menuitem multicol nextid nobr noembed noframes plaintext rb rtc spacer strike tt xmp`;
const SVG = `svg animate animateMotion animateTransform circle clipPath defs desc ellipse feBlend
feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap
feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge
feMergeNode feMorphology feOffset feSpecularLighting feSpotLight feTile feTurbulence filter
foreignObject g image line linearGradient marker mask metadata mpath path pattern polygon polyline
radialGradient rect set stop switch symbol text textPath tspan use view math`;
const KNOWN = new Set(`${HTML} ${SVG}`.split(/\s+/).filter(Boolean));

// Attributes that are always legal on a native atom; per-element extras below.
const GLOBAL_ATTRS = new Set(
  `accesskey autocapitalize autofocus class contenteditable dir draggable
enterkeyhint hidden id inert inputmode is itemid itemprop itemref itemscope itemtype lang nonce part
popover role slot spellcheck style tabindex title translate writingsuggestions`.split(
    /\s+/,
  ),
);
const ELEMENT_ATTRS = {
  a: "href target download ping rel hreflang type referrerpolicy",
  button:
    "disabled form formaction formenctype formmethod formnovalidate formtarget name popovertarget popovertargetaction type value",
  input:
    "accept alt autocomplete checked dirname disabled form formaction formenctype formmethod formnovalidate formtarget height list max maxlength min minlength multiple name pattern placeholder popovertarget popovertargetaction readonly required size src step type value width",
  label: "for form",
  option: "disabled label selected value",
  select: "autocomplete disabled form multiple name required size",
  textarea:
    "autocomplete cols dirname disabled form maxlength minlength name placeholder readonly required rows wrap",
};
const elementAttrs = (el) =>
  new Set((ELEMENT_ATTRS[el] ?? "").split(/\s+/).filter(Boolean));

const walk = (dir, ext, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "dist") continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, ext, out);
    else if (e.name.endsWith(ext)) out.push(f);
  }
  return out;
};

// ── html`` template extraction ─────────────────────────────────────────────────────────────
// Walks the source once; `${…}` expressions are replaced by \0 in the collected text, nested
// html`` templates inside expressions are collected too, comments and strings are skipped.
const EXPR = "\u0000";
function collectTemplates(src) {
  const out = [];
  scanCode(src, 0, src.length, out);
  return out;
}
function scanCode(src, i, end, out) {
  while (i < end) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") i = src.indexOf("\n", i) + 1 || end;
    else if (c === "/" && src[i + 1] === "*")
      i = src.indexOf("*/", i + 2) + 2 || end;
    else if (c === "'" || c === '"') i = skipString(src, i);
    else if (c === "`") {
      const m = /(?:^|[^\w$.])(html|svg)$/.exec(
        src.slice(Math.max(0, i - 5), i),
      );
      const t = readTemplate(src, i + 1, out);
      if (m) out.push({ text: t.text, offset: i });
      i = t.end;
    } else i++;
  }
  return i;
}
function skipString(src, i) {
  const q = src[i++];
  while (i < src.length && src[i] !== q && src[i] !== "\n")
    i += src[i] === "\\" ? 2 : 1;
  return i + 1;
}
function readTemplate(src, i, out) {
  let text = "";
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      text += c + (src[i + 1] ?? "");
      i += 2;
    } else if (c === "`") return { text, end: i + 1 };
    else if (c === "$" && src[i + 1] === "{") {
      i = skipExpr(src, i + 2, out);
      text += EXPR;
    } else {
      text += c;
      i++;
    }
  }
  return { text, end: i };
}
function skipExpr(src, i, out) {
  let depth = 1;
  while (i < src.length && depth > 0) {
    const c = src[i];
    if (c === "{") (depth++, i++);
    else if (c === "}") (depth--, i++);
    else if (c === "/" && src[i + 1] === "/")
      i = src.indexOf("\n", i) + 1 || src.length;
    else if (c === "/" && src[i + 1] === "*")
      i = src.indexOf("*/", i + 2) + 2 || src.length;
    else if (c === "'" || c === '"') i = skipString(src, i);
    else if (c === "`") {
      const m = /(?:^|[^\w$.])(html|svg)$/.exec(
        src.slice(Math.max(0, i - 5), i),
      );
      const t = readTemplate(src, i + 1, out);
      if (m) out.push({ text: t.text, offset: i });
      i = t.end;
    } else i++;
  }
  return i;
}

// ── tags + attributes in a template ────────────────────────────────────────────────────────
// Returns [{ tag, attrs: [{ name, value | undefined (bare) | EXPR (bound), prefix }] }].
function parseTags(text) {
  const tags = [];
  const re = /<([a-zA-Z][\w-]*)|<!--/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0] === "<!--") {
      re.lastIndex = text.indexOf("-->", m.index) + 3 || text.length;
      continue;
    }
    let i = m.index + m[0].length;
    const attrs = [];
    while (i < text.length && text[i] !== ">") {
      if (/\s|\//.test(text[i]) || text[i] === EXPR) {
        i++;
        continue;
      }
      const a = /^([?.@]?)([a-zA-Z_][\w:-]*)/.exec(text.slice(i));
      if (!a) {
        i++;
        continue;
      }
      i += a[0].length;
      let value;
      if (text[i] === "=") {
        i++;
        const q = text[i];
        if (q === '"' || q === "'") {
          const close = text.indexOf(q, i + 1);
          value = text.slice(i + 1, close < 0 ? text.length : close);
          i = close < 0 ? text.length : close + 1;
        } else {
          const v = /^[^\s>]*/.exec(text.slice(i))[0];
          value = v;
          i += v.length;
        }
      }
      attrs.push({ prefix: a[1], name: a[2], value });
    }
    tags.push({ tag: m[1], attrs, at: m.index });
  }
  return tags;
}

// ── CSS declarations ───────────────────────────────────────────────────────────────────────
// Bare-tag rules (`card { }`, `button[variant="ghost"] { }`) at the top of a components .css.
// boxes: invented tag → [files]; atomAttrs: element → attr → Set(values) ('' = boolean/any).
function scanCss(file, boxes, atomAttrs) {
  const src = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const stack = [];
  let buf = "";
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "{") {
      const prelude = buf.trim();
      const declaring = stack.every(
        (p) => p.startsWith("@") && !p.startsWith("@keyframes"),
      );
      if (declaring && prelude && !prelude.startsWith("@")) {
        for (const sel of splitTop(prelude, /,/))
          recordSelector(sel.trim(), file, boxes, atomAttrs);
      }
      stack.push(prelude);
      buf = "";
    } else if (c === "}") {
      stack.pop();
      buf = "";
    } else if (c === ";") buf = "";
    else buf += c;
  }
}
/** Splits on `sep` outside parentheses, so `label:is([size], [weight])` stays one compound. */
function splitTop(s, sep) {
  const out = [];
  let depth = 0,
    start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (depth === 0) {
      const m = sep.exec(s.slice(i));
      if (m && m.index === 0 && m[0].length > 0) {
        out.push(s.slice(start, i));
        i += m[0].length - 1;
        start = i + 1;
      }
    }
  }
  out.push(s.slice(start));
  return out.filter((x) => x.length > 0);
}
const compoundRe =
  /^(?::is\(([^)]*)\)|([a-zA-Z][\w-]*))((?:\[[^\]]*\]|\.[\w-]+|#[\w-]+|::?[\w-]+(?:\([^)]*\))?)*)$/;
function recordSelector(sel, file, boxes, atomAttrs) {
  // attribute declarations may sit in any compound of any components .css (molecule scoping)
  for (const part of splitTop(sel, /\s*[>+~]\s*|\s+/)) {
    const m = compoundRe.exec(part);
    if (!m) continue;
    const els = m[1] ? m[1].split(",").map((s) => s.trim()) : [m[2]];
    for (const el of els) {
      if (!KNOWN.has(el)) continue;
      const attrs = (atomAttrs[el] ??= { __atom: false });
      for (const a of m[3].matchAll(
        /\[([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?\]/g,
      )) {
        const set = (attrs[a[1]] ??= new Set());
        set.add(a[2] ?? a[3] ?? "");
      }
    }
  }
  const m = compoundRe.exec(sel);
  if (!m) return;
  const els = m[1] ? m[1].split(",").map((s) => s.trim()) : [m[2]];
  for (const el of els) {
    if (KNOWN.has(el)) (atomAttrs[el] ??= { __atom: false }).__atom = true;
    else (boxes[el] ??= new Set()).add(rel(file));
  }
}

// ── main ───────────────────────────────────────────────────────────────────────────────────
const violations = [];
const boxes = {};
const atomAttrs = {};
// Sheets @imported by lit_ui/index.css compile inside the entry and MUST NOT `@reference` the theme:
// a nested reference import re-registers every @theme token as reference-only and Tailwind then
// drops it from :root (e.g. `--font-mdio` vanished, un-monospacing every readout). Sheets imported
// from a .ts (HTML components) compile alone and MUST start with `@reference` to see the theme.
const ENTRY_CSS = path.join(UI, "index.css");
const entrySheets = new Set(
  [
    ...fs
      .readFileSync(ENTRY_CSS, "utf8")
      .matchAll(/^@import\s+['"]([^'"]+)['"]/gm),
  ].map((m) => path.resolve(UI, m[1])),
);
// Maya's own sheets follow songbird's rule: imported from lit_ui/index.css (no `@reference`)
// or from their component's .ts (first line `@reference` to songbird's theme root).
for (const f of walk(CSS_DIR, ".css")) {
  const src = fs.readFileSync(f, "utf8");
  const hasRef = /^@reference\s/m.test(src);
  if (entrySheets.has(path.resolve(f))) {
    if (hasRef)
      violations.push(
        `${rel(f)}: is @imported by lit_ui/index.css — remove \`@reference\` (a nested reference import un-emits the @theme tokens)`,
      );
  } else if (!/^@reference "@shared\/components\/theme\/index\.css";/.test(src)) {
    violations.push(
      `${rel(f)}: first line must be \`@reference "@shared/components/theme/index.css";\` (the theme root), or the sheet must be @imported from lit_ui/index.css`,
    );
  }
  scanCss(f, boxes, atomAttrs);
}
// Songbird's sheets declare the boxes and atom attributes Maya's templates use; they are
// songbird's gate's to police, so only their declarations are read here.
for (const f of walk(SONGBIRD_CSS_DIR, ".css")) {
  if (path.relative(SONGBIRD_CSS_DIR, f).startsWith("theme" + path.sep)) continue;
  scanCss(f, boxes, atomAttrs);
}

const registered = {};
const defineRe =
  /(?:customElements\.define|defineElement)\(\s*['"]([\w-]+)['"]/g;
for (const f of DEFINE_DIRS.flatMap((d) => walk(d, ".ts"))) {
  const src = fs.readFileSync(f, "utf8");
  const own = f.startsWith(UI + path.sep);
  for (const m of src.matchAll(defineRe)) {
    const line = src.slice(0, m.index).split("\n").length;
    (registered[m[1]] ??= []).push({ file: f, line });
    if (!own) continue;
    if (KNOWN.has(m[1]) || !m[1].includes("-"))
      violations.push(
        `${rel(f)}:${line}: registered tag <${m[1]}> collides with a real HTML element or has no hyphen — rename (select-menu, range-slider, or t-* as last resort)`,
      );
    if (
      !/HTMLElementTagNameMap/.test(src) ||
      !new RegExp(`['"]${m[1]}['"]\\s*:`).test(src)
    )
      violations.push(
        `${rel(f)}: <${m[1]}> has no \`declare global { interface HTMLElementTagNameMap { '${m[1]}': … } }\` entry in its own file`,
      );
  }
}
// A registered element's own sibling .css styles its root tag (`range-slider { }`); that is the
// component's stylesheet, not a box declaration. The same tag rule in any other sheet is.
for (const tag of Object.keys(boxes)) {
  if (!registered[tag]) continue;
  const siblings = new Set(
    registered[tag].map((r) => rel(r.file.replace(/\.ts$/, ".css"))),
  );
  const foreign = [...boxes[tag]].filter((f) => !siblings.has(f));
  if (foreign.length)
    violations.push(
      `<${tag}> is both a CSS box (${foreign.join(", ")}) and a registered element (${registered[tag].map((r) => rel(r.file)).join(", ")}) — one namespace: a component's tag rule lives only in its sibling .css`,
    );
  delete boxes[tag];
}

const dts = TAGS_DTS.filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, "utf8"))
  .join("\n");
for (const tag of Object.keys(boxes)) {
  if (!new RegExp(`(?:^|[\\s'"])${tag}['"]?\\s*:`, "m").test(dts))
    violations.push(
      `lit_ui/components/tags.d.ts: box <${tag}> (${[...boxes[tag]].join(", ")}) has no HTMLElementTagNameMap entry`,
    );
}

for (const f of TEMPLATE_DIRS.flatMap((d) => walk(d, ".ts"))) {
  const src = fs.readFileSync(f, "utf8");
  for (const t of collectTemplates(src)) {
    const lineOf = (at) =>
      src.slice(0, t.offset).split("\n").length +
      (t.text.slice(0, at).match(/\n/g)?.length ?? 0);
    for (const { tag, attrs, at } of parseTags(t.text)) {
      const where = `${rel(f)}:${lineOf(at)}`;
      if (tag === "div") {
        violations.push(
          `${where}: <div> in a template — layout is <row> / <column> / <box> (Tailwind classes for gap and alignment); a named part is its own invented tag (TIV-763)`,
        );
        continue;
      }
      if (!KNOWN.has(tag)) {
        const asBox = boxes[tag] ? 1 : 0;
        const asReg = registered[tag] ? 1 : 0;
        if (asBox + asReg === 0)
          violations.push(
            `${where}: <${tag}> is not declared — add a bare \`${tag} { }\` rule in a components .css (box) or customElements.define('${tag}', …) (component)`,
          );
        continue;
      }
      const decl = atomAttrs[tag];
      if (!decl?.__atom) continue;
      const std = elementAttrs(tag);
      for (const a of attrs) {
        if (a.prefix === "." || a.prefix === "@") continue;
        const n = a.name.toLowerCase();
        if (
          GLOBAL_ATTRS.has(n) ||
          std.has(n) ||
          n.startsWith("aria-") ||
          n.startsWith("data-")
        )
          continue;
        const values = decl[n];
        if (!values) {
          violations.push(
            `${where}: <${tag} ${a.prefix}${a.name}> — not a standard attribute and no \`${tag}[${n}…]\` rule in a components .css`,
          );
          continue;
        }
        if (
          a.value === undefined ||
          a.value === EXPR ||
          a.prefix === "?" ||
          values.has(a.value) ||
          (a.value === "default" && values.has("")) || // bare `[attr]` rule = the default variant
          a.value.includes(EXPR)
        )
          continue;
        violations.push(
          `${where}: <${tag} ${n}="${a.value}"> — CSS declares ${n} ∈ {${[
            ...values,
          ]
            .filter(Boolean)
            .map((v) => `"${v}"`)
            .join(", ")}}`,
        );
      }
    }
  }
}

if (process.argv.includes("--inventory")) {
  console.log(`boxes: ${Object.keys(boxes).sort().join(" ") || "(none)"}`);
  console.log(
    `native atoms: ${
      Object.keys(atomAttrs)
        .filter((e) => atomAttrs[e].__atom)
        .sort()
        .join(" ") || "(none)"
    }`,
  );
  console.log(
    `registered: ${Object.keys(registered).sort().join(" ") || "(none)"}`,
  );
}
for (const v of [...new Set(violations)]) console.log(v);
process.exit(violations.length ? 1 : 0);
