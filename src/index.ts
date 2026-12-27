import * as fs from "node:fs";
import * as path from "node:path";
import { parseJsonc, type Parsed } from "./jsonc";
import { ES_BY_NODE, LIB_BY_NODE } from "./targets";
import { minimumMajor, parseRange, pinnedMajor } from "./versions";

export { parseJsonc, parseRange, pinnedMajor, ES_BY_NODE };

export const RULES = ["types-node", "target-node", "lib-node", "pin-engines", "pin-pin"] as const;
export type Rule = (typeof RULES)[number];

export interface Options {
  dir?: string;
  ignore?: string[];
}

/** Where a value was read. */
export interface Source {
  file: string;
  line: number;
  value: string;
}

export interface Pin extends Source {
  name: "volta.node" | ".nvmrc" | ".node-version";
  major: number;
}

export interface Finding {
  rule: Rule;
  message: string;
  sources: Source[];
}

export interface Result {
  ok: boolean;
  findings: Finding[];
  /** Rules that found something but were turned off. */
  ignored: Rule[];
  /** Things that could not be checked, and why. */
  notes: string[];
  /** false when there were not two values to compare. */
  compared: boolean;
  engines: Source | null;
  types: Source | null;
  target: Source | null;
  lib: Source | null;
  pins: Pin[];
}

interface Setting extends Source {
  raw: unknown;
}

interface Tsconfig {
  target?: Setting;
  lib?: Setting;
}

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

function readJson(file: string, label: string): Parsed {
  try {
    return parseJsonc(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`cannot read ${label}: ${(error as Error).message}`);
  }
}

function readIgnore(manifest: Json): string[] {
  const config = manifest.nodealign;
  if (config === undefined) return [];
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new Error(`"nodealign" in package.json must be an object`);
  }
  for (const [name, value] of Object.entries(config)) {
    if (name !== "ignore") throw new Error(`unknown key "nodealign.${name}" in package.json`);
    if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
      throw new Error(`wrong type for "nodealign.ignore" in package.json`);
    }
  }
  return (config as { ignore?: string[] }).ignore ?? [];
}

const isFile = (file: string) => fs.existsSync(file) && fs.statSync(file).isFile();

/**
 * The file an "extends" that names a package points to, from the nearest node_modules that has
 * the package. null: installed, but no such file. undefined: not installed.
 */
function packageConfig(from: string, spec: string): string | null | undefined {
  const name = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
  for (let dir = from; ; dir = path.dirname(dir)) {
    const modules = path.join(dir, "node_modules");
    if (fs.existsSync(path.join(modules, name))) {
      const target = path.join(modules, spec);
      return [target, `${target}.json`, path.join(target, "tsconfig.json")].find(isFile) ?? null;
    }
    if (dir === path.dirname(dir)) return undefined;
  }
}

/** target and lib after "extends": relative and absolute paths, and installed packages. */
function readTsconfig(
  file: string,
  label: (file: string) => string,
  notes: string[],
  seen: string[] = [],
): Tsconfig {
  if (seen.includes(file)) throw new Error(`"extends" loops back to ${label(file)}`);
  const parsed = readJson(file, label(file));
  const json = asObject(parsed.value);
  const result: Tsconfig = {};

  // With an array, later entries win; the file's own options win over all of them.
  for (const base of ([] as unknown[]).concat(json.extends ?? [])) {
    if (typeof base !== "string") continue;
    let parent: string | null;
    if (/^\.\.?[\\/]/.test(base) || path.isAbsolute(base)) {
      parent = path.resolve(path.dirname(file), base);
      if (!fs.existsSync(parent) && !parent.endsWith(".json")) parent += ".json";
    } else {
      const found = packageConfig(path.dirname(file), base);
      if (found === undefined) {
        notes.push(`${label(file)} extends "${base}": package configs are not followed (not installed)`);
        continue;
      }
      parent = found;
    }
    if (!parent || !fs.existsSync(parent)) {
      notes.push(`${label(file)} extends "${base}": file not found`);
      continue;
    }
    Object.assign(result, readTsconfig(parent, label, notes, [...seen, file]));
  }

  const options = asObject(json.compilerOptions);
  for (const key of ["target", "lib"] as const) {
    const raw = options[key];
    if (raw === undefined) continue;
    result[key] = {
      file: label(file),
      line: parsed.line("compilerOptions", key),
      value: ([] as unknown[]).concat(raw).join(", "),
      raw,
    };
  }
  return result;
}

