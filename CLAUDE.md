# CLAUDE.md

ESLint plugin with two rules that flag Apollo Client results with `errorPolicy: 'all'` whose GraphQL errors are never read.

## Commands

- `npm run build` compiles `src/` to `dist/` with `tsc -p tsconfig.build.json`. This is also the typecheck.
- `npm test` builds first (pretest), then runs `node --import tsx --test tests/*.test.ts tests/rules/*.test.ts` against `dist/`.
- There is no lint script.

## CI

- `.github/workflows/ci.yml` runs on push to `main` and on pull requests.
- Matrix: Node 20, 22 and 24 with ESLint 9, plus Node 22 with ESLint 8.57.
- CI runs `npm install`, `npm run build`, then `npm test --ignore-scripts` so the tested build is the one made against ESLint 9.

## Release

- Published to npm as `eslint-plugin-apollo-errors` (0.1.0 on 2026-12-08, from her account). No release workflow yet.
- `prepublishOnly` runs `npm test`.

## Rules

- Source is TypeScript in `src/`. Do not edit `dist/`; it is build output.
- Keep ESLint 8 working: the peer range is `eslint >=8.40.0` and CI tests 8.57.
- Keep Node `>=18.18` (the `engines` field) in mind when using newer Node APIs.
- Rule docs live in `docs/rules/`. Update them and the README when rule behaviour changes.
