// JSON with comments and trailing commas, as tsconfig.json allows, keeping line numbers.

const STRING = String.raw`"(?:\\.|[^"\\\n])*"`;
const COMMENTS = new RegExp(String.raw`${STRING}|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/`, "g");
const TRAILING_COMMAS = new RegExp(String.raw`${STRING}|,(?=\s*[}\]])`, "g");
const TOKENS = new RegExp(String.raw`${STRING}|[{}\[\],:]|\n`, "g");

export interface Parsed {
  value: unknown;
  /** 1-based line of the key at this path, such as ("compilerOptions", "target"). */
  line(...keys: string[]): number;
}

export function parseJsonc(text: string): Parsed {
  const clean = text
    .replace(/^\uFEFF/, "")
    // Strings are matched too, so "//" inside one is left alone. Newlines stay.
    .replace(COMMENTS, (match) => (match[0] === '"' ? match : match.replace(/[^\r\n]/g, " ")))
    .replace(TRAILING_COMMAS, (match) => (match === "," ? " " : match));
  const value: unknown = JSON.parse(clean);

  const lines = new Map<string, number>();
  const path: string[] = [];
  let line = 1;
  let last = "";
  let key = "";
  let keyLine = 1;
  for (const [token] of clean.matchAll(TOKENS)) {
    if (token === "\n") {
      line++;
      continue;
    }
    if (token[0] === '"') {
      last = token;
      keyLine = line;
    } else if (token === ":") {
      key = JSON.parse(last) as string;
      lines.set(JSON.stringify([...path, key]), keyLine);
    } else if (token === "{" || token === "[") {
      path.push(key);
      key = "";
    } else if (token === "}" || token === "]") {
      path.pop();
    }
  }
  // The outermost "{" pushed an empty name, which every stored path starts with.
  return { value, line: (...keys) => lines.get(JSON.stringify(["", ...keys])) ?? 1 };
}
