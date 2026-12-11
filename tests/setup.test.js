// Setup sanity tests. Zero dependencies: run with `node --test tests/*.test.js`
// (needs Node 18+). Verifies the static site's files, the pattern data, and
// that index.html / app.js are wired up consistently.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const NODE_TYPES = ["input", "llm", "tool", "data", "gate", "human", "output"];
const VIEW_W = 880;
const VIEW_H = 360;

// patterns.js declares top-level consts; evaluate and export them.
function loadCatalogue() {
  const ctx = vm.createContext({});
  vm.runInContext(read("js/patterns.js") + "\n;this.PATTERNS = PATTERNS; this.CATEGORIES = CATEGORIES;", ctx);
  return { PATTERNS: ctx.PATTERNS, CATEGORIES: ctx.CATEGORIES };
}

test("required files exist", () => {
  for (const f of ["index.html", "css/styles.css", "js/app.js", "js/patterns.js", "README.md"]) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} missing`);
  }
});

test("JS files parse without syntax errors", () => {
  for (const f of ["js/app.js", "js/patterns.js"]) {
    assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }), f);
  }
});

test("index.html references local assets that exist and has required mount points", () => {
  const html = read("index.html");
  const refs = [...html.matchAll(/(?:src|href)="((?:css|js)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.includes("js/patterns.js") && refs.includes("js/app.js") && refs.includes("css/styles.css"));
  for (const r of refs) assert.ok(fs.existsSync(path.join(ROOT, r)), `${r} referenced but missing`);
  // patterns.js must load before app.js (app.js reads PATTERNS at startup)
  assert.ok(html.indexOf("js/patterns.js") < html.indexOf("js/app.js"));
  for (const id of ["nav", "main", "nav-toggle"]) assert.match(html, new RegExp(`id="${id}"`), `#${id} missing`);
});

test("catalogue: categories and pattern count", () => {
  const { PATTERNS, CATEGORIES } = loadCatalogue();
  assert.ok(Array.isArray(PATTERNS) && PATTERNS.length > 0);
  assert.ok(Array.isArray(CATEGORIES) && CATEGORIES.length > 0);
  const names = new Set(CATEGORIES.map((c) => c.name));
  assert.equal(names.size, CATEGORIES.length, "duplicate category names");
  for (const p of PATTERNS) assert.ok(names.has(p.category), `${p.id}: unknown category ${p.category}`);
  for (const c of CATEGORIES) {
    assert.ok(PATTERNS.some((p) => p.category === c.name), `category ${c.name} has no patterns`);
  }
});

test("README pattern count matches the catalogue", () => {
  const { PATTERNS } = loadCatalogue();
  const m = read("README.md").match(/\*\*Patterns \((\d+)\)\*\*/);
  assert.ok(m, "README has no 'Patterns (N)' line");
  assert.equal(Number(m[1]), PATTERNS.length);
});

test("pattern ids are unique, URL-safe slugs", () => {
  const { PATTERNS } = loadCatalogue();
  const ids = PATTERNS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate ids");
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/, id);
});

test("each pattern has the fields the renderer reads", () => {
  const { PATTERNS } = loadCatalogue();
  for (const p of PATTERNS) {
    for (const k of ["name", "tagline", "scenario", "how", "code"]) {
      assert.equal(typeof p[k], "string", `${p.id}.${k}`);
      assert.ok(p[k].trim().length > 0, `${p.id}.${k} empty`);
    }
    for (const k of ["whenToUse", "pros", "cons", "examples", "sources", "nodes", "edges", "steps"]) {
      assert.ok(Array.isArray(p[k]) && p[k].length > 0, `${p.id}.${k} must be a non-empty array`);
    }
    assert.equal(typeof p.meta, "object", `${p.id}.meta`);
  }
});