/** ES year of a target or lib name: esnext is above everything, "dom" and the like are undefined. */
function esYear(name: string): number | undefined {
  const lower = name.toLowerCase();
  if (lower === "esnext") return Infinity;
  // Single esnext features ("esnext.array") cannot be judged by year.
  const match = /^es(\d+)(\.|$)/.exec(lower);
  if (!match) return undefined;
  const number = Number(match[1]);
  // es6 and es7 are the old names of ES2015 and ES2016.
  return number === 6 ? 2015 : number === 7 ? 2016 : number;
}

const pretty = (name: string) => name.replace(/^es/i, "ES").replace(/^ESnext/i, "ESNext");

function supportedYear(table: Record<number, number>, major: number): number | undefined {
  const rows = Object.keys(table).map(Number).filter((row) => row <= major);
  return rows.length ? table[Math.max(...rows)] : undefined;
}

const source = ({ file, line, value }: Source): Source => ({ file, line, value });

export function run(options: Options = {}): Result {
  const dir = path.resolve(options.dir ?? ".");
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`not a directory: ${dir}`);
  }
  const label = (file: string) => path.relative(dir, file).split(path.sep).join("/");
  const at = (name: string) => path.join(dir, name);
  const notes: string[] = [];

  if (!fs.existsSync(at("package.json"))) throw new Error(`no package.json in ${dir}`);
  const manifest = readJson(at("package.json"), "package.json");
  const json = asObject(manifest.value);

  const off = [...readIgnore(json), ...(options.ignore ?? [])];
  for (const rule of off) {
    if (!(RULES as readonly string[]).includes(rule)) {
      throw new Error(`unknown rule "${rule}" (rules: ${RULES.join(", ")})`);
    }
  }

  // engines.node
  let engines: Source | null = null;
  let allowed: ReturnType<typeof parseRange>;
  const range = asObject(json.engines).node;
  if (range === undefined) {
    notes.push("package.json has no engines.node");
  } else {
    allowed = typeof range === "string" ? parseRange(range) : undefined;
    if (!allowed) notes.push(`cannot read engines.node ${JSON.stringify(range)}`);
    else {
      engines = { file: "package.json", line: manifest.line("engines", "node"), value: String(range) };
    }
  }

  // Version pins
  const pins: Pin[] = [];
  const addPin = (name: Pin["name"], file: string, line: number, value: string) => {
    const major = pinnedMajor(value);
    if (major === undefined) notes.push(`${name} "${value}" is not a version number: not checked`);
    else pins.push({ name, file, line, value, major });
  };
  const volta = asObject(json.volta).node;
  if (typeof volta === "string") {
    addPin("volta.node", "package.json", manifest.line("volta", "node"), volta.trim());
  }
  for (const name of [".nvmrc", ".node-version"] as const) {
    if (!fs.existsSync(at(name))) continue;
    const lines = fs.readFileSync(at(name), "utf8").replace(/^\uFEFF/, "").split("\n");
    const values = lines.map((text) => text.replace(/#.*/, "").trim());
    const index = values.findIndex(Boolean);
    if (index >= 0) addPin(name, name, index + 1, values[index]);
  }

  // @types/node: what is installed, else what is declared
  let types: Source | null = null;
  let typesMajor: number | undefined;
  const installed = at("node_modules/@types/node/package.json");
  if (fs.existsSync(installed)) {
    const file = label(installed);
    const parsed = readJson(installed, file);
    const version = String(asObject(parsed.value).version);
    typesMajor = pinnedMajor(version.split("-")[0]);
    types = { file, line: parsed.line("version"), value: version };
  } else {
    const declared = asObject(json.devDependencies)["@types/node"];
    if (typeof declared === "string") {
      const intervals = parseRange(declared);
      typesMajor = intervals && minimumMajor(intervals);
      const line = manifest.line("devDependencies", "@types/node");
      types = { file: "package.json", line, value: declared };
    }
  }
  if (types && typesMajor === undefined) {
    notes.push(`cannot tell the @types/node major from "${types.value}"`);
    types = null;
  }

  // tsconfig.json
  let tsconfig: Tsconfig = {};
  if (fs.existsSync(at("tsconfig.json"))) {
    tsconfig = readTsconfig(at("tsconfig.json"), label, notes);
  } else {
    notes.push("no tsconfig.json: target and lib not checked");
  }

  // The Node version everything else is held against: engines, else the first pin.
  const minimum = allowed && minimumMajor(allowed);
  const base =
    minimum !== undefined
      ? { major: minimum, says: `engines says ${engines!.value}`, source: engines! }
      : pins.length
        ? { major: pins[0].major, says: `${pins[0].name} says ${pins[0].value}`, source: source(pins[0]) }
        : null;

  const found: Finding[] = [];
  const add = (rule: Rule, message: string, ...sources: Source[]) => {
    found.push({ rule, message, sources });
  };

  if (base && types && typesMajor !== base.major) {
    const effect =
      typesMajor! > base.major
        ? `types may allow APIs Node ${base.major} lacks`
        : `types may be missing APIs Node ${base.major} has`;
    add("types-node", `${base.says} but @types/node is ${typesMajor}: ${effect}`, base.source, types);
  }

  const year = base && supportedYear(ES_BY_NODE, base.major);
  if (base && year === undefined && (tsconfig.target || tsconfig.lib)) {
    notes.push(`no table entry for Node ${base.major}: target and lib not checked`);
  }
  if (base && year) {
    const ceiling = { target: year, lib: supportedYear(LIB_BY_NODE, base.major)! };
    for (const key of ["target", "lib"] as const) {
      const setting = tsconfig[key];
      if (!setting) continue;
      const newer = ([] as unknown[])
        .concat(setting.raw)
        .filter((name): name is string => typeof name === "string" && (esYear(name) ?? 0) > ceiling[key])
        // "esnext" in lib is a common framework default (Next.js), so it says nothing about Node.
        .filter((name) => key === "target" || name.toLowerCase() !== "esnext");
      if (!newer.length) continue;
      const verb = newer.length === 1 ? "is" : "are";
      add(
        `${key}-node`,
        `tsconfig ${key} ${newer.map(pretty).join(", ")} ${verb} newer than what Node ${base.major} fully supports`,
        source(setting),
        base.source,
      );
    }
  }

  for (const pin of pins) {
    if (engines && !allowed!.some(({ min, max }) => pin.major >= min && pin.major <= max)) {
      add(
        "pin-engines",
        `${pin.name} says ${pin.value} but engines says ${engines.value}: the pinned Node is outside the allowed range`,
        source(pin),
        engines,
      );
    }
    if (pin.major !== pins[0].major) {
      add(
        "pin-pin",
        `${pins[0].name} says ${pins[0].value} but ${pin.name} says ${pin.value}: the pinned Node versions differ`,
        source(pins[0]),
        source(pin),
      );
    }
  }

  if (!base && (types || tsconfig.target || tsconfig.lib)) {
    notes.push("no minimum Node version (engines.node or a version pin) to compare with");
  }

  const findings = found.filter((finding) => !off.includes(finding.rule));
  return {
    ok: !findings.length,
    findings,
    ignored: RULES.filter((rule) => off.includes(rule) && found.some((f) => f.rule === rule)),
    notes,
    compared:
      Boolean(base && (types || (year && (tsconfig.target || tsconfig.lib)))) ||
      pins.length > 1 ||
      Boolean(engines && pins.length),
    engines,
    types,
    target: tsconfig.target ? source(tsconfig.target) : null,
    lib: tsconfig.lib ? source(tsconfig.lib) : null,
    pins,
  };
}
