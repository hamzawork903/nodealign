# Changelog

## 0.1.1

- `esnext` in `tsconfig.json` `lib` is no longer reported, because it is a common framework default
  (Next.js). `esnext` as `target` still is.

## 0.1.0

- First version: checks `engines.node`, `@types/node`, `tsconfig.json` `target` and `lib`, `.nvmrc`,
  `.node-version` and `volta.node` against each other.
- `--json`, `--quiet`, `--ignore <rule>` and a `"nodealign"` key in `package.json`.