test("diagram nodes: unique ids, valid types, inside the canvas", () => {
  const { PATTERNS } = loadCatalogue();
  for (const p of PATTERNS) {
    const ids = p.nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, `${p.id}: duplicate node ids`);
    for (const n of p.nodes) {
      assert.ok(NODE_TYPES.includes(n.type), `${p.id}/${n.id}: bad type ${n.type}`);
      assert.ok(typeof n.label === "string" && n.label, `${p.id}/${n.id}: label`);
      assert.ok(n.x >= 0 && n.x <= VIEW_W, `${p.id}/${n.id}: x out of canvas`);
      assert.ok(n.y >= 0 && n.y <= VIEW_H, `${p.id}/${n.id}: y out of canvas`);
    }
  }
});

test("diagram edges reference existing nodes and are unique", () => {
  const { PATTERNS } = loadCatalogue();
  for (const p of PATTERNS) {
    const ids = new Set(p.nodes.map((n) => n.id));
    const seen = new Set();
    for (const e of p.edges) {
      assert.ok(ids.has(e.from), `${p.id}: edge from unknown node ${e.from}`);
      assert.ok(ids.has(e.to), `${p.id}: edge to unknown node ${e.to}`);
      const key = `${e.from}>${e.to}`;
      assert.ok(!seen.has(key), `${p.id}: duplicate edge ${key}`);
      seen.add(key);
    }
  }
});

test("steps only reference real nodes/edges and have log entries", () => {
  const { PATTERNS } = loadCatalogue();
  for (const p of PATTERNS) {
    const nodeIds = new Set(p.nodes.map((n) => n.id));
    const edgeKeys = new Set(p.edges.map((e) => `${e.from}>${e.to}`));
    p.steps.forEach((s, i) => {
      const where = `${p.id} step ${i + 1}`;
      for (const n of s.nodes || []) assert.ok(nodeIds.has(n), `${where}: unknown node ${n}`);
      for (const e of s.edges || []) assert.ok(edgeKeys.has(e), `${where}: unknown edge ${e}`);
      assert.ok(Array.isArray(s.log) && s.log.length > 0, `${where}: empty log`);
      for (const l of s.log) {
        assert.ok(nodeIds.has(l.who), `${where}: log.who ${l.who} is not a node`);
        assert.ok(typeof l.text === "string" && l.text, `${where}: log text`);
      }
    });
  }
});

test("sources have a title and an https URL", () => {
  const { PATTERNS } = loadCatalogue();
  for (const p of PATTERNS) {
    for (const s of p.sources) {
      assert.ok(s.ref && s.ref.title, `${p.id}: source missing title`);
      assert.match(s.ref.url, /^https:\/\//, `${p.id}: ${s.ref.title} url`);
    }
  }
});

test("app.js boots against a minimal DOM stub and routes without throwing", () => {
  const { PATTERNS } = loadCatalogue();
  // Smoke test only: confirms app.js's top-level wiring doesn't reference
  // anything missing. Deeper rendering is covered by manual/browser checks.
  const el = () => {
    const e = {
      innerHTML: "", textContent: "", dataset: {}, style: {}, children: [],
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute: () => null,
      appendChild() {}, focus() {}, scrollIntoView() {},
      querySelector: () => el(), querySelectorAll: () => [],
    };
    return e;
  };
  const doc = {
    documentElement: { dataset: {} }, body: el(),
    querySelector: () => el(), querySelectorAll: () => [],
    addEventListener() {}, createElementNS: () => el(), createElement: () => el(),
    getElementById: () => el(),
  };
  const win = {
    addEventListener() {}, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  const ctx = vm.createContext({
    document: doc, window: win, location: { hash: `#/${PATTERNS[0].id}`, search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: win.matchMedia, history: { replaceState() {} }, navigator: {},
    setTimeout, clearTimeout, setInterval, clearInterval, console,
    requestAnimationFrame: (f) => f(), URLSearchParams,
  });
  win.document = doc; win.location = ctx.location;
  vm.runInContext(read("js/patterns.js") + "\n;this.PATTERNS = PATTERNS; this.CATEGORIES = CATEGORIES;", ctx);
  assert.doesNotThrow(() => vm.runInContext(read("js/app.js"), ctx));
});
