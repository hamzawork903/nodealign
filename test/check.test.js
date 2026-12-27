const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { run } = require("../dist/index");

const fixture = (...parts) => path.join(__dirname, "fixtures", ...parts);

/**
 * A temp project. Objects are written as JSON. Installed packages are made here rather than in
 * fixtures, because git and npm leave node_modules folders out.
 */
function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nodealign-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    const text = typeof content === "string" ? content : JSON.stringify(content, null, 2);
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const manifest = (node, types, extra = {}) => ({
  ...(node && { engines: { node } }),
  ...(types && { devDependencies: { "@types/node": types } }),
  ...extra,
});
const target = (value, lib) => ({ compilerOptions: { target: value, lib } });
const rules = (result) => result.findings.map((finding) => finding.rule);
const INSTALLED = "node_modules/@types/node/package.json";

test("clean fixture: all sources agree", () => {
  const result = run({ dir: fixture("clean") });
  assert.equal(result.ok, true, JSON.stringify(result.findings));
  assert.equal(result.compared, true);
  assert.deepEqual(result.pins.map((pin) => pin.name), ["volta.node", ".nvmrc"]);
});

test("demo fixture: newer types and newer target, with files and lines", () => {
  const result = run({ dir: fixture("demo") });
  assert.deepEqual(rules(result), ["types-node", "target-node"]);
  assert.equal(
    result.findings[0].message,
    "engines says >=18 but @types/node is 22: types may allow APIs Node 18 lacks",
  );
  assert.deepEqual(result.findings[0].sources, [
    { file: "package.json", line: 2, value: ">=18" },
    { file: "package.json", line: 3, value: "^22.0.0" },
  ]);
  assert.equal(
    result.findings[1].message,
    "tsconfig target ES2024 is newer than what Node 18 fully supports",
  );
  assert.deepEqual(result.findings[1].sources[0], { file: "tsconfig.json", line: 3, value: "ES2024" });
});

test("types older than engines are a mismatch too", (t) => {
  const result = run({ dir: project(t, { "package.json": manifest(">=22", "^18.0.0") }) });
  assert.match(result.findings[0].message, /types may be missing APIs Node 22 has/);
});

test("the installed @types/node wins over the declared range", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18", "^18.0.0"),
    [INSTALLED]: { name: "@types/node", version: "22.10.2" },
  });
  const result = run({ dir });
  assert.deepEqual(rules(result), ["types-node"]);
  assert.deepEqual(result.types, { file: INSTALLED, line: 3, value: "22.10.2" });
});

test("an installed match hides a stale declared range", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18", "^22.0.0"),
    [INSTALLED]: { version: "18.19.0" },
  });
  assert.equal(run({ dir }).ok, true);
});

test("an unreadable @types/node range is a note", (t) => {
  const result = run({ dir: project(t, { "package.json": manifest(">=18", "latest") }) });
  assert.equal(result.ok, true);
  assert.equal(result.types, null);
  assert.ok(result.notes.some((note) => note.includes('"latest"')));
});

test("each supported Node major accepts its table year and no newer", (t) => {
  for (const [node, year] of [[18, 2022], [20, 2023], [22, 2024], [24, 2024]]) {
    const at = (value) =>
      run({
        dir: project(t, {
          "package.json": manifest(`>=${node}`),
          "tsconfig.json": target(value),
        }),
      });
    assert.equal(at(`ES${year}`).ok, true, `Node ${node}`);
    assert.deepEqual(rules(at(`ES${year + 1}`)), ["target-node"], `Node ${node}`);
  }
});

test("a major between rows uses the lower row, one below the table is a note", (t) => {
  const files = (node) => ({ "package.json": manifest(node), "tsconfig.json": target("ES2023") });
  assert.deepEqual(rules(run({ dir: project(t, files(">=19")) })), ["target-node"]);
  const old = run({ dir: project(t, files(">=16")) });
  assert.equal(old.ok, true);
  assert.ok(old.notes.some((note) => note.includes("no table entry for Node 16")));
});

test("lib newer than Node supports lists only the newer entries", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "tsconfig.json": target("es2022", ["ES2023.Array", "ES2024.Object", "es2024", "dom", "esnext.disposable"]),
  });
  const result = run({ dir });
  assert.deepEqual(rules(result), ["lib-node"]);
  assert.equal(
    result.findings[0].message,
    "tsconfig lib ES2024.Object, ES2024 are newer than what Node 18 fully supports",
  );
});

