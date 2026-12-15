# discord-mcp-cli

> Discord operations from the command line and MCP, with bot, webhook and OAuth2 auth.

[![Build](https://img.shields.io/github/actions/workflow/status/otnc/discord-mcp-cli/ci.yml?branch=main&label=build)](https://github.com/otnc/discord-mcp-cli/actions/workflows/ci.yml)
[![npm @djsk/discord-cli](https://img.shields.io/npm/v/@djsk/discord-cli?label=%40djsk%2Fdiscord-cli)](https://www.npmjs.com/package/@djsk/discord-cli)
[![npm @djsk/discord-mcp](https://img.shields.io/npm/v/@djsk/discord-mcp?label=%40djsk%2Fdiscord-mcp)](https://www.npmjs.com/package/@djsk/discord-mcp)
[![GitHub stars](https://img.shields.io/github/stars/otnc/discord-mcp-cli)](https://github.com/otnc/discord-mcp-cli/stargazers)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](#license)
[![技術者倫理|遵守済み](https://gijutsusharin.li/badge.svg)](https://gijutsusharin.li)

## Packages

| Package | Description |
| --- | --- |
| [`@djsk/discord-cli`](./packages/cli) | `discord-cli` command |
| [`@djsk/discord-mcp`](./packages/mcp) | `discord-mcp` MCP server (stdio and Streamable HTTP), and a library to host it |

Both share a private core that talks to the Discord REST API directly, without a Discord library. The core is bundled into each package and is not published.

[`examples`](./examples) has minimal projects that host the MCP server on [Cloudflare Workers](./examples/cloudflare-workers) and [Vercel](./examples/vercel).

[`docs/tools.md`](./docs/tools.md) lists every tool by toolset. [`docs/coverage.md`](./docs/coverage.md) lists which operations of Discord's OpenAPI spec the MCP tools cover, which routes of Discord's own client they send, and which client routes are left out on purpose. The rest are reachable with `discord-cli rest` and the opt-in `discord_rest` tool.

## Agent skill

[`skills/discord-mcp-cli`](./skills/discord-mcp-cli/SKILL.md) teaches coding agents how to use both tools safely: which profile can do what, the safety rules, and common recipes. Install it with the [Skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add otnc/discord-mcp-cli
```

## Profiles

Both tools authenticate with a named profile from a shared config file. Profile selection, the config file format and the `allowedGuilds` / `allowedChannels` limits are covered in the [cli README](./packages/cli#profiles). The MCP server reads the same file.

### Bot tokens

The intended way to use either tool. Create an application in the [Discord developer portal](https://discord.com/developers/applications), add a bot to it, and invite the bot to your guild. A bot acts in the guilds it was added to, can DM users who share a guild, and connects to the Gateway for events.

Run `discord-cli setup` to write a profile into the config file, or skip the file and set `DISCORD_BOT_TOKEN`. Reading message content and listing members need the Message Content and Server Members intents, enabled in the developer portal.

### Webhooks

A webhook profile holds a webhook URL and can send messages to its channel, and edit or delete its own messages. It cannot read anything. Enough for notifications, and it needs no bot account.

### OAuth2

An OAuth2 profile holds an access token and sends it as `Authorization: Bearer`. It acts for the user who authorized the token, within the scopes granted: reading their guilds and connections, setting their role connection, and the other commands of the `oauth2` toolset. It cannot act in guilds, send messages, or connect to the Gateway. Access tokens expire, usually after a week, and are not refreshed.

### User tokens (not recommended)

> [!CAUTION]
> This project is built for bot accounts, webhooks and OAuth2. **User profiles are not recommended.** They automate a personal account (a "selfbot"), which breaks Discord's Terms of Service and can get the account banned, and the unofficial client API they rely on can change or break at any time. They work only because the bot implementation happens to make them possible, and are kept in working order as a byproduct of it, nothing more. They stay disabled until you accept the risk explicitly, and you use them entirely at your own risk.

<details>
<summary>How user profiles work</summary>

A user profile is enabled per profile with `"acceptUserTokenRisk": true` in the config file, or with `--accept-user-token-risk` on the CLI and `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1` for the MCP server. It unlocks the `user-*` toolsets and `interactions` in [`docs/tools.md`](./docs/tools.md), which work only with a user profile. Profile setup is covered in the [cli](./packages/cli) and [mcp](./packages/mcp) READMEs.

</details>

## Requirements

- Node.js >= 22.13, for `node:sqlite`

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.

## License

Licensed under either of

- [Apache License, Version 2.0](./LICENSE-APACHE)
- [MIT License](./LICENSE-MIT)

at your option.
