# nodealign

Find where your project disagrees with itself about which Node version it is for.

```sh
npx nodealign
```

No setup, no runtime dependencies, no network. It only reads local files. Node 18+.

## Before and after

`package.json`:

```json
{
  "engines": { "node": ">=18" },
  "devDependencies": { "@types/node": "^22.0.0" }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2024"
  }
}
```

Before (exit code 1):

```text
engines says >=18 but @types/node is 22: types may allow APIs Node 18 lacks  [types-node]
  package.json:2  >=18
  package.json:3  ^22.0.0
tsconfig target ES2024 is newer than what Node 18 fully supports  [target-node]
  tsconfig.json:3  ES2024
  package.json:2  >=18
```

After changing `@types/node` to `^18.19.0` and `target` to `ES2022` (exit code 0):

```text
No mismatches (checked engines, @types/node, tsconfig.json).
```

If `@types/node` is installed, the installed version is the one checked, so run your install after
editing the range.

## What it reads

| Source | What is used |
|--------|--------------|
| `package.json` | `engines.node` (its lowest major), `volta.node` |
| `@types/node` | the major in `node_modules/@types/node/package.json`, else in the `devDependencies` range |
| `tsconfig.json` | `compilerOptions.target` and `lib`, following `extends` (paths and installed packages); comments and trailing commas are fine |
| `.nvmrc`, `.node-version` | the pinned version, including `lts/<name>` |

The baseline is the lowest major in `engines.node`. Without one, it is the first pin found
(`volta.node`, then `.nvmrc`, then `.node-version`).

| Rule | Reports |
|------|---------|
| `types-node` | `@types/node` is a different major than the baseline |
| `target-node` | `target` is newer than the baseline Node fully supports |
| `lib-node` | an entry in `lib` is newer than the table below allows for the baseline Node |
| `pin-engines` | a pinned version is outside the `engines.node` range |
| `pin-pin` | two pins name different majors |

### The Node to ES table

| Node | Highest ES for `target` | Highest ES for `lib` |
|------|-------------------------|----------------------|
| 18 | ES2022 | ES2023 |
| 20 | ES2023 | ES2023 |
| 22 | ES2024 | ES2024 |
| 24 | ES2024 | ES2024 |

This table is nodealign's own choice, not an official one. The `lib` column follows the
[tsconfig/bases](https://github.com/tsconfig/bases) configs, so it can allow more than Node has:
Node 18 lacks ES2023 methods such as `toSorted`. The table lives in one file, `src/targets.ts`.

## Other tools

| Tool | What it checks |
|------|----------------|
| [check-node-types](https://www.npmjs.com/package/check-node-types) | `@types/node` against your target Node version (`engines.node`, or `volta.node`, `.nvmrc`, `.node-version`) |
| [check-engine](https://www.npmjs.com/package/check-engine) | the versions installed on your machine against your `engines` |
| [ls-engines](https://www.npmjs.com/package/ls-engines) | the `engines` of your dependencies |

(from each project's own description, December 2026; features change, so check their docs)

What nodealign adds: it holds `engines`, `@types/node`, the version pins and the `tsconfig.json`
`target` and `lib` against each other in one run. It does **not** check your installed Node or your
dependencies' `engines`; use the tools above for that.

## Options

```sh
npx nodealign [folder] [options]
```

| Flag | What it does |
|------|--------------|
| `--ignore <rule>` | turn rules off, comma-separated, repeatable |
| `--json` | machine-readable output |
| `--quiet` | print mismatches only; silent when clean |
| `--no-color` | plain output (`NO_COLOR` works too) |

Exit codes: `0` clean, `1` mismatch, `2` error.

### Config in package.json

```json
{
  "nodealign": {
    "ignore": ["lib-node"]
  }
}
```

### Monorepos

One folder is checked per run. Pass each package as the argument:

```sh
npx nodealign packages/api
```

A relative `extends` may point outside that folder, such as `../../tsconfig.base.json`.

## GitHub Actions

```yaml
name: node versions
on: [push, pull_request]
permissions:
  contents: read
jobs:
  nodealign:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx --yes nodealign
```

## Limits

- Only major versions are compared. `>=18.17` and a pin of `18.0.0` count as agreeing.
- `extends` that names a package (`@tsconfig/node22`) is followed only if it is installed in
  `node_modules`; otherwise a note says so. A package's `exports` map and `tsconfig` field are not read.
- Only `tsconfig.json` is read, not `tsconfig.build.json` and the like unless it extends them.
- `engines`, pins and `@types/node` are read from the given folder only, so in a workspace a hoisted
  `@types/node` is not seen; the package's own `devDependencies` range is used instead.
- `esnext` in `lib`, and single features such as `esnext.disposable`, are not judged: `esnext` is a
  common framework default (Next.js). `esnext` as `target` is still reported.
- `lts/*`, `node` and similar aliases name no version, so they are skipped with a note.

## Publishing

For maintainers: publishing is manual. Add an npm token as a repository secret named `NPM_TOKEN`,
then run the `publish` workflow from the GitHub Actions tab. It installs, tests, does a dry-run pack
and publishes to npm as `nodealign`.

## License

MIT
