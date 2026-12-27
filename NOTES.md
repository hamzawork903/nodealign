# nodealign: notes

Not run (no shell in the session): `npm install`, `tsc`, the tests (`cd nodealign && npm test`),
`npm pack --dry-run`, the README example and both GitHub Actions workflows. Nothing was published.

Untested example output: the README's before and after output has not been run by hand.
`test/cli.test.js` asserts the "before" block; nothing asserts the "after" line as printed there.

## Choices

- Baseline: lowest major of `engines.node`, else the first pin. A target or lib older than the table
  is not a mismatch; `@types/node` older than the baseline is.
- The Node to ES tables are Hamza's. `target` and `lib` have separate ceilings; the `lib` ones match
  the `@tsconfig/nodeNN` bases.
- node.green is cited per row but was not checked: the page is too large to load in the session.
- Test projects are in `test/fixtures`. Cases that need an installed `@types/node` are written to a
  temp folder, because git and npm leave `node_modules` out.

## Checked on the npm registry, 27 Dec 2026

- `nodealign` returned 404. The first name, `nodedoctor`, was refused by npm as too similar to
  `node-doctor`.
- check-node-types 1.0.0 can take its target from `volta.node`, `.nvmrc` and `.node-version` as well
  as `engines`, so it covers more than "engines vs @types/node".
- check-engine checks installed versions against your own `engines`, not your dependencies'.
  ls-engines checks the dependency graph.

## Before publishing

- `nodealign/` must be its own repository (`hamzawork903/nodealign`) for `publish.yml` to run, with
  the `NPM_TOKEN` secret set.
