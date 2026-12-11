# discord-mcp-cli

> Discord operations from the command line and MCP, with bot, webhook and OAuth2 auth.

[![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/otnc/discord-mcp-cli/ci.yml?branch=main)](https://github.com/otnc/discord-mcp-cli/actions)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](#license)

## Packages

| Package | Description |
| --- | --- |
| [`@djsk/discord-cli`](./packages/cli) | `discord-cli` command |
| [`@djsk/discord-mcp`](./packages/mcp) | `discord-mcp` MCP server (stdio and Streamable HTTP), and a library to host it |

Both share a private core that talks to the Discord REST API directly, without a Discord library. The core is bundled into each package and is not published.

[`examples`](./examples) has minimal projects that host the MCP server on [Cloudflare Workers](./examples/cloudflare-workers) and [Vercel](./examples/vercel).

[`docs/tools.md`](./docs/tools.md) lists every tool by toolset. [`docs/coverage.md`](./docs/coverage.md) lists which operations of Discord's OpenAPI spec the MCP tools cover. The rest are reachable with `discord-cli rest` and the opt-in `discord_rest` tool.

## Agent skill

[`skills/discord-mcp-cli`](./skills/discord-mcp-cli/SKILL.md) teaches coding agents how to use both tools safely: which profile can do what, the safety rules, and common recipes. Install it with the [Skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add otnc/discord-mcp-cli
```

## User tokens (not recommended)

> [!CAUTION]
> This project is built for bot accounts, webhooks and OAuth2. **User profiles are not recommended.** They automate a personal account (a "selfbot"), which breaks Discord's Terms of Service and can get the account banned, and the unofficial client API they rely on can change or break at any time. They work only because the bot implementation happens to make them possible, and are kept in working order as a byproduct of it, nothing more. They stay disabled until you accept the risk explicitly, and you use them entirely at your own risk.

A user profile is enabled per profile with `"acceptUserTokenRisk": true` in the config file, or with `--accept-user-token-risk` on the CLI and `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1` for the MCP server. It unlocks the `user-*` toolsets and `interactions` in [`docs/tools.md`](./docs/tools.md), which work only with a user profile. Profile setup is covered in the [cli](./packages/cli) and [mcp](./packages/mcp) READMEs.

## Requirements

- Node.js >= 22.13, for `node:sqlite`

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.

## License

Licensed under either of

- [Apache License, Version 2.0](./LICENSE-APACHE)
- [MIT License](./LICENSE-MIT)

at your option.
