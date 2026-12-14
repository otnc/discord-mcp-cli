# discord-mcp on Cloudflare Workers

A minimal Worker that serves the discord-mcp tools over Streamable HTTP with [`createDiscordMcpApp`](../../packages/mcp#library). Copy this folder to start your own.

## Run it locally

```sh
npm install
cp .dev.vars.example .dev.vars   # then fill in the two values
npm run types
npm run dev
```

The MCP endpoint is `http://localhost:8787/mcp`. Clients must send `Authorization: Bearer <DISCORD_MCP_HTTP_TOKEN>`. `/health` answers without a token.

## Deploy

```sh
npx wrangler secret put DISCORD_MCP_HTTP_TOKEN
npx wrangler secret put DISCORD_BOT_TOKEN
npm run deploy
```

Set the secrets before the first deploy. The Worker checks its settings when it starts, so a missing `DISCORD_MCP_HTTP_TOKEN` makes the deploy or the first request fail with a message naming it. Generate the token with `openssl rand -hex 32` or similar.

Other settings, such as `DISCORD_TOOLSETS`, `DISCORD_MCP_READ_ONLY` or `DISCORD_MCP_ALLOWED_GUILDS`, go in `vars` in `wrangler.jsonc`. They are listed in the [server settings](../../packages/mcp#settings). Set `DISCORD_MCP_ALLOWED_HOSTS` to the Worker's hostname so requests naming any other `Host` are refused.

## Limits

- Only REST tools work here. There is no Gateway connection, and `DISCORD_MCP_AUDIT_LOG` is refused because it writes a local file. Pass an `audit` callback to `createDiscordMcpApp` to record calls instead, and `authorize` to replace the bearer token with your own sign-in; see the [library options](../../packages/mcp#library).
- Rate limits are tracked per isolate in memory, so two isolates do not know about each other's requests. Discord's 429 responses are still honored.
- No `nodejs_compat` flag is needed.
- A user token on a Cloudflare IP looks nothing like the official client, and automating a user account breaks Discord's Terms of Service. Use a bot token here.
