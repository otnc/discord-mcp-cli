# discord-mcp-cli

> Discord operations from the command line and MCP, with bot, user, webhook and OAuth2 auth.

[![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/otnc/discord-mcp-cli/ci.yml?branch=main)](https://github.com/otnc/discord-mcp-cli/actions)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](#license)

> [!WARNING]
> This project is under early development. Nothing is published to npm yet.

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

## User tokens

Automating a user account (a "selfbot") is against Discord's Terms of Service and can get the account banned. User profiles stay disabled until you opt in explicitly, and you use them at your own risk.

## Requirements

- Node.js >= 22.13, for `node:sqlite`

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.

## License

Licensed under either of

- [Apache License, Version 2.0](./LICENSE-APACHE)
- [MIT License](./LICENSE-MIT)

at your option.