test("esnext is not judged in lib, but is in target", (t) => {
  const files = (tsconfig) => ({ "package.json": manifest(">=22"), "tsconfig.json": tsconfig });
  const check = (tsconfig) => run({ dir: project(t, files(tsconfig)) });
  assert.equal(check(target("ES2017", ["dom", "dom.iterable", "esnext"])).ok, true);
  assert.equal(check(target("ES2017", ["ESNext"])).ok, true);
  assert.deepEqual(rules(check(target("ESNext", ["esnext"]))), ["target-node"]);
  const mixed = check(target("ES2017", ["esnext", "ES2025"]));
  assert.equal(mixed.findings.length, 1);
  assert.match(mixed.findings[0].message, /^tsconfig lib ES2025 is newer/);
});

test("lib ES2024 on Node 18 is too new", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "tsconfig.json": target("es2022", ["es2024"]),
  });
  const result = run({ dir });
  assert.deepEqual(rules(result), ["lib-node"]);
  assert.equal(result.findings[0].message, "tsconfig lib ES2024 is newer than what Node 18 fully supports");
});

test("old target names are read", (t) => {
  for (const value of ["es3", "ES5", "es6", "es7"]) {
    const dir = project(t, { "package.json": manifest(">=18"), "tsconfig.json": target(value) });
    assert.equal(run({ dir }).ok, true, value);
  }
});

test("extends chain: the nearest file wins and keeps its own file and line", () => {
  const result = run({ dir: fixture("extends-chain") });
  assert.deepEqual(rules(result), ["target-node"]);
  assert.deepEqual(result.target, { file: "config/tsconfig.base.json", line: 3, value: "ES2024" });
  assert.deepEqual(result.lib, { file: "config/tsconfig.middle.json", line: 5, value: "ES2023" });
});

test("extends: the file's own value overrides the parent", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "base.json": target("ESNext"),
    "tsconfig.json": { extends: "./base.json", compilerOptions: { target: "ES2022" } },
  });
  assert.equal(run({ dir }).ok, true);
});

test("extends array: later entries win", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "a.json": target("ESNext"),
    "b.json": target("ES2020"),
    "tsconfig.json": { extends: ["./a.json", "./b.json"] },
  });
  assert.equal(run({ dir }).target.value, "ES2020");
});

test("extends: an installed package is followed, through its own chain", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "tsconfig.json": { extends: "shared-config" },
    "node_modules/shared-config/tsconfig.json": { extends: "@scope/base/strict" },
    "node_modules/@scope/base/strict.json": target("ES2024"),
  });
  const result = run({ dir });
  assert.deepEqual(rules(result), ["target-node"]);
  assert.equal(result.target.file, "node_modules/@scope/base/strict.json");
  assert.deepEqual(result.notes, []);
});

test("extends: a package that is not installed is a note", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "tsconfig.json": { extends: "nodealign-missing-config" },
  });
  const result = run({ dir });
  assert.equal(result.ok, true);
  assert.equal(result.target, null);
  assert.ok(result.notes.some((note) => note.includes("(not installed)")));
});

test("an installed @tsconfig base is not a mismatch on its own Node", (t) => {
  const bases = [
    [18, ["es2023"]],
    [20, ["es2023"]],
    [22, ["es2024", "ESNext.Array", "ESNext.Collection", "ESNext.Iterator"]],
  ];
  for (const [node, lib] of bases) {
    const base = `node_modules/@tsconfig/node${node}/tsconfig.json`;
    const dir = project(t, {
      "package.json": manifest(`>=${node}`),
      "tsconfig.json": { extends: `@tsconfig/node${node}/tsconfig.json` },
      [base]: target("es2022", lib),
    });
    const result = run({ dir });
    assert.equal(result.ok, true, JSON.stringify(result.findings));
    assert.equal(result.lib.file, base);
  }
});

test("extends: package configs and missing files are notes", (t) => {
  const dir = project(t, {
    "package.json": manifest(">=18"),
    "tsconfig.json": { extends: ["@tsconfig/node18/tsconfig.json", "./gone.json"] },
  });
  const result = run({ dir });
  assert.equal(result.ok, true);
  assert.ok(result.notes.some((note) => note.includes("package configs are not followed")));
  assert.ok(result.notes.some((note) => note.includes('"./gone.json": file not found')));
});

test("extends: a loop is an error", (t) => {
  const dir = project(t, {
    "package.json": {},
    "tsconfig.json": { extends: "./a.json" },
    "a.json": { extends: "./tsconfig.json" },
  });
  assert.throws(() => run({ dir }), /loops back/);
});

