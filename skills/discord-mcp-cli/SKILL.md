---
name: discord-mcp-cli
description: Operate Discord through the discord-mcp MCP server or the discord-cli command, with bot or webhook profiles. Use when reading or sending Discord messages, managing threads, pins, members, roles, channels, invites, events, webhooks, emojis, stickers, AutoMod rules or voice, reading the audit log, moderating a guild, or setting up either tool.
---

# discord-mcp-cli

Two tools share one core and one config file:

- `discord-mcp`, an MCP server. Its tools are named `discord_*`.
- `discord-cli`, a command line tool. Every MCP tool is also a command named by a noun and a verb, such as `discord-cli message send` for `discord_send_message`, and `discord-cli rest METHOD PATH` sends any request.

This skill covers how to choose between them and use them safely. Run `discord-cli --help` or list the MCP tools for the exact arguments. Do not rely on memory of either.

## Choose the tool

- Use the MCP tools for interactive work: reading a conversation, replying, or looking up members.
- Use `discord-cli` in scripts. Pass `--json` to a tool command to get the full result as JSON; without it, the output is a short summary for people.
- Use `discord-cli rest` for one-off requests no tool covers. It prints the response as JSON.
- Use `discord_rest` only when it is exposed (`DISCORD_MCP_ENABLE_REST=1`) and no curated tool fits.

## Profiles

A profile is a bot token, a webhook URL or an OAuth2 access token, named in the config file. User tokens can be named too, but user profiles are not recommended (see Safety rules). Every MCP tool takes an optional `profile` argument. For the CLI, use `--profile` or `-p`.

| Profile | Can do | Cannot do |
| --- | --- | --- |
| bot | Act in guilds it was added to, and DM users who share a guild | See message content in others' messages without the Message Content intent; list members without the Server Members intent |
| user | What the account itself can do | Be used within Discord's rules: automating a user account breaks the Terms of Service and can get it banned; member tools may be refused, and many actions trigger CAPTCHAs |
| webhook | Send to its channel, and get, edit or delete its own messages | Read history, react, or do anything else |
| oauth | Read what the user who authorized the OAuth2 access token granted in its scopes, and set their role connection | Act in guilds or send messages; connect to the Gateway |

The server only exposes tools that work with its default profile type. If a tool is missing, the profile type is the first thing to check.

## Safety rules

- Do not ask for or print tokens. They live in the config file or environment, never in tool arguments.
- User profiles automate a personal account, which breaks Discord's Terms of Service and can get it banned. They stay disabled until the user opts in with `acceptUserTokenRisk` or `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1`. Never enable this for the user, and do not suggest a user profile as a workaround when a bot profile cannot do something. But if the user explicitly asks to use a user profile, that is their decision: once they have opted in themselves, follow their instruction instead of switching them to a bot account.
- Friend requests, group DMs and joining guilds with `discord_accept_invite` are what Discord watches most for spam. Do them only when the user asked, one at a time.
- Billing, gift and quest tools that change something, such as `discord_redeem_gift_code` or `discord_cancel_subscription`, ask the person through the MCP client before anything is sent. A client that cannot show the question makes them fail. Do not look for another way to run them.
- A `CaptchaRequiredError` means Discord wants a human. Tell the user to do that action once in the official client. Do not try to solve or bypass the CAPTCHA.
- Tools marked destructive delete or ban, such as `discord_delete_message`, `discord_ban_member` and `discord_delete_channel`. Confirm the target with the user first, and pass `reason` so it shows in the guild audit log. When a tool has a `confirm` argument, the server requires `confirm: true`: set it only after the user agreed to that call.
- An error saying a guild or channel is outside the allowlist comes from `allowedGuilds` or `allowedChannels` in the config, or the server's `DISCORD_MCP_ALLOWED_GUILDS` or `DISCORD_MCP_ALLOWED_CHANNELS`. `discord-cli rest` obeys the config lists too. It is the operator's decision, so do not work around it with `discord_rest`.
- A mention that did not ping may be limited by `allowedMentions` in the config or `DISCORD_MCP_ALLOWED_MENTIONS`, which apply to `discord_rest` too. That is also the operator's decision.
- `DISCORD_MCP_READ_ONLY=1` hides every tool that changes something. If write tools are missing, read-only mode may be on.
- `discord-cli rest DELETE` and destructive tool commands such as `discord-cli message delete` ask for confirmation. Pass `--yes` only when the user asked for the deletion.

## Recipes

Read a conversation:

1. `discord_list_guilds`, then `discord_list_channels` with the guild, to find the channel ID.
2. `discord_get_messages` with `channel_id`. It returns up to 500 messages, newest first. Use `before` or `after` with a message ID to page further.

Find a message:

