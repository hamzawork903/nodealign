// The one data file: edit these tables when Node or ECMAScript moves on.

/**
 * Node major -> highest sensible ECMAScript year for tsconfig "target".
 * Each row names its sources: the community's per-Node config
 * (https://github.com/tsconfig/bases, read 27 Dec 2026) and https://node.green (support per Node
 * version). A major without its own row uses the nearest lower one.
 */
export const ES_BY_NODE: Record<number, number> = {
  // @tsconfig/node18 (lib es2023, target es2022; kept at the target), https://node.green
  18: 2022,
  // @tsconfig/node20 (lib es2023, target es2022), https://node.green
  20: 2023,
  // @tsconfig/node22 (lib es2024, target es2022), https://node.green
  22: 2024,
  // @tsconfig/node24 (lib es2024, target es2024), https://node.green
  24: 2024,
};

/**
 * Node major -> highest ECMAScript year for tsconfig "lib", as set by the community's per-Node
 * config (https://github.com/tsconfig/bases, read 27 Dec 2026). A major without its own row uses
 * the nearest lower one.
 */
export const LIB_BY_NODE: Record<number, number> = {
  // @tsconfig/node18 (lib es2023), https://github.com/tsconfig/bases
  18: 2023,
  // @tsconfig/node20 (lib es2023), https://github.com/tsconfig/bases
  20: 2023,
  // @tsconfig/node22 (lib es2024), https://github.com/tsconfig/bases
  22: 2024,
  // @tsconfig/node24 (lib es2024), https://github.com/tsconfig/bases
  24: 2024,
};

/**
 * LTS code names accepted in .nvmrc as "lts/<name>".
 * Source: https://github.com/nodejs/Release
 */
export const LTS_NAMES: Record<string, number> = {
  fermium: 14,
  gallium: 16,
  hydrogen: 18,
  iron: 20,
  jod: 22,
  krypton: 24,
};
