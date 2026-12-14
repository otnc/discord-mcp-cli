# discord-mcp on Vercel

A minimal Vercel project that serves the discord-mcp tools over Streamable HTTP with [`createDiscordMcpApp`](../../packages/mcp#library). Vercel detects the Hono app exported from `src/index.ts` and runs it as a Vercel Function. Copy this folder to start your own.

## Deploy

1. Create a project from this folder, with `npx vercel` or by importing the repository.
2. In the project's environment variables, set `DISCORD_MCP_HTTP_TOKEN` to a random token of at least 32 characters (`openssl rand -hex 32`) and `DISCORD_BOT_TOKEN` to the bot token. Mark both as sensitive.
3. Deploy with `npx vercel deploy --prod`.

The MCP endpoint is `https://<your-project>.vercel.app/mcp`. Clients must send `Authorization: Bearer <DISCORD_MCP_HTTP_TOKEN>`. `/health` answers without a token.

To run it locally, copy `.env.example` to `.env`, fill it in, and run `npx vercel dev`.

Other settings, such as `DISCORD_TOOLSETS`, `DISCORD_MCP_READ_ONLY` or `DISCORD_MCP_ALLOWED_GUILDS`, are environment variables too. They are listed in the [server settings](../../packages/mcp#settings). Set `DISCORD_MCP_ALLOWED_HOSTS` to the project's domains so requests naming any other `Host` are refused.

## Limits

- Only REST tools work here. There is no Gateway connection, and `DISCORD_MCP_AUDIT_LOG` is refused because it writes a local file. Pass an `audit` callback to `createDiscordMcpApp` to record calls instead, and `authorize` to replace the bearer token with your own sign-in; see the [library options](../../packages/mcp#library).
- Rate limits are tracked in memory per function instance, so instances do not know about each other's requests. Discord's 429 responses are still honored.
- A user token from a Vercel IP looks nothing like the official client, and automating a user account breaks Discord's Terms of Service. Use a bot token here.