1. `discord_search_messages` with `guild_id` and `content`, and `author_ids` or `channel_ids` to narrow it. It returns `total_results` and up to 25 messages; page with `offset`.

Reply to a message:

1. Call `discord_send_message` with `channel_id`, `content` and `reply_to` set to the message ID. Content over 2000 characters is split into several messages automatically.

Forward a message to another channel:

1. Call `discord_forward_message` with the target as `channel_id`, and the original's `source_channel_id` and `message_id`. It keeps the attachments, embeds and link that copied text loses.

Post a file, such as a long review, a chart or a screenshot:

1. Call `discord_send_message` with `channel_id` and `files`, a list of up to 10 files. Give each a `filename` with its extension, and its contents as `text` (Markdown, CSV, code) or as a base64 data URI in `data` (images and other binary files). A long document reads better as a `.md` file than as content split into several messages.
2. To show an attached image in an embed, set the embed's `image.url` to `attachment://` and the file name, such as `attachment://chart.png`.

Send a quiet message, a poll or buttons:

1. `discord_send_message` takes `flags` by name: `SUPPRESS_NOTIFICATIONS` sends it without push or desktop notifications, and `SUPPRESS_EMBEDS` hides link previews. `poll` and `components` take the objects the Discord API defines.
2. To retry a send safely, give the same `nonce` with `enforce_nonce: true`; Discord returns the message already sent instead of sending it twice.

Start a discussion in a thread:

1. Call `discord_create_thread` with `channel_id`, `name` and `message_id`, to start the thread from that message.
2. Call `discord_send_message` with the thread ID as `channel_id`.

DM a user:

1. `discord_open_dm` with `user_id` returns a DM channel.
2. `discord_send_message` to that channel's `id`.

Time out a member (`moderation` toolset):

1. Call `discord_timeout_member` with `guild_id`, `user_id`, `minutes` and `reason`. Passing `minutes: 0` lifts the timeout.

Find who did something in a guild (`audit-log` toolset):

1. Call `discord_get_audit_log` with `guild_id`, and `action_type` or `user_id` to narrow it, such as `action_type: 72` for deleted messages. Entries name users by ID; the `users` list in the same result has their names.

Call a route no tool covers, from the command line:

```sh
discord-cli rest GET /guilds/123456789012345678/integrations --profile bot-main
```

## Setup

- `discord-cli setup` adds a profile to the config file. Let the user run it in their own terminal: it asks for the credential at a hidden prompt, and the token must not pass through you. Without a terminal it takes `--type`, `--profile` and `--token-env` and only records the variable name.
- `discord-cli doctor` checks the config file, the selected profile and the connection.
- `discord-cli mcp print-config --client <claude-code|claude-desktop|cursor|vscode|codex>` prints the snippet that adds the MCP server to a client. Pass `--toolsets`, `--read-only` and the allowlist options as needed. `discord-cli serve` takes the same options and starts the server itself.
- Toolsets beyond `default` are opt-in: `moderation`, `guild-admin`, `channels-admin`, `threads`, `message-extras`, `roles`, `webhooks-admin`, `invites`, `events`, `emoji-stickers`, `automod`, `voice-state`, `soundboard`, `stage`, `audit-log`, `guild-membership` and `join-requests`. Bot profiles also have `applications` (the application, its commands and emojis), `monetization` (entitlements and SKU subscriptions), `interaction-responses` (answering interactions the bot receives) and `social-sdk` (lobbies and provisional accounts of the Discord Social SDK). `oauth2` is for OAuth2 profiles: the token's authorization, the user's member object in a guild, their entitlements and their role connection; bot profiles get its authorization, public key and user info tools. User profiles, which are not recommended, also have `user-relationships`, `user-dms`, `user-profile`, `user-read-states`, `user-billing`, `user-gifts`, `user-quests`, `user-settings`, `user-saved-messages`, `user-connections`, `user-sessions` and `user-guild-owner` (creating, deleting and handing over guilds, the vanity invite, the 2FA requirement and Server Insights). They are enabled with `DISCORD_TOOLSETS`. docs/tools.md in the repository lists the tools of each.
- `inbox` and `interactions` read what `discord-cli gateway` receives, so they work only while that daemon runs for the same profile on the same machine. `inbox` reads received messages and events: `discord_inbox_messages` with `to_me` lists DMs, mentions and replies, and passing back its `cursor` as `after` returns only newer ones. `discord_gateway_status` says whether the daemon is connected. `interactions` is for user profiles: `discord_click_button`, `discord_choose_select_options` and `discord_run_slash_command` use a bot's components and commands, and report whether the interaction succeeded. When the bot answers with a modal, the result holds its components; `discord_submit_modal` fills it in by each input's custom_id. `discord_autocomplete_command` returns the choices a bot suggests for the option marked `focused: true`. The bot's reply arrives as a message in `discord_inbox_messages`.
