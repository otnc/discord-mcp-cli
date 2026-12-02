# @djsk/discord-mcp

> MCP server for Discord operations, with bot, user and webhook auth.

> [!WARNING]
> This package is under early development. Only the stdio transport and a small default toolset exist so far.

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

The server reads the same config file and profiles as [`@djsk/discord-cli`](https://github.com/otnc/discord-mcp-cli/tree/main/packages/cli#profiles). Every tool also takes an optional `profile` argument to run with another profile from the config.

## Settings

Set these in the `env` of the MCP client config.

| Variable | Effect |
| --- | --- |
| `DISCORD_PROFILE` | Profile used when a tool call names none. Without it, `DISCORD_BOT_TOKEN` and then `defaultProfile` in the config are used. |
| `DISCORD_MCP_CLI_CONFIG` | Path of the config file. |
| `DISCORD_TOOLSETS` | Comma-separated toolsets to expose, or `all`. Defaults to `default`. |
| `DISCORD_MCP_READ_ONLY` | `1` exposes only tools that change nothing. |
| `DISCORD_MCP_ENABLE_REST` | `1` exposes `discord_rest`, which sends any request. It stays hidden in read-only mode. |
| `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK` | `1` allows user profiles, like `acceptUserTokenRisk` in the config. |

Flags accept `1`, `true`, `0`, `false` or an empty value. Any other value stops the server, so a typo does not silently turn a safety switch off.

## Tools

The server exposes the tools that work with the type of its default profile.

| Tool | Profiles | Kind |
| --- | --- | --- |
| `discord_get_current_user` | bot, user | read |
| `discord_get_user` | bot, user | read |
| `discord_list_guilds` | bot, user | read |
| `discord_open_dm` | bot, user | write |
| `discord_get_guild` | bot, user | read |
| `discord_list_channels` | bot, user | read |
| `discord_list_roles` | bot, user | read |
| `discord_get_member` | bot | read |
| `discord_list_members` | bot | read |
| `discord_search_members` | bot | read |
| `discord_list_active_threads` | bot | read |
| `discord_get_channel` | bot, user | read |
| `discord_create_thread` | bot, user | write |
| `discord_list_archived_threads` | bot, user | read |
| `discord_join_thread` | bot, user | write |
| `discord_get_pins` | bot, user | read |
| `discord_pin_message` | bot, user | write |
| `discord_unpin_message` | bot, user | write |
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

`discord_send_message` and `discord_execute_webhook` accept up to 20000 characters and send content over 2000 characters as several messages, split at line breaks with code blocks kept intact.

> [!CAUTION]
> Automating a user account breaks Discord's Terms of Service and can get the account banned. User profiles (`"type": "user"`) stay disabled until you set `"acceptUserTokenRisk": true` in the config or `DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1`. You use them at your own risk.

See the [discord-mcp-cli repository](https://github.com/otnc/discord-mcp-cli#readme) for details.

## License

Licensed under either of [Apache License, Version 2.0](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-APACHE) or [MIT License](https://github.com/otnc/discord-mcp-cli/blob/main/LICENSE-MIT) at your option.
