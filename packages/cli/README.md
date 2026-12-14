# @djsk/discord-cli

> Discord operations from the command line, with bot, webhook and OAuth2 auth.

[![npm](https://img.shields.io/npm/v/@djsk/discord-cli)](https://www.npmjs.com/package/@djsk/discord-cli)
[![npm downloads](https://img.shields.io/npm/dm/@djsk/discord-cli)](https://www.npmjs.com/package/@djsk/discord-cli)
[![Node.js](https://img.shields.io/node/v/@djsk/discord-cli)](https://www.npmjs.com/package/@djsk/discord-cli)
[![Build](https://img.shields.io/github/actions/workflow/status/otnc/discord-mcp-cli/ci.yml?branch=main&label=build)](https://github.com/otnc/discord-mcp-cli/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/otnc/discord-mcp-cli)](https://github.com/otnc/discord-mcp-cli/stargazers)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](https://github.com/otnc/discord-mcp-cli#license)
[![技術者倫理|遵守済み](https://gijutsusharin.li/badge.svg)](https://gijutsusharin.li)

## Install

```sh
npm install -g @djsk/discord-cli
```

## Usage

```sh
# Add a profile to the config file, answering a few questions
discord-cli setup

# Run the same operations as the MCP tools, as noun and verb
discord-cli guild list
discord-cli message list --channel-id 123 --limit 20
discord-cli message send --channel-id 123 --content 'hello' --profile bot-main
discord-cli ban add --help

# Send any REST request; the response is printed as JSON
DISCORD_BOT_TOKEN=... discord-cli rest GET /users/@me
discord-cli rest POST /channels/123/messages --body '{"content":"hello"}' --profile bot-main
discord-cli rest GET /channels/123/messages --query 'limit=10'

# Check the config file, the selected profile and the connection
discord-cli doctor

# Print the config that adds the discord-mcp server to an MCP client
discord-cli mcp print-config --client claude-code --profile bot-main --toolsets default,moderation

# Start the discord-mcp server here, over stdio or with --http
discord-cli serve --profile bot-main --toolsets default,moderation

# Print Gateway events as JSON lines until Ctrl-C
discord-cli listen --profile bot-main --events MESSAGE_CREATE

# Stay connected and store events for the inbox and interaction tools
discord-cli gateway --profile bot-main
discord-cli inbox messages --to-me --profile bot-main
```

`setup` adds a profile to the config file, creating the file if needed, and keeps the comments and profiles already there. It asks for the profile type, its name, and whether the token or webhook URL comes from an environment variable or is stored in the file. A stored credential is typed at a prompt that does not echo it, and the file is made mode 600 outside Windows. Without a terminal, pass `--type`, `--profile` and `--token-env` instead; `--replace` replaces a profile with the same name and `--default` makes the new one the default. A user profile also needs `--accept-user-token-risk` there, or a yes at the prompt after the warning.

`serve` runs the same server as `npx @djsk/discord-mcp`, so an MCP client can start it with `discord-cli serve` once the CLI is installed. It takes the options of `mcp print-config`, such as `--toolsets`, `--read-only` and `--allowed-guilds`, which override the `DISCORD_*` environment variables, and `--http`, `--host`, `--port` and `--allowed-hosts` for [Streamable HTTP](https://github.com/otnc/discord-mcp-cli/tree/main/packages/mcp#streamable-http). The HTTP bearer token is only read from `DISCORD_MCP_HTTP_TOKEN`.

`mcp print-config` supports `claude-code`, `claude-desktop`, `cursor`, `vscode` and `codex`. It turns the options into the server's environment settings and never prints a token. On Windows every client starts `npx` through `cmd /c`. The `claude-code` command is quoted for PowerShell on Windows and for a POSIX shell elsewhere, or for Git Bash and other shells that set `SHELL`; pass `--shell posix` or `--shell powershell` to choose.

Every MCP tool has a command named by a noun and a verb, such as `message send` for `discord_send_message`; `discord-cli --help` lists them. Tool arguments become options in kebab case (`channel_id` is `--channel-id`). Lists are comma-separated, objects such as `--embeds` are JSON, and `null` clears a nullable value. Options that upload an image or sticker, such as `--image` and `--file`, take a file path (`.png`, `.apng`, `.jpg`, `.gif`, `.webp`, `.avif` or Lottie `.json`) or a data URI. `--files` attaches files to a message, given as comma-separated paths of any type, or as JSON to give text contents or alt text. Results are printed for a person, one line per item, or in full as JSON with `--json`. Commands that delete or ban ask first, or need `--yes` when not run interactively. When Discord asks a user profile for multi-factor authentication, the command asks on the terminal for a code from your authenticator app or a backup code, without echoing it, and retries; without a terminal, it fails with Discord's error. `--read-only` refuses any command that would change something, so a script can only read. Each command works with the profile types its tool supports.

`DELETE` asks for confirmation, or needs `--yes` when not run interactively. `--read-only` refuses every method except `GET`.

## Gateway

`listen` connects to the Gateway and prints each event as one JSON line, `{"t":"MESSAGE_CREATE","s":2,"d":{...}}`, until Ctrl-C. `--events` keeps only the given types. `READY` is cut down to the session and user IDs, because a user session's `READY` carries tokens and the account's email address.

`gateway` stays connected and stores what the profile receives in a SQLite file: messages with edits and deletions applied, and other events except presence, typing and `READY`. The file is `discord-mcp-cli/gateway/<profile>.sqlite` under `%LOCALAPPDATA%` on Windows or `$XDG_STATE_HOME` (`~/.local/state`) elsewhere. The `inbox` and `interaction` commands and their MCP tools read it, so keep the daemon running for the same profile while you use them. Rows older than `--retention-days` (7) are deleted, and `--jsonl <path>` also appends every event to a file. `inbox status` shows whether the daemon is connected; a daemon that has written nothing for 90 seconds, for example because it was killed, shows as stopped.

Both reconnect on their own, resuming the session where Discord allows, and stop with an error when reconnecting cannot help, such as for a rejected token. A bot identifies with the guilds, guild message, DM and reaction intents and message content, or with `--intents`. Message content is privileged: switch on Message Content Intent in the Developer Portal, or pass intents without it. A user profile connects the way the official client does, which is part of why it is fragile and not recommended (see [Profiles](#profiles)).

The interaction commands exist only for user profiles, which are not recommended (see [Profiles](#profiles)). They click a button (`interaction click`), choose in a select menu (`interaction select`) run a slash command (`interaction command`), with files for its attachment options, and run a command from the Apps menu of a user or message (`interaction context-menu`), on a bot's message or in a channel. `interaction autocomplete` asks a bot for the choices it suggests for an option being typed, and `interaction submit-modal` fills in and submits the modal a bot last opened in a channel. Discord ties an interaction to a Gateway session, so they refuse to send unless the daemon is connected.

## Profiles

The profile is chosen in this order:

1. `--token <token>`, a bot token unless `--token-type` is `user` (a user token), `webhook` (a webhook URL) or `oauth` (an OAuth2 access token). The token stays in shell history and is visible in process lists, so prefer the options below.
2. `--token-env <NAME>`, an environment variable that holds the token.
3. `--profile <name>`, a profile from the config file.
4. The `DISCORD_BOT_TOKEN` environment variable.
5. `defaultProfile` in the config file.

The config file is `$DISCORD_MCP_CLI_CONFIG`, or `discord-mcp-cli/config.jsonc` under `$XDG_CONFIG_HOME` (`~/.config`) or `%APPDATA%` on Windows. Pass `--config` to use another file.

```jsonc
{
  "defaultProfile": "bot-main",
  "profiles": {
    "bot-main": { "type": "bot", "token": { "env": "DISCORD_BOT_TOKEN" } },
    "hook-notify": { "type": "webhook", "url": { "env": "DISCORD_WEBHOOK_URL" } }
  }
}
```

A token can also be written inline (`"token": "..."`). Outside Windows, the file must then be mode 600.

An `oauth` profile holds an OAuth2 access token and sends it as `Authorization: Bearer`. It acts for the user who authorized the token, within the scopes granted, and has the commands of the `oauth2` toolset, such as `oauth member` and `oauth role-connection`, plus `user me`, `guild list` and `connection list`. Access tokens expire, usually after a week, and the profile does not refresh them: `doctor` shows the expiry, and a new token replaces the old one. An `oauth` profile cannot connect to the Gateway.

`"allowedGuilds"` and `"allowedChannels"` list the guild and channel IDs that may be reached. With either set, `rest` checks the path before sending it: `/guilds/{id}`, `/channels/{id}`, `/webhooks/{id}` and `/invites/{code}` paths must point inside the lists, and other paths are refused. A channel also allows its threads, and a category allows its channels. Webhook profiles are not checked. The MCP server reads the same lists.

`"allowedMentions"` lists the mention types, `users`, `roles` and `everyone`, that messages sent by the commands and by `rest` may ping, whatever their content says; `[]` pings nobody. Unset, mentions are left to Discord. The MCP server reads it too, and `serve --allowed-mentions` overrides it there; the [MCP README](https://github.com/otnc/discord-mcp-cli/tree/main/packages/mcp#settings) says which messages it covers.

> [!CAUTION]
> User profiles (`"type": "user"`) automate a personal account (a "selfbot"), which breaks Discord's Terms of Service and can get the account banned. **They are not recommended** and are unstable, since they rely on Discord's unofficial client API; they work only as a byproduct of the bot implementation. They stay disabled until you set `"acceptUserTokenRisk": true` in the config or pass `--accept-user-token-risk`, and you use them entirely at your own risk. Use a bot account instead.

See the [discord-mcp-cli repository](https://github.com/otnc/discord-mcp-cli#readme) for details.

## License

Licensed under either of [Apache License, Version 2.0](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-APACHE) or [MIT License](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-MIT) at your option.
