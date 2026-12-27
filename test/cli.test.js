const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const CLI = path.join(__dirname, "..", "dist", "cli.js");
const fixture = (name) => path.join(__dirname, "fixtures", name);

function cli(args, cwd = __dirname) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH },
  });
}

test("cli: the current folder is the default, clean exits 0", () => {
  const result = cli([], fixture("clean"));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "No mismatches (checked engines, @types/node, tsconfig.json, volta.node, .nvmrc).\n",
  );
});

test("cli: a folder argument, the README output and exit 1", () => {
  const result = cli([fixture("demo")]);
  assert.equal(result.status, 1);
  assert.equal(
    result.stdout,
    [
      "engines says >=18 but @types/node is 22: types may allow APIs Node 18 lacks  [types-node]",
      "  package.json:2  >=18",
      "  package.json:3  ^22.0.0",
      "tsconfig target ES2024 is newer than what Node 18 fully supports  [target-node]",
      "  tsconfig.json:3  ES2024",
      "  package.json:2  >=18",
      "",
    ].join("\n"),
  );
});

test("cli: --json", () => {
  const result = cli([fixture("demo"), "--json"]);
  assert.equal(result.status, 1);
  const data = JSON.parse(result.stdout);
  assert.equal(data.ok, false);
  assert.equal(data.findings.length, 2);
  assert.equal(data.engines.value, ">=18");
  assert.equal(data.target.line, 3);
});

test("cli: --json on a clean project", () => {
  const result = cli([fixture("clean"), "--json"]);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout).findings, []);
});

test("cli: --quiet prints nothing when clean and only mismatches otherwise", () => {
  const clean = cli([fixture("clean"), "--quiet"]);
  assert.equal(clean.status, 0);
  assert.equal(clean.stdout, "");
  const demo = cli([fixture("demo"), "--quiet"]);
  assert.equal(demo.status, 1);
  assert.ok(!demo.stdout.includes("Note:"));
});

test("cli: --ignore takes a list and can be repeated", () => {
  const list = cli([fixture("demo"), "--ignore", "types-node,target-node"]);
  assert.equal(list.status, 0, list.stdout);
  assert.match(list.stdout, /Ignored: types-node, target-node/);
  assert.equal(cli([fixture("demo"), "--ignore=types-node", "--ignore", "target-node"]).status, 0);
});

test("cli: errors exit 2", () => {
  for (const args of [["--nope"], ["--ignore"], ["--ignore", "nope"], ["a", "b"], ["gone"]]) {
    const result = cli(args, fixture("clean"));
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /^nodedoctor: /);
  }
});

test("cli: --help, --version and no escape codes when piped", () => {
  assert.match(cli(["--help"]).stdout, /Usage: nodedoctor/);
  assert.equal(cli(["--version"]).stdout.trim(), require("../package.json").version);
  assert.ok(!cli([fixture("demo")]).stdout.includes("\x1b"));
});
