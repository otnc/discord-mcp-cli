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
| `pnpm run test:live` | Run the tools against the live API in a test guild (see [Live smoke test](#live-smoke-test)) |
| `pnpm run env:init` | Create or update `.env` from `.env.example`, for the live smoke test |
| `pnpm run env:check` | Fail when `.env` lacks keys that `.env.example` has |
| `pnpm run test:scripts` | Test the release and API coverage scripts with `node --test` |
| `pnpm run coverage:docs` | Regenerate `docs/coverage.md` and `docs/tools.md` from the tool definitions |
| `pnpm run coverage:check-spec` | Compare pinned operations and request schemas with Discord's latest OpenAPI spec |
| `pnpm run coverage:update-spec` | Pin operations and request schemas from Discord's latest OpenAPI spec (pass a commit or branch to pin another) |
| `pnpm run coverage:check-userdoccers` | Compare the pinned client routes with the latest Userdoccers (pass a commit or branch to compare another) |
| `pnpm run coverage:update-userdoccers` | Pin the client routes of the latest Userdoccers (pass a commit or branch to pin another) |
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

Each MCP tool lists the Discord routes it sends in `routes`, written as in Discord's OpenAPI spec, such as `GET /channels/{channel_id}/messages`. `scripts/api-coverage/discord-api-operations.json` pins the spec's operations at one commit. `packages/core/src/tools/api-coverage.test.ts` checks that every route is in the pinned spec, runs each tool against a fake REST client to check that it sends exactly its routes, and compares [`docs/coverage.md`](./docs/coverage.md) with the result. `packages/core/src/tools/tool-docs.test.ts` likewise keeps [`docs/tools.md`](./docs/tools.md), the list of every tool, in step with the definitions. After adding or changing a tool, run `pnpm run coverage:docs`.

The `Discord API spec` workflow runs `coverage:check-spec` every week. It reports added and removed operations and marks changed requests with `~`. The check compares a digest per route covering the body, parameters and referenced components. It lists up to 12 changed requests and counts the rest. Review the affected tools for new fields, limits and removed routes, then run `pnpm run coverage:update-spec` and `pnpm run coverage:docs`.

Some tools for user profiles send routes of Discord's own client, which the spec leaves out. `scripts/api-coverage/userdoccers-operations.json` pins every route that [Userdoccers](https://docs.discord.food/), the unofficial user API documentation, documents at one commit, and such a tool route must match one of them outside the spec. Path parameter names may differ, since Userdoccers names them after objects (`{application_asset_key}`).

`scripts/api-coverage/client-api-scope.json` sorts the Userdoccers routes outside the spec that no tool sends into groups: out of scope, each group with its reason, and not decided yet, each group with the issue where that will be decided. The coverage test fails when such a route is in no group, or when a listed route is in the spec, missing from Userdoccers or sent by a tool. After adding a tool for a listed route, remove the route from its group. `docs/coverage.md` shows the routes the tools send and both lists.

No workflow runs `coverage:check-userdoccers`, since Userdoccers changes often. To take a newer Userdoccers, run `pnpm run coverage:update-userdoccers`, put the new routes in a group of `client-api-scope.json` with its `source` set to the new commit, then run `pnpm run coverage:docs`.

## Live smoke test

`pnpm run test:live` runs the tools against Discord itself, in a guild kept for testing. It never runs in CI. Each route that a tool sent and Discord answered with 2xx goes into [`docs/live-verified.json`](./docs/live-verified.json) with the date, and `pnpm run coverage:docs` then shows that date in the Live column of `docs/coverage.md`. Commit both files after a run.

Set up a guild with nothing in it you care about, and a bot in it with the Administrator permission and the Server Members intent turned on in the Developer Portal. Then set the variables below, in the shell or in `.env`, which git ignores. `pnpm run env:init` creates `.env` from [`.env.example`](./.env.example) with [migenv](https://github.com/otnc/migenv), and later runs add the keys the template gained without touching your values. Variables set in the shell win over `.env`. Each group of steps is skipped when its variables are missing.

| Variable | What it is |
| --- | --- |
| `DISCORD_LIVE_BOT_TOKEN` | The bot's token |
| `DISCORD_LIVE_GUILD_ID` | The test guild |
| `DISCORD_LIVE_TARGET_USER_ID` | Optional. A second account in the guild, which the bot times out for a minute and sends a DM |
| `DISCORD_LIVE_SOCIAL_SDK` | Optional. `1` to create, use and delete a Social SDK lobby, which needs the Social SDK turned on for the bot's application in the Developer Portal |
| `DISCORD_LIVE_OAUTH_TOKEN` | Optional. An OAuth2 access token, used as an OAuth2 profile to read what its scopes allow, such as the member object in the test guild with `guilds.members.read`. The client credentials grant (`POST /oauth2/token` with the application's ID and secret and `grant_type=client_credentials`) gives one for the application's owner |
| `DISCORD_LIVE_WEBHOOK_URL` | Optional. A webhook URL in the test guild, used as a webhook profile to send, edit and delete a message. The bot steps also try webhooks, with one they create |
| `DISCORD_LIVE_USER_TOKEN` | Optional. A user token for the user profile steps, which only read |
| `DISCORD_LIVE_ACCEPT_USER_TOKEN_RISK` | `1` to run the user profile steps. Automating a user account breaks Discord's Terms of Service; use an account you can lose |

The bot creates a channel named `dmc-live-<time>`, and in it messages, a thread, a webhook and an invite. It also creates a forum channel named `dmc-live-forum-<time>` with a tag, a role, a scheduled event, an emoji and a disabled AutoMod rule, and sets its own nickname. It deletes or undoes each of them, and a cleanup step undoes whatever a failed step left behind. If a cleanup fails, the run says which one, so you can remove it from the guild by hand.

Kicking, banning, voice, join requests and the user profile tools that change something are not run, because they need more accounts or guild features, or would act on a real account.
## Pull requests

Keep each change focused and add tests for any new behaviour.

## Releasing (maintainers)

The CLI and MCP packages are always released together with the same version. Run the `release` workflow from `main`. Pass a bump (`patch`, `minor`, `major`, `prerelease`) or an explicit version such as `1.2.0` or `v1.2.0-rc.0`. A `minor` bump with `preid=rc` starts the next minor prerelease at `rc.0`. An abbreviated version such as `1.2.0-rc` picks the next number in that series.

The workflow sets the selected version in every package.json, checks and builds, pushes the version commit and tag together, publishes both packages to npm through trusted publishing, then creates the GitHub Release. Configure a trusted publisher for each package on npmjs.com under **Settings → Publishing access → Trusted publishers → GitHub**. Set the workflow file to `release.yml`, and under **Allowed actions** allow publishing directly with `npm publish`: the workflow publishes without staging, and npm allows only staged publishing by default. A new trusted publisher expires unless a release publishes through it within 2 days. npm sets up trusted publishers only for packages it already has, so the first version of each package has to be published another way.

To resume after the tag was pushed, dispatch the workflow with the latest tag as an explicit version, including the prerelease number if there is one. The workflow uses the tagged commit, skips any package version already on npm, and leaves an existing GitHub Release in place. By default, npm uses `latest` for stable releases and the prerelease identifier for prereleases. Pass `dist_tag` to override the npm dist-tag when needed.

## License

By contributing, you agree that your contributions are dual-licensed under the [MIT License](./LICENSE-MIT) and the [Apache License, Version 2.0](./LICENSE-APACHE), as described in the README.
