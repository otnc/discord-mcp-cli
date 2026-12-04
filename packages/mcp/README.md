# @djsk/discord-mcp

> MCP server for Discord operations, with bot, user and webhook auth.

> [!WARNING]
> This package is under early development.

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

On Vercel, pass `process.env`. The [`examples`](https://github.com/otnc/discord-mcp-cli/tree/main/examples) folder has a project for each.

- `env` holds the [settings](#settings) and the variables profiles read credentials from. `DISCORD_MCP_HTTP_TOKEN` is required; `DISCORD_BOT_TOKEN` selects a bot profile. Values that are not strings, such as Worker bindings, are ignored.
- `config` is optional JSONC text in the [config file format](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#profiles), for webhook or other named profiles. Point its credentials at `env` with `{ "env": "NAME" }`.
- It throws when a setting is invalid, `DISCORD_MCP_HTTP_TOKEN` is missing, or `DISCORD_MCP_AUDIT_LOG` is set, since the audit log is a local file.
- The `Host` header is checked only against `DISCORD_MCP_ALLOWED_HOSTS`.
- Only REST tools are served, and rate limits are tracked in memory per isolate or instance. The `inbox` and `interactions` toolsets read a local file the Gateway daemon writes, so they are left out with a warning.

## Settings

Set these in the `env` of the MCP client config.

| Variable | Effect |
| --- | --- |
| `DISCORD_PROFILE` | Profile used when a tool call names none. Without it, `DISCORD_BOT_TOKEN` and then `defaultProfile` in the config are used. |
| `DISCORD_MCP_CLI_CONFIG` | Path of the config file. |
| `DISCORD_TOOLSETS` | Comma-separated toolsets to expose, or `all`. Defaults to `default`. |
| `DISCORD_MCP_READ_ONLY` | `1` exposes only tools that change nothing. |
| `DISCORD_MCP_ENABLE_REST` | `1` exposes `discord_rest`, which sends any request. It stays hidden in read-only mode. |
| `DISCORD_MCP_ALLOWED_GUILDS` | Comma-separated guild IDs that tools may act on. Overrides `allowedGuilds` in the config. |
| `DISCORD_MCP_ALLOWED_CHANNELS` | Comma-separated channel IDs that tools may act on. A channel also allows its threads, and a category allows its channels. Overrides `allowedChannels` in the config. |
| `DISCORD_MCP_CONFIRM` | How a person confirms destructive calls: `elicit`, `flag` or `off`. Defaults to `elicit` over HTTP and `off` over stdio. |
| `DISCORD_MCP_CONFIRM_WRITES` | `1` confirms write calls too, not only destructive ones. |
| `DISCORD_MCP_AUDIT_LOG` | Path of a JSON Lines file that records every call of a write or destructive tool. |
| `DISCORD_MCP_AUDIT_READS` | `1` records the calls of read tools in the audit log too. |
| `DISCORD_MCP_HTTP_TOKEN` | Bearer token for `--http`, at least 32 characters. Required in HTTP mode. |
| `DISCORD_MCP_ALLOWED_HOSTS` | Comma-separated hostnames the HTTP server accepts in the `Host` header, without ports. `--allowed-hosts` overrides it. |
| `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK` | `1` allows user profiles, like `acceptUserTokenRisk` in the config. |

Flags accept `1`, `true`, `0`, `false` or an empty value. Any other value stops the server, so a typo does not silently turn a safety switch off.

The allowlists can also be set as `"allowedGuilds"` and `"allowedChannels"` arrays in the config file, which `discord-cli rest` reads too; each variable that is set replaces the matching config list. With an allowlist set, a bot or user call whose `guild_id`, `channel_id`, `thread_id`, `webhook_id` or invite `code` points outside it is refused before it reaches Discord. The server looks up a channel's guild and parents once and remembers them. With only a guild allowlist, DM channels are refused. With a channel allowlist, `discord_search_messages` needs `channel_ids` within the list. `discord_rest` is then limited to `/guilds/{id}`, `/channels/{id}`, `/webhooks/{id}` and `/invites/{code}` paths. Tools that name no guild or channel, such as `discord_list_guilds`, are not restricted. Webhook profiles are not checked, since a webhook only reaches its own channel.

With `DISCORD_MCP_CONFIRM=elicit`, the server asks the person through the MCP client before a destructive call, naming the tool and its arguments, and sends nothing unless they agree. `discord_rest` asks for every method except `GET`. Over HTTP the server is stateless, so only clients that speak protocol revision 2026-07-28 can be asked; with older clients those calls are refused. `flag` adds a `confirm` argument to those tools instead, and refuses calls without `confirm: true`, so the model has to ask and the person sees the argument when they approve the call. Over stdio, clients usually ask before every tool call themselves, so the default is `off`. Tools that spend money or redeem a gift always ask, whatever the mode. A call that is not confirmed is recorded in the audit log as an error.

The audit log gets one line per write or destructive call, refused calls included, and per read call with `DISCORD_MCP_AUDIT_READS=1`: the time, tool, profile name and type, arguments, and whether it succeeded, with the error message if not. Arguments can include message content, so a new file is created readable by its owner only. Tokens are never written. If the file cannot be written, the server reports it on stderr and the call still returns its result.

## Tools

The server exposes the tools of the enabled toolsets that work with the type of its default profile. Without `DISCORD_TOOLSETS`, that is the `default` toolset:

| Tool | Profiles | Kind |
| --- | --- | --- |
| `discord_get_current_user` | bot, user | read |
| `discord_get_user` | bot, user | read |
| `discord_list_guilds` | bot, user | read |
| `discord_open_dm` | bot, user | write |
| `discord_get_guild` | bot, user | read |
| `discord_list_channels` | bot, user | read |
| `discord_list_roles` | bot, user | read |
| `discord_get_member` | bot, user | read |
| `discord_list_members` | bot, user | read |
| `discord_search_members` | bot, user | read |
| `discord_list_active_threads` | bot, user | read |
| `discord_get_channel` | bot, user | read |
| `discord_create_thread` | bot, user | write |
| `discord_list_archived_threads` | bot, user | read |
| `discord_join_thread` | bot, user | write |
| `discord_get_pins` | bot, user | read |
| `discord_pin_message` | bot, user | write |
| `discord_unpin_message` | bot, user | write |
| `discord_search_messages` | bot, user | read |
| `discord_get_messages` | bot, user | read |
| `discord_get_message` | bot, user | read |
| `discord_send_message` | bot, user | write |
| `discord_edit_message` | bot, user | write |
| `discord_delete_message` | bot, user | destructive |
| `discord_add_reaction` | bot, user | write |
| `discord_remove_reaction` | bot, user | write |
| `discord_get_reactions` | bot, user | read |
| `discord_get_webhook` | webhook | read |
| `discord_execute_webhook` | webhook | write |
| `discord_get_webhook_message` | webhook | read |
| `discord_edit_webhook_message` | webhook | write |
| `discord_delete_webhook_message` | webhook | destructive |
| `discord_rest` | bot, user, webhook | destructive, opt-in |

The member tools and `discord_list_active_threads` have not been tried with a user token yet. Discord may refuse them for a user account, since the official client gets members over the Gateway.

### Opt-in toolsets

Add these with `DISCORD_TOOLSETS`, such as `DISCORD_TOOLSETS=default,moderation`, or `all` for every toolset.

| Toolset | Tool | Profiles | Kind |
| --- | --- | --- | --- |
| `moderation` | `discord_timeout_member` | bot, user | write |
| `moderation` | `discord_kick_member` | bot, user | destructive |
| `moderation` | `discord_ban_member` | bot, user | destructive |
| `moderation` | `discord_unban_member` | bot, user | write |
| `moderation` | `discord_list_bans` | bot, user | read |
| `moderation` | `discord_bulk_delete_messages` | bot | destructive |
| `channels-admin` | `discord_create_channel` | bot, user | write |
| `channels-admin` | `discord_edit_channel` | bot, user | write |
| `channels-admin` | `discord_delete_channel` | bot, user | destructive |
| `channels-admin` | `discord_set_channel_permissions` | bot, user | write |
| `roles` | `discord_create_role` | bot, user | write |
| `roles` | `discord_edit_role` | bot, user | write |
| `roles` | `discord_delete_role` | bot, user | destructive |
| `roles` | `discord_add_member_role` | bot, user | write |
| `roles` | `discord_remove_member_role` | bot, user | write |
| `webhooks-admin` | `discord_list_webhooks` | bot, user | read |
| `webhooks-admin` | `discord_create_webhook` | bot, user | write |
| `webhooks-admin` | `discord_delete_webhook` | bot, user | destructive |
| `invites` | `discord_get_invite` | bot, user | read |
| `invites` | `discord_list_invites` | bot, user | read |
| `invites` | `discord_create_invite` | bot, user | write |
| `invites` | `discord_delete_invite` | bot, user | destructive |
| `events` | `discord_list_events` | bot, user | read |
| `events` | `discord_create_event` | bot, user | write |
| `events` | `discord_delete_event` | bot, user | destructive |
| `emoji-stickers` | `discord_list_emojis` | bot, user | read |
| `emoji-stickers` | `discord_create_emoji` | bot, user | write |
| `emoji-stickers` | `discord_edit_emoji` | bot, user | write |
| `emoji-stickers` | `discord_delete_emoji` | bot, user | destructive |
| `emoji-stickers` | `discord_list_stickers` | bot, user | read |
| `emoji-stickers` | `discord_create_sticker` | bot, user | write |
| `emoji-stickers` | `discord_edit_sticker` | bot, user | write |
| `emoji-stickers` | `discord_delete_sticker` | bot, user | destructive |
| `automod` | `discord_list_automod_rules` | bot, user | read |
| `automod` | `discord_get_automod_rule` | bot, user | read |
| `automod` | `discord_create_automod_rule` | bot, user | write |
| `automod` | `discord_edit_automod_rule` | bot, user | write |
| `automod` | `discord_delete_automod_rule` | bot, user | destructive |
| `voice-state` | `discord_get_voice_state` | bot, user | read |
| `voice-state` | `discord_edit_member_voice` | bot, user | write |
| `voice-state` | `discord_edit_stage_voice_state` | bot, user | write |
| `audit-log` | `discord_get_audit_log` | bot, user | read |
| `guild-membership` | `discord_accept_invite` | user | write |
| `guild-membership` | `discord_leave_guild` | bot, user | destructive |
| `guild-membership` | `discord_set_my_nickname` | bot, user | write |
| `guild-membership` | `discord_edit_guild_notifications` | user | write |
| `join-requests` | `discord_get_member_verification` | bot, user | read |
| `join-requests` | `discord_list_join_requests` | bot, user | read |
| `join-requests` | `discord_approve_join_request` | bot, user | write |
| `join-requests` | `discord_reject_join_request` | bot, user | write |
| `user-relationships` | `discord_list_relationships` | user | read |
| `user-relationships` | `discord_send_friend_request` | user | write |
| `user-relationships` | `discord_add_friend` | user | write |
| `user-relationships` | `discord_block_user` | user | write |
| `user-relationships` | `discord_set_friend_nickname` | user | write |
| `user-relationships` | `discord_remove_relationship` | user | destructive |
| `user-dms` | `discord_list_dms` | user | read |
| `user-dms` | `discord_create_group_dm` | user | write |
| `user-dms` | `discord_add_group_dm_recipient` | user | write |
| `user-dms` | `discord_remove_group_dm_recipient` | user | destructive |
| `user-dms` | `discord_accept_message_request` | user | write |
| `user-dms` | `discord_reject_message_request` | user | destructive |
| `user-dms` | `discord_search_dm_messages` | user | read |
| `user-profile` | `discord_get_user_profile` | user | read |
| `user-profile` | `discord_edit_profile` | user | write |
| `user-profile` | `discord_get_note` | user | read |
| `user-profile` | `discord_set_note` | user | write |
| `user-profile` | `discord_join_hypesquad` | user | write |
| `user-profile` | `discord_leave_hypesquad` | user | write |
| `user-read-states` | `discord_mark_read` | user | write |
| `user-billing` | `discord_list_subscriptions` | user | read |
| `user-billing` | `discord_cancel_subscription` | user | destructive, confirmed |
| `user-billing` | `discord_list_payment_sources` | user | read |
| `user-billing` | `discord_list_payments` | user | read |
| `user-billing` | `discord_list_boost_slots` | user | read |
| `user-billing` | `discord_boost_guild` | user | write, confirmed |
| `user-billing` | `discord_remove_guild_boost` | user | destructive, confirmed |
| `user-gifts` | `discord_list_giftable_entitlements` | user | read |
| `user-gifts` | `discord_list_gift_codes` | user | read |
| `user-gifts` | `discord_get_gift_code` | user | read |
| `user-gifts` | `discord_create_gift_code` | user | write, confirmed |
| `user-gifts` | `discord_revoke_gift_code` | user | destructive, confirmed |
| `user-gifts` | `discord_redeem_gift_code` | user | write, confirmed |
| `user-quests` | `discord_list_quests` | user | read |
| `user-quests` | `discord_accept_quest` | user | write, confirmed |
| `user-quests` | `discord_claim_quest_reward` | user | write, confirmed |
| `user-settings` | `discord_get_settings` | user | read |
| `user-settings` | `discord_edit_settings` | user | write |
| `user-saved-messages` | `discord_list_saved_messages` | user | read |
| `user-saved-messages` | `discord_save_message` | user | write |
| `user-saved-messages` | `discord_unsave_message` | user | write |
| `user-connections` | `discord_list_connections` | user | read |
| `user-connections` | `discord_edit_connection` | user | write |
| `user-connections` | `discord_remove_connection` | user | destructive |
| `user-sessions` | `discord_list_sessions` | user | read |
| `user-sessions` | `discord_log_out_sessions` | user | destructive |
| `inbox` | `discord_inbox_messages` | bot, user | read |
| `inbox` | `discord_inbox_events` | bot, user | read |
| `inbox` | `discord_gateway_status` | bot, user | read |
| `interactions` | `discord_click_button` | user | write |
| `interactions` | `discord_choose_select_options` | user | write |
| `interactions` | `discord_run_slash_command` | user | write |
| `interactions` | `discord_autocomplete_command` | user | write |
| `interactions` | `discord_submit_modal` | user | write |

Tools for user profiles only, and `discord_get_member_verification`, send routes of Discord's own client that its OpenAPI spec leaves out. They follow the unofficial [Userdoccers](https://docs.discord.food/) documentation, have not been tried against the live API, and may break when Discord changes its client. [`docs/coverage.md`](../../docs/coverage.md#client-api) lists these routes.

Tools marked confirmed ask a person before sending anything. The server asks through MCP elicitation, so these tools only work in clients that support it; anywhere else they fail without a request. `discord-cli` asks on the terminal, or needs `--yes` when it is not run interactively. Buying things is not supported yet.

The settings tools read and write the client's protobuf settings as protobuf JSON, with enum values such as `THEME_DARK`, using [`discord-protos`](https://github.com/discord-userdoccers/discord-protos). `discord_edit_settings` reads the current settings first and sends each changed top-level field whole, since Discord resets the parts of a field a request leaves out. It also sends the data version it read, so an edit made elsewhere in the meantime is not overwritten.

The `inbox` and `interactions` tools need [`discord-cli gateway`](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#gateway) running for the same profile on the same machine. It stays connected to the Gateway and stores what the account receives in a SQLite file per profile, which these tools read. `discord_inbox_messages` returns messages with edits applied, oldest first; `to_me` keeps DMs, mentions of the account and replies to it. Each read returns a `cursor`, and passing it back as `after` returns only what arrived since. The interaction tools send what clicking a button, choosing in a select menu or running a slash command sends from the client, naming the daemon's Gateway session as Discord requires, and wait up to 10 seconds for it to report whether the interaction succeeded. The bot's reply then arrives as a message.

Webhook listings leave out tokens and URLs. `discord_create_webhook` returns the new URL, which works as a credential.

`discord_create_emoji`, `discord_create_sticker` and the other tools that upload an image take it as a data URI, such as `data:image/png;base64,...`; `discord-cli` also takes a file path for them. AutoMod triggers and actions are given as JSON objects in the form the Discord API defines.

### Long messages

`discord_send_message` and `discord_execute_webhook` accept up to 20000 characters and send content over 2000 characters as several messages, split at line breaks with code blocks kept intact.

> [!CAUTION]
> Automating a user account breaks Discord's Terms of Service and can get the account banned. User profiles (`"type": "user"`) stay disabled until you set `"acceptUserTokenRisk": true` in the config or `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1`. You use them at your own risk.

See the [discord-mcp-cli repository](https://github.com/otnc/discord-mcp-cli#readme) for details.

## License

Licensed under either of [Apache License, Version 2.0](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-APACHE) or [MIT License](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-MIT) at your option.
