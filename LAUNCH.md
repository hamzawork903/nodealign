# Launch pack

Post only after `nodedoctor` 0.1.0 is on npm and the GitHub repo is public. Until then
`npx nodedoctor` in these texts does not work.

## GitHub repo description

Zero-setup check that engines, @types/node, tsconfig and .nvmrc agree on a Node version.

## GitHub topics

`node` `nodejs` `engines` `types-node` `tsconfig` `nvmrc` `volta` `cli` `lint` `ci` `typescript`

## r/node

**Title:** nodedoctor: check that engines, @types/node, tsconfig and .nvmrc agree

**Body:**

I made a small CLI for one problem: `engines` says `>=18`, `@types/node` is 22, and the types let you
call things Node 18 does not have.

    npx nodedoctor

- Compares `engines.node`, `@types/node`, tsconfig `target`/`lib`, `.nvmrc`, `.node-version` and
  `volta.node`
- Shows the file and line of each value
- No setup, no runtime dependencies, no network, Node 18+
- `--json`, `--quiet`, `--ignore <rule>`, exit code 1 on a mismatch for CI

If you only need `@types/node` against your Node target, check-node-types already does that. This one
also reads tsconfig.

Limits: major versions only, `extends` from a package is followed only when it is installed, and the
Node to ES table is a choice of mine that you may disagree with.

MIT: https://github.com/hamzawork903/nodedoctor

Feedback welcome, especially wrong reports.

## dev.to

```markdown
---
title: Do your engines, @types/node and tsconfig agree?
published: false
tags: node, typescript, cli, devops
---

A project names its Node version in several places: `engines` in package.json, the `@types/node`
version, `target` and `lib` in tsconfig.json, and often `.nvmrc`. Nothing makes them agree.

I made [nodedoctor](https://github.com/hamzawork903/nodedoctor) to check. Run it in your project:

    npx nodedoctor

With `engines` at `>=18`, `@types/node` at `^22.0.0` and a `target` of `ES2024`, it prints:

    engines says >=18 but @types/node is 22: types may allow APIs Node 18 lacks  [types-node]
      package.json:2  >=18
      package.json:3  ^22.0.0
    tsconfig target ES2024 is newer than what Node 18 fully supports  [target-node]
      tsconfig.json:3  ES2024
      package.json:2  >=18

## In CI

It exits 0 when clean, 1 on a mismatch and 2 on an error, so `npx --yes nodedoctor` works as a CI
step. `--ignore <rule>` or a `"nodedoctor"` key in package.json turns a rule off.

## Related tools

check-node-types compares `@types/node` with your Node target, check-engine compares your installed
versions with `engines`, and ls-engines looks at your dependencies' `engines`. nodedoctor adds the
tsconfig side and checks all your own declarations in one run.

## Limits

Only major versions are compared, `extends` from a package is followed only when it is installed, and
the Node to ES table is my own choice rather than an official one.

No runtime dependencies, Node 18+, MIT.
```
