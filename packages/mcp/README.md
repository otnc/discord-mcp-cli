# @djsk/discord-mcp

> MCP server for Discord operations, with bot, webhook and OAuth2 auth.

[![npm](https://img.shields.io/npm/v/@djsk/discord-mcp)](https://www.npmjs.com/package/@djsk/discord-mcp)
[![npm downloads](https://img.shields.io/npm/dm/@djsk/discord-mcp)](https://www.npmjs.com/package/@djsk/discord-mcp)
[![Node.js](https://img.shields.io/node/v/@djsk/discord-mcp)](https://www.npmjs.com/package/@djsk/discord-mcp)
[![Build](https://img.shields.io/github/actions/workflow/status/otnc/discord-mcp-cli/ci.yml?branch=main&label=build)](https://github.com/otnc/discord-mcp-cli/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/otnc/discord-mcp-cli)](https://github.com/otnc/discord-mcp-cli/stargazers)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue)](https://github.com/otnc/discord-mcp-cli#license)
[![技術者倫理|遵守済み](https://gijutsusharin.li/badge.svg)](https://gijutsusharin.li)

## Usage

Add the server to your MCP client. For Claude Code:

```sh
claude mcp add discord --env DISCORD_BOT_TOKEN=... -- npx -y @djsk/discord-mcp
```

For clients configured with JSON:

```json
{
  "mcpServers": {
    "discord": {
      "command": "npx",
      "args": ["-y", "@djsk/discord-mcp"],
      "env": { "DISCORD_PROFILE": "bot-main" }
    }
  }
}
```

`discord-cli mcp print-config --client <claude-code|claude-desktop|cursor|vscode|codex>` from [`@djsk/discord-cli`](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli) prints these snippets with your settings filled in. With the CLI installed, `discord-cli serve` starts the same server and takes the settings as options.

The server reads the same config file and profiles as [`@djsk/discord-cli`](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#profiles). Every tool also takes an optional `profile` argument to run with another profile from the config.

### Streamable HTTP

To share one server between clients or run it on another machine, start it with `--http`:

```sh
DISCORD_MCP_HTTP_TOKEN="$(openssl rand -hex 32)" DISCORD_PROFILE=bot-main npx -y @djsk/discord-mcp --http --port 3000
```

The endpoint is `http://127.0.0.1:3000/mcp`, stateless, and clients must send `Authorization: Bearer <DISCORD_MCP_HTTP_TOKEN>`. `/health` answers without a token. The server binds to `127.0.0.1` and checks the `Host` and `Origin` headers against DNS rebinding. `--host 0.0.0.0` makes it reachable from other machines; put a TLS proxy in front of it, since the token would otherwise travel in plain text. Then pass `--allowed-hosts` with the comma-separated hostnames clients use, such as `--allowed-hosts mcp.example.com`, so requests naming any other `Host` are refused. Without it, the server warns at startup and accepts any `Host`.

### Library

`createDiscordMcpApp` builds the same Streamable HTTP server as a [Hono](https://hono.dev) app, for hosts that call `fetch`. It reads everything from the `env` it is given and needs no Node APIs or files, so it runs on Cloudflare Workers without `nodejs_compat`.

```ts
import { env } from 'cloudflare:workers'
import { createDiscordMcpApp } from '@djsk/discord-mcp'

export default createDiscordMcpApp({ env })
```

Behind a handler that has already signed the user in and passes the user on in a header, pass `authorize` and `audit`:

```ts
export default createDiscordMcpApp({
  env,
  authorize: async (request) => {
    const user = request.headers.get('x-user-id')
    return user === null ? null : { subject: user }
  },
  audit: (entry) => console.log(JSON.stringify(entry)),
})
```

On Vercel, pass `process.env`. The [`examples`](https://github.com/otnc/discord-mcp-cli/tree/main/examples) folder has a project for each.

- `env` holds the [settings](#settings) and the variables profiles read credentials from. `DISCORD_MCP_HTTP_TOKEN` is required unless `authorize` is given; `DISCORD_BOT_TOKEN` selects a bot profile. Values that are not strings, such as Worker bindings, are ignored.
- `config` is optional JSONC text in the [config file format](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#profiles), for webhook or other named profiles. Point its credentials at `env` with `{ "env": "NAME" }`.
- `authorize` is optional and replaces the `DISCORD_MCP_HTTP_TOKEN` check, such as when the app sits behind an OAuth provider like `@cloudflare/workers-oauth-provider` that has already signed the user in. It gets each `/mcp` request and returns `{ subject }` naming the caller, or `null` to answer 401. The body has already been read by then, so it should look at headers only. A header such as `x-user-id` in the example below can be trusted only when the handler in front sets it on every request it forwards, replacing any value the client sent.
- `audit` is optional and gets the [audit log](#settings) entries as objects, with `time` and, when `authorize` named the caller, `subject`. Pass `(entry) => console.log(JSON.stringify(entry))` to keep them in Workers Logs. If it throws, the call still returns its result and the error is reported through `console.warn`.
- It throws when a setting is invalid, when neither `DISCORD_MCP_HTTP_TOKEN` nor `authorize` is given, or when `DISCORD_MCP_AUDIT_LOG` is set, since that names a local file; pass `audit` instead.
- The `Host` header is checked only against `DISCORD_MCP_ALLOWED_HOSTS`.
- Only REST tools are served, and rate limits are tracked in memory per isolate or instance. The `inbox` and `interactions` toolsets read a local file the Gateway daemon writes, so they are left out with a warning.

## Settings

Set these in the `env` of the MCP client config.

| Variable | Effect |
| --- | --- |
| `DISCORD_PROFILE` | Profile used when a tool call names none. Without it, `DISCORD_BOT_TOKEN` and then `defaultProfile` in the config are used. |
| `DISCORD_MCP_ALLOWED_PROFILES` | Comma-separated config profiles a tool call may name. With one name, tools take no `profile` argument and always use it. Unset allows every profile in the config. |
| `DISCORD_MCP_CLI_CONFIG` | Path of the config file. |
| `DISCORD_TOOLSETS` | Comma-separated toolsets to expose, or `all`. Defaults to `default`. |
| `DISCORD_MCP_TOOLS` | Comma-separated tool names. Of the tools the other settings select, only these are exposed. |
| `DISCORD_MCP_DISABLED_TOOLS` | Comma-separated tool names that are never exposed, `discord_rest` included. |
| `DISCORD_MCP_READ_ONLY` | `1` exposes only tools that change nothing. |
| `DISCORD_MCP_ENABLE_REST` | `1` exposes `discord_rest`, which sends any request. It stays hidden in read-only mode. |
| `DISCORD_MCP_ALLOWED_GUILDS` | Comma-separated guild IDs that tools may act on. Overrides `allowedGuilds` in the config. |
| `DISCORD_MCP_ALLOWED_CHANNELS` | Comma-separated channel IDs that tools may act on. A channel also allows its threads, and a category allows its channels. Overrides `allowedChannels` in the config. |
| `DISCORD_MCP_FIXED_ARGUMENTS` | A JSON object of argument values the server sets, such as `{"guild_id":"123456789012345678"}`. Tools that take those arguments no longer show them, and every call uses the fixed values. |
| `DISCORD_MCP_ALLOWED_MENTIONS` | Comma-separated mention types that the messages tools send may ping: `users`, `roles` or `everyone`, or `none`. Unset leaves mentions to Discord. Overrides `allowedMentions` in the config. |
| `DISCORD_MCP_CONFIRM` | How a person confirms destructive calls: `elicit`, `flag` or `off`. Defaults to `elicit` over HTTP and `off` over stdio. |
| `DISCORD_MCP_CONFIRM_WRITES` | `1` confirms write calls too, not only destructive ones. |
| `DISCORD_MCP_AUDIT_LOG` | Path of a JSON Lines file that records every call of a write or destructive tool. |
| `DISCORD_MCP_AUDIT_READS` | `1` records the calls of read tools in the audit log too. |
| `DISCORD_MCP_HTTP_TOKEN` | Bearer token for `--http`, at least 32 characters. Required in HTTP mode. |
| `DISCORD_MCP_ALLOWED_HOSTS` | Comma-separated hostnames the HTTP server accepts in the `Host` header, without ports. `--allowed-hosts` overrides it. |
| `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK` | `1` allows user profiles, like `acceptUserTokenRisk` in the config. |

Flags accept `1`, `true`, `0`, `false` or an empty value. Any other value stops the server, so a typo does not silently turn a safety switch off.

`DISCORD_MCP_TOOLS` and `DISCORD_MCP_DISABLED_TOOLS` choose single tools when a toolset is too coarse, such as `DISCORD_MCP_TOOLS=discord_send_message,discord_get_messages` to offer sending and reading without deleting or pinning. `DISCORD_MCP_TOOLS` only narrows what `DISCORD_TOOLSETS`, `DISCORD_MCP_ENABLE_REST` and `DISCORD_MCP_READ_ONLY` select, so a tool that a later release adds to a toolset stays hidden until it is listed; a listed tool that the other settings leave out is reported on stderr at startup. A name that no tool has stops the server. [`docs/tools.md`](https://github.com/otnc/discord-mcp-cli/blob/main/docs/tools.md) lists the tool names.

The allowlists can also be set as `"allowedGuilds"` and `"allowedChannels"` arrays in the config file, which `discord-cli rest` reads too; each variable that is set replaces the matching config list. With an allowlist set, a bot, user or OAuth2 call whose `guild_id`, `channel_id`, `thread_id`, `webhook_id`, invite `code` or `webhook_channel_id` (the channel `discord_follow_channel` publishes into) points outside it is refused before it reaches Discord. The server looks up a channel's guild and parents once and remembers them. With only a guild allowlist, DM channels are refused. With a channel allowlist, `discord_search_messages` needs `channel_ids` within the list, and the raw search route is refused. `discord_rest` is then limited to `/guilds/{id}`, `/channels/{id}`, `/webhooks/{id}` and `/invites/{code}` paths. Tools that name no guild or channel, such as `discord_list_guilds`, are not restricted. Webhook profiles are not checked, since a webhook only reaches its own channel.

`DISCORD_MCP_FIXED_ARGUMENTS` suits a server meant for one guild or channel. With `{"guild_id":"123456789012345678"}`, the model is never asked for the guild ID: `guild_id` is left out of the schema of every tool that has it, and the server fills it in before the allowlist checks the call, replacing any value the model sends anyway. That includes tools where the argument is optional and changes what the call does, such as `discord_create_command`, which then always creates guild commands. A value that a tool would refuse, such as an ID that is not a snowflake, stops the server, and an argument that none of the exposed tools takes is reported on stderr. It does not restrict tools that name no guild, so pair it with `DISCORD_MCP_ALLOWED_GUILDS` to keep calls in the guild. `discord_rest` takes a path and no `guild_id`, so it is not affected.

`DISCORD_MCP_ALLOWED_MENTIONS`, or an `"allowedMentions"` array in the config file, limits who the messages the server sends can ping, whatever their content says. It applies to every profile and to `discord_rest`: channel, DM, webhook and lobby messages, their edits, the first message of a forum post and message responses to interactions are sent with an `allowed_mentions` that parses only the listed types, and an `allowed_mentions` that a call sends itself keeps only what those types cover. The tools that send or edit messages take `allowed_mentions`, so a call can send quietly, such as a reply that does not ping its author, but never ping more than the setting allows. A reply pings the author of the replied message only when `users` is listed. For example, `users` lets a message ping the people it mentions but not `@everyone`, `@here` or roles, so a model that a prompt injection steers cannot ping the whole server even when the bot has the Mention Everyone permission. Unset, Discord pings everything the content mentions that the bot is allowed to.

With `DISCORD_MCP_CONFIRM=elicit`, the server asks the person through the MCP client before a destructive call, naming the tool and its arguments, and sends nothing unless they agree. `discord_rest` asks for every method except `GET`. Over HTTP the server is stateless, so only clients that speak protocol revision 2026-07-28 can be asked; with older clients those calls are refused. `flag` adds a `confirm` argument to those tools instead, and refuses calls without `confirm: true`, so the model has to ask and the person sees the argument when they approve the call. Over stdio, clients usually ask before every tool call themselves, so the default is `off`. Tools that spend money or redeem a gift always ask, whatever the mode. A call that is not confirmed is recorded in the audit log as an error.

The audit log gets one line per write or destructive call, refused calls included, and per read call with `DISCORD_MCP_AUDIT_READS=1`: the time, tool, profile name and type, arguments, and whether it succeeded, with the error message if not. Arguments can include message content, so a new file is created readable by its owner only. Profile credentials are never written, arguments that hold a token or secret are written as `[redacted]`, and uploaded files as their type and size. If the file cannot be written, the server reports it on stderr and the call still returns its result.

## Tools

The server exposes the tools of the enabled toolsets that work with the type of its default profile. Without `DISCORD_TOOLSETS`, that is the `default` toolset: reading users, guilds, channels, roles, members and messages, sending, editing and deleting messages, reactions, pins and threads, and, for webhook profiles, the webhook's own messages. Add other toolsets with `DISCORD_TOOLSETS`, such as `DISCORD_TOOLSETS=default,moderation`, or `all` for every toolset. [`docs/tools.md`](https://github.com/otnc/discord-mcp-cli/blob/main/docs/tools.md) lists every toolset and tool, with the profiles it works with and whether it reads, writes or destroys.

`discord_rest`, which sends any request, is not in a toolset: set `DISCORD_MCP_ENABLE_REST=1` to offer it. It works with every profile type and counts as destructive.

The member tools and `discord_list_active_threads` have not been tried with a user token yet. Discord may refuse them for a user account, since the official client gets members over the Gateway.

Tools for user profiles only send routes of Discord's own client that its OpenAPI spec leaves out. So do a few tools that work with a bot profile too: `discord_get_dm_channel`, the forum tag tools, `discord_filter_members`, `discord_get_member_verification`, `discord_edit_member_verification` and the application asset tools. Automating a user account breaks Discord's Terms of Service, so user profiles are not recommended; see the warning at the end of this README. They follow the unofficial [Userdoccers](https://docs.discord.food/) documentation and may break when Discord changes its client. Only some of them have been tried against the live API, mostly ones that read; [`docs/coverage.md`](../../docs/coverage.md#client-api) lists these routes, dates the ones that have, and lists the client routes left out on purpose. `discord_get_member_verification` needs no guild feature such as Community.

Tools marked confirmed ask a person before sending anything. The server asks through MCP elicitation, so these tools only work in clients that support it; anywhere else they fail without a request. `discord-cli` asks on the terminal, or needs `--yes` when it is not run interactively. Buying things is not supported yet.

Some actions of a user account need multi-factor authentication when the account has it, such as logging out sessions, or editing a guild that requires it of its moderators. When Discord asks, the server asks the person through MCP elicitation for a code from their authenticator app or a backup code, naming the call, then sends the code to Discord and retries the call once. Typing the code also confirms the call, so a call that is confirmed is not asked about twice. Discord's verification lasts five minutes, and calls from the same caller in that time are not asked again; over HTTP with an `authorize` step, each subject verifies on its own. The code is only taken from the person, never from the model, and clients without elicitation get Discord's error. Accounts that offer only SMS or a security key cannot verify here; do those actions in the official client.

The settings tools read and write the client's protobuf settings as protobuf JSON, with enum values such as `THEME_DARK`, using [`discord-protos`](https://github.com/discord-userdoccers/discord-protos). `discord_edit_settings` reads the current settings first and sends each changed top-level field whole, since Discord resets the parts of a field a request leaves out. It also sends the data version it read, so an edit made elsewhere in the meantime is not overwritten.

The `inbox` and `interactions` tools need [`discord-cli gateway`](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#gateway) running for the same profile on the same machine. It stays connected to the Gateway and stores what the account receives in a SQLite file per profile, which these tools read. `discord_inbox_messages` returns messages with edits applied, oldest first; `to_me` keeps DMs, mentions of the account and replies to it. Each read returns a `cursor`, and passing it back as `after` returns only what arrived since. The interaction tools send what clicking a button, choosing in a select menu or running a slash command sends from the client, naming the daemon's Gateway session as Discord requires, and wait up to 10 seconds for it to report whether the interaction succeeded. The bot's reply then arrives as a message.

Webhook listings leave out tokens and URLs. `discord_create_webhook` returns the new URL, which works as a credential.

`discord_create_emoji`, `discord_create_sticker` and the other tools that upload an image take it as a data URI, such as `data:image/png;base64,...`; `discord-cli` also takes a file path for them. AutoMod triggers and actions are given as JSON objects in the form the Discord API defines.

### Long messages

`discord_send_message` and `discord_execute_webhook` accept up to 20000 characters and send content over 2000 characters as several messages, split at line breaks with code blocks kept intact.

> [!CAUTION]
> User profiles (`"type": "user"`) automate a personal account (a "selfbot"), which breaks Discord's Terms of Service and can get the account banned. **They are not recommended** and are unstable, since they rely on Discord's unofficial client API; they work only as a byproduct of the bot implementation. They stay disabled until you set `"acceptUserTokenRisk": true` in the config or `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1`, and you use them entirely at your own risk. Use a bot account instead.

See the [discord-mcp-cli repository](https://github.com/otnc/discord-mcp-cli#readme) for details.

## License

Licensed under either of [Apache License, Version 2.0](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-APACHE) or [MIT License](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-MIT) at your option.
