// Only major versions matter here, so this is much smaller than a semver library.
import { LTS_NAMES } from "./targets";

/** The majors one side of "||" allows. min 0: no lower bound. */
export interface Interval {
  min: number;
  max: number;
}

const COMPARATOR =
  /^(>=|<=|>|<|\^|~>?|=)?v?(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-[\w.-]+)?$/;

/** A range such as "^18.17 || >=20", or undefined when it cannot be read. */
export function parseRange(range: string): Interval[] | undefined {
  const intervals: Interval[] = [];
  for (const part of range.split("||")) {
    const text = part
      .trim()
      .replace(/([<>=^~]+)\s+/g, "$1")
      // "18 - 20" means ">=18 <=20".
      .replace(/^(\S+)\s+-\s+(\S+)$/, ">=$1 <=$2");
    let min = 0;
    let max = Infinity;
    for (const token of text.split(/\s+/).filter(Boolean)) {
      if (/^[xX*]$/.test(token)) continue;
      const match = COMPARATOR.exec(token);
      if (!match) return undefined;
      const [, op = "", first, minor, patch] = match;
      const major = Number(first);
      // ">18" starts at 19, ">18.2" is still within 18. "<19" ends at 18, "<19.1" does not.
      if (op === ">") min = Math.max(min, Number.isNaN(Number(minor ?? "x")) ? major + 1 : major);
      else if (op === ">=") min = Math.max(min, major);
      else if (op === "<") max = Math.min(max, Number(minor) || Number(patch) ? major : major - 1);
      else if (op === "<=") max = Math.min(max, major);
      else {
        min = Math.max(min, major);
        max = Math.min(max, major);
      }
    }
    intervals.push({ min, max });
  }
  return intervals;
}

/** The lowest major a range allows, or undefined when it has no lower bound. */
export function minimumMajor(intervals: Interval[]): number | undefined {
  return Math.min(...intervals.map((interval) => interval.min)) || undefined;
}

/** The major in a version pin: "20", "v20.11.1" or "lts/iron". */
export function pinnedMajor(value: string): number | undefined {
  const lts = /^lts\/(\w+)$/i.exec(value);
  if (lts) return LTS_NAMES[lts[1].toLowerCase()];
  const match = /^(?:node@)?v?(\d+)(?:\.\d+){0,2}$/.exec(value);
  return match ? Number(match[1]) : undefined;
}
