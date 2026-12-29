# Contributing

TurboWarp-Compute runs named functions in Workers. The design is in [docs/design.ja.md](docs/design.ja.md).

- Use the Node.js version in `.nvmrc` and the pnpm version in `package.json`.
- Run `pnpm run check` and `pnpm run test:browser` before a pull request. The browser test needs `pnpm exec playwright install chromium`.
- When block definitions change, run `pnpm run docs` and update `src/japanese-labels.ts`. When code changes, commit the rebuilt `dist/`, `lib-module/` and `src/worker-source.ts`.
- Keep the extension ID, opcodes, argument IDs and menu values: saved projects refer to them.
- Every engine must give the same numbers as `src/engine-js.ts`; add cases to `tests/engines.test.ts`.
