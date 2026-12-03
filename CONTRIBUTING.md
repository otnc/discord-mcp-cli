# Contributing

Thanks for your interest in improving discord-mcp-cli!
This guide gets you set up and explains how the project is put together.
If anything here is unclear, opening an issue to ask is welcome.

## Getting set up

Use Node.js 22.18 or newer in the 22.x line, or 24.11 or newer. The repository is a pnpm workspace, and `packageManager` in package.json pins the pnpm version. Install the dependencies from the repository root:

```sh
pnpm install
```

Shared dependency versions live in the `catalog` of pnpm-workspace.yaml, and packages refer to them as `catalog:`. Dependabot groups dependency changes and GitHub Actions changes into weekly pull requests. Review TypeScript and `@types/node` major upgrades manually. `@types/node` stays on the oldest supported Node.js major. When upgrading either major manually, update the matching ignore range in .github/dependabot.yml.

## Layout

| Path | Package | Published |
| --- | --- | --- |
| `packages/core` | `@djsk/discord-mcp-cli-core` | No (`private`, bundled into the others) |
| `packages/cli` | `@djsk/discord-cli` | Yes |
| `packages/mcp` | `@djsk/discord-mcp` | Yes |

The CLI and MCP packages list core under `devDependencies` as `workspace:*`, so tsdown bundles it into their `dist`. Runtime dependencies that core needs belong in the `dependencies` of the CLI and MCP packages, so that tsdown leaves them external.

## Scripts

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `pnpm run build` | Bundle the CLI and MCP packages (ESM only) with tsdown |
| `pnpm run test` | Run the tests once with vitest (`pnpm run test:watch` to keep them running) |
| `pnpm run test:coverage` | Run the tests with a coverage report |
| `pnpm run test:scripts` | Test the release and API coverage scripts with `node --test` |
| `pnpm run coverage:docs` | Regenerate `docs/coverage.md` from the tools' routes |
| `pnpm run coverage:check-spec` | Compare the pinned operations with Discord's latest OpenAPI spec |
| `pnpm run coverage:update-spec` | Pin the operations of Discord's latest OpenAPI spec (pass a commit or branch to pin another) |
| `pnpm run typecheck` | Type-check every package with `tsc --noEmit` |
| `pnpm run format` | Format the code, writing the fixes (Biome) |
| `pnpm run format:check` | Check formatting without writing (Biome) |
| `pnpm run lint` | Lint the code without writing fixes (Biome) |
| `pnpm run lint:fix` | Lint the code, writing the fixes (Biome) |
| `pnpm run check` | Lint, format and organize imports, writing the fixes (Biome) |
| `pnpm run ci` | The same checks without writing (what CI runs) |

Before opening a pull request, make sure the full set passes:

```sh
pnpm run ci && pnpm run typecheck && pnpm run test && pnpm run build
```

## Conventions

- **Formatting and linting is Biome** (`biome.json`): single quotes, no semicolons, trailing commas, 100-column width. Running `pnpm run check` before you commit handles all of it.
- **Tests live next to the code** as `*.test.ts` and run with vitest.
- **Comments and docs are in English** and kept brief.
- **Type-only imports use `import type`** (`verbatimModuleSyntax` is on).

## API coverage

Each MCP tool lists the Discord routes it sends in `routes`, written as in Discord's OpenAPI spec, such as `GET /channels/{channel_id}/messages`. `scripts/api-coverage/discord-api-operations.json` pins the spec's operations at one commit. `packages/core/src/tools/api-coverage.test.ts` checks that every route is in the pinned spec, runs each tool against a fake REST client to check that it sends exactly its routes, and compares [`docs/coverage.md`](./docs/coverage.md) with the result. After adding or changing a tool, run `pnpm run coverage:docs`.

The `Discord API spec` workflow runs `coverage:check-spec` every week and fails when Discord adds or removes operations. To take the new spec, run `pnpm run coverage:update-spec`, then `pnpm run coverage:docs`, and fix any tool whose route was removed.

Some tools for user profiles send routes of Discord's own client, which the spec leaves out. Each such route goes in `scripts/api-coverage/client-api-operations.json` by hand, named as on [Userdoccers](https://docs.discord.food/), with the Userdoccers commit it was checked against. The coverage test refuses a route listed there that the spec already has or that no tool sends, and `docs/coverage.md` lists these routes in their own section.

## Pull requests

Keep each change focused and add tests for any new behaviour.

## Releasing (maintainers)

The CLI and MCP packages are always released together with the same version. Run the `release` workflow from `main`. Pass a bump (`patch`, `minor`, `major`, `prerelease`) or an explicit version such as `1.2.0` or `v1.2.0-rc.0`. A `minor` bump with `preid=rc` starts the next minor prerelease at `rc.0`. An abbreviated version such as `1.2.0-rc` picks the next number in that series.

The workflow sets the selected version in every package.json, checks and builds, pushes the version commit and tag together, publishes both packages to npm through trusted publishing, then creates the GitHub Release. Configure a trusted publisher for each package on npmjs.com under **Settings → Publishing access → Trusted publishers → GitHub**. Set the workflow file to `release.yml`.

To resume after the tag was pushed, dispatch the workflow with the latest tag as an explicit version, including the prerelease number if there is one. The workflow uses the tagged commit, skips any package version already on npm, and leaves an existing GitHub Release in place. By default, npm uses `latest` for stable releases and the prerelease identifier for prereleases. Pass `dist_tag` to override the npm dist-tag when needed.

## License

By contributing, you agree that your contributions are dual-licensed under the [MIT License](./LICENSE-MIT) and the [Apache License, Version 2.0](./LICENSE-APACHE), as described in the README.
