#!/usr/bin/env node
import * as fs from "node:fs";
import * as path from "node:path";
import { RULES, run, type Options, type Result } from "./index";

const HELP = `Usage: nodedoctor [folder] [options]

Reports when package.json engines, @types/node, tsconfig.json and Node version pins disagree.

  folder           project to check (default: current directory)
  --ignore <rule>  comma-separated rules to turn off; repeatable
                   ${RULES.join(", ")}
  --json           print JSON
  --quiet          print mismatches only
  --no-color       plain output
  -h, --help       show this help
  -v, --version    show the version

Exit codes: 0 clean, 1 mismatch, 2 error.`;

interface Args extends Options {
  json?: boolean;
  quiet?: boolean;
  noColor?: boolean;
  help?: boolean;
  version?: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { ignore: [] };
  for (let i = 0; i < argv.length; i++) {
    const [, flag, inline] = /^([^=]*)(?:=(.*))?$/s.exec(argv[i])!;
    if (flag === "--ignore") {
      const value = inline ?? argv[++i];
      if (!value || (inline === undefined && value.startsWith("--"))) {
        throw new Error(`${flag} needs a value`);
      }
      args.ignore!.push(...value.split(",").map((item) => item.trim()).filter(Boolean));
      continue;
    }
    if (!argv[i].startsWith("-")) {
      if (args.dir !== undefined) throw new Error("only one folder can be given");
      args.dir = argv[i];
      continue;
    }
    if (inline !== undefined) throw new Error(`unknown option: ${argv[i]}`);
    if (flag === "--json") args.json = true;
    else if (flag === "--quiet") args.quiet = true;
    else if (flag === "--no-color") args.noColor = true;
    else if (flag === "--help" || flag === "-h") args.help = true;
    else if (flag === "--version" || flag === "-v") args.version = true;
    else throw new Error(`unknown option: ${argv[i]}`);
  }
  return args;
}

function format(result: Result, color: boolean, quiet: boolean): string {
  const paint = (code: number, text: string) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const lines: string[] = [];
  for (const { message, rule, sources } of result.findings) {
    lines.push(`${paint(31, message)}  ${paint(2, `[${rule}]`)}`);
    for (const { file, line, value } of sources) lines.push(paint(2, `  ${file}:${line}  ${value}`));
  }
  if (quiet) return lines.join("\n");

  if (result.ok && result.compared) {
    const checked = [
      result.engines && "engines",
      result.types && "@types/node",
      (result.target || result.lib) && "tsconfig.json",
      ...result.pins.map((pin) => pin.name),
    ].filter(Boolean);
    lines.push(paint(32, `No mismatches (checked ${checked.join(", ")}).`));
  } else if (result.ok) {
    lines.push("Nothing to compare.");
  }
  for (const note of result.notes) lines.push(paint(2, `Note: ${note}`));
  if (result.ignored.length) lines.push(paint(2, `Ignored: ${result.ignored.join(", ")}`));
  return lines.join("\n");
}

function main(argv: string[]): number {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(HELP);
    return 0;
  }
  if (args.version) {
    const manifest = path.join(__dirname, "..", "package.json");
    console.log(JSON.parse(fs.readFileSync(manifest, "utf8")).version);
    return 0;
  }
  const result = run(args);
  const color = !args.noColor && !process.env.NO_COLOR && Boolean(process.stdout.isTTY);
  const output = args.json
    ? JSON.stringify(result, null, 2)
    : format(result, color, Boolean(args.quiet));
  if (output) console.log(output);
  return result.ok ? 0 : 1;
}

// exitCode rather than exit(), so piped output is never cut off.
try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`nodedoctor: ${(error as Error).message}`);
  process.exitCode = 2;
}