test("comments and trailing commas in tsconfig", () => {
  const result = run({ dir: fixture("comments") });
  assert.deepEqual(rules(result), ["target-node"]);
  assert.match(result.findings[0].message, /target ESNext is newer than what Node 18/);
  assert.equal(result.findings[0].sources[0].line, 7);
  assert.equal(result.lib.line, 8);
});

test("broken tsconfig is an error that names the file", (t) => {
  const dir = project(t, { "package.json": {}, "tsconfig.json": "{ nope" });
  assert.throws(() => run({ dir }), /cannot read tsconfig\.json/);
});

test("pins: one outside engines and one disagreeing", () => {
  const result = run({ dir: fixture("pins") });
  assert.deepEqual(rules(result), ["pin-engines", "pin-pin"]);
  assert.match(result.findings[0].message, /^\.nvmrc says v18\.19\.0 but engines says >=20/);
  assert.equal(result.findings[0].sources[0].line, 2);
  assert.match(result.findings[1].message, /^volta\.node says 22\.1\.0 but \.nvmrc says v18/);
});

test("a pin above a closed engines range is a mismatch", (t) => {
  const dir = project(t, { "package.json": manifest("^18.0.0"), ".node-version": "20\n" });
  assert.deepEqual(rules(run({ dir })), ["pin-engines"]);
});

test("a pin newer than an open minimum is fine", (t) => {
  const dir = project(t, { "package.json": manifest(">=18"), ".nvmrc": "22\n" });
  assert.equal(run({ dir }).ok, true);
});

test("without engines, the pin is the baseline", (t) => {
  const dir = project(t, { "package.json": manifest(null, "^22.0.0"), ".nvmrc": "20\n" });
  const result = run({ dir });
  assert.equal(
    result.findings[0].message,
    ".nvmrc says 20 but @types/node is 22: types may allow APIs Node 20 lacks",
  );
});

test("a pin that names no version is a note", (t) => {
  const dir = project(t, { "package.json": manifest(">=18"), ".nvmrc": "lts/*\n" });
  const result = run({ dir });
  assert.equal(result.ok, true);
  assert.deepEqual(result.pins, []);
  assert.ok(result.notes.some((note) => note.includes("lts/*")));
});

test("missing files: only package.json means nothing to compare", (t) => {
  const result = run({ dir: project(t, { "package.json": {} }) });
  assert.equal(result.ok, true);
  assert.equal(result.compared, false);
  assert.ok(result.notes.includes("package.json has no engines.node"));
  assert.ok(result.notes.includes("no tsconfig.json: target and lib not checked"));
});

test("missing files: no minimum Node version is said", (t) => {
  const result = run({ dir: project(t, { "package.json": manifest(null, "^22.0.0") }) });
  assert.equal(result.ok, true);
  assert.ok(result.notes.some((note) => note.startsWith("no minimum Node version")));
});

test("missing files: no package.json or no folder is an error", (t) => {
  const dir = project(t, {});
  assert.throws(() => run({ dir }), /no package\.json/);
  assert.throws(() => run({ dir: path.join(dir, "gone") }), /not a directory/);
});

test("monorepo: a package folder is checked, with a config above it", () => {
  const result = run({ dir: fixture("monorepo", "packages", "old") });
  assert.deepEqual(rules(result), ["target-node"]);
  assert.equal(result.target.file, "../../tsconfig.base.json");
});

test("monorepo: the root does not take in its packages", () => {
  assert.equal(run({ dir: fixture("monorepo") }).ok, true);
});

test("ignore turns rules off and says which", () => {
  const result = run({ dir: fixture("demo"), ignore: ["types-node"] });
  assert.deepEqual(rules(result), ["target-node"]);
  assert.deepEqual(result.ignored, ["types-node"]);
});

test("ignore in package.json config", (t) => {
  const config = { nodealign: { ignore: ["types-node"] } };
  const dir = project(t, { "package.json": manifest(">=18", "^22.0.0", config) });
  assert.equal(run({ dir }).ok, true);
});

test("unknown rules and bad config are errors", (t) => {
  assert.throws(() => run({ dir: fixture("clean"), ignore: ["nope"] }), /unknown rule/);
  const bad = (nodealign) => () => run({ dir: project(t, { "package.json": { nodealign } }) });
  assert.throws(bad({ ignroe: [] }), /unknown key/);
  assert.throws(bad({ ignore: "types-node" }), /wrong type/);
  assert.throws(bad([]), /must be an object/);
});

test("this package passes its own check", () => {
  const result = run({ dir: path.join(__dirname, "..") });
  assert.equal(result.ok, true, JSON.stringify(result.findings));
});
