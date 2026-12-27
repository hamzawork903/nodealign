const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseJsonc, parseRange, pinnedMajor } = require("../dist/index");

/** The allowed majors as [min, max] pairs. */
const majors = (range) => parseRange(range).map(({ min, max }) => [min, max]);

test("jsonc: comments and trailing commas are accepted", () => {
  const { value } = parseJsonc('{ /* a */ "a": [1, 2,], // b\n "c": {"d": 1,},\n}');
  assert.deepEqual(value, { a: [1, 2], c: { d: 1 } });
});

test("jsonc: comment and comma look-alikes inside strings stay", () => {
  const { value } = parseJsonc('{"url": "https://x", "glob": "@/*", "end": "a,]", "q": "\\"//"}');
  assert.deepEqual(value, { url: "https://x", glob: "@/*", end: "a,]", q: '"//' });
});

test("jsonc: lines survive block comments and CRLF", () => {
  const parsed = parseJsonc('\uFEFF/*\r\n\r\n*/\r\n{\r\n  "a": {\r\n    "b": 1\r\n  }\r\n}');
  assert.equal(parsed.line("a"), 5);
  assert.equal(parsed.line("a", "b"), 6);
});

test("jsonc: a key is found by its path, not by its name alone", () => {
  const parsed = parseJsonc('{\n"x": [{"target": 1}],\n"y": {"target": 2},\n"target": 3\n}');
  assert.equal(parsed.line("y", "target"), 3);
  assert.equal(parsed.line("target"), 4);
});

test("jsonc: broken JSON throws", () => {
  assert.throws(() => parseJsonc("{ nope }"));
});

test("range: simple lower bounds", () => {
  for (const range of [">=18", ">= 18.0.0", ">=v18"]) {
    assert.deepEqual(majors(range), [[18, Infinity]], range);
  }
});

test("range: single versions, caret, tilde and x", () => {
  for (const range of ["18", "18.x", "^18.17.0", "~18.2", "=18.1.0", "18.*"]) {
    assert.deepEqual(majors(range), [[18, 18]], range);
  }
});

test("range: upper bounds", () => {
  assert.deepEqual(majors(">=18 <23"), [[18, 22]]);
  assert.deepEqual(majors(">=18 <23.0.0"), [[18, 22]]);
  assert.deepEqual(majors(">=18 <23.1"), [[18, 23]]);
  assert.deepEqual(majors(">=18 <=22"), [[18, 22]]);
});

test("range: greater-than, hyphen and alternatives", () => {
  assert.deepEqual(majors(">18"), [[19, Infinity]]);
  assert.deepEqual(majors(">18.2.0"), [[18, Infinity]]);
  assert.deepEqual(majors("18 - 20"), [[18, 20]]);
  assert.deepEqual(majors("^18 || >=20"), [[18, 18], [20, Infinity]]);
});

test("range: no lower bound and unreadable input", () => {
  assert.deepEqual(majors("*"), [[0, Infinity]]);
  assert.equal(parseRange("workspace:*"), undefined);
  assert.equal(parseRange("latest"), undefined);
});

test("pin: versions and LTS names", () => {
  assert.equal(pinnedMajor("20"), 20);
  assert.equal(pinnedMajor("v20.11.1"), 20);
  assert.equal(pinnedMajor("node@20.1"), 20);
  assert.equal(pinnedMajor("lts/Jod"), 22);
});

test("pin: aliases that name no version", () => {
  for (const value of ["lts/*", "node", "stable", "system"]) {
    assert.equal(pinnedMajor(value), undefined, value);
  }
});
