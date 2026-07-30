# Home Inventory

A local household inventory, driven entirely through an MCP server — no app UI, no typing. Add, update, and remove items by voice through Claude.

## Prerequisites

- Node.js 24+
- Podman, with a machine already initialized (`podman machine init`, once)

## Setup

```bash
podman machine start
podman compose up -d postgres
podman compose run --rm flyway
npm install
npm run build
```

Copy `.env.example` to `.env` and fill in your own values before running anything that talks to Postgres (tests, the MCP server).

## Development

```bash
npm run typecheck
npm test
npm run build
```

Tests run against the real containerized Postgres from `podman compose up -d postgres` — there's no mocked database. Test files run sequentially (see `vitest.config.ts`) because they share that one database.

## Registering with Claude Desktop

This app installs local MCP servers as packaged extensions (`.mcpb` files) rather than by hand-editing a config file — `manifest.json` in this repo's root is that extension's manifest (Anthropic's [MCPB spec](https://github.com/modelcontextprotocol/mcpb)). Packaging and installing is a one-time, manual step outside this repo:

1. `npm run build` so `dist/mcp/server.js` exists.
2. Install the packaging CLI (once): `npm install -g @anthropic-ai/mcpb`
3. Build a production-only copy of `node_modules` for the bundle, then restore your dev dependencies afterward so `npm test`/`npm run typecheck` keep working:
   ```bash
   npm install --omit=dev
   mcpb pack
   npm install
   ```
   This produces `home-inventory-mcp-server.mcpb` in the project root.
4. Open that `.mcpb` file with Claude Desktop (double-click it, or drag it into the app) to install it.
5. When prompted for configuration, enter your `.env`'s `PG*` values (Postgres password included — it's stored encrypted, not in plain text).
6. `add_item`, `update_item`, `remove_item`, and `find_items` should be available as tools, including in voice mode.

Postgres must be running (`podman compose up -d postgres`) whenever the MCP server is in use — Claude Desktop does not start it for you.

## Remote access via Streamable HTTP + Cloudflare Tunnel (optional)

The stdio/.mcpb path above is unaffected by this — it's a second, independent
way to reach the same 4 tools remotely, gated by Cloudflare Access.

### Run the containerized HTTP server locally

    podman machine start
    podman compose up -d postgres flyway app

This builds and starts `postgres`, runs `flyway` migrations, and builds/starts
`app` (the HTTP MCP server on port 3000). Verify locally before touching
Cloudflare at all:

    curl http://localhost:3300/health
    curl -s -X POST http://localhost:3300/mcp \
      -H 'content-type: application/json' \
      -H 'accept: application/json, text/event-stream' \
      -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find_items","arguments":{"name":"maple"}}}'

### One-time Cloudflare dashboard setup

`cloudflared` runs as a native connector on this machine (installed directly
through the Cloudflare Zero Trust dashboard's tunnel-creation flow, as a
background Windows service) rather than as a container — there's no
`cloudflared` service in `compose.yaml` and no `TUNNEL_TOKEN` in `.env`.
Everything below is manual, one-time setup in the Cloudflare dashboard:

1. **Add the public hostname**: on the tunnel's **Routes** tab (or the
   **+ Add route** button on its Overview page) → Add a public hostname →
   Subdomain `mcp-home-index`, Domain `ishaaniconsulting.ca` → Service Type
   `HTTP`, URL `localhost:3300` (the `app` container's published host
   port — the native connector reaches it over `localhost` since both run
   on this machine).
2. **Gate it with Access**: **Access → Applications → Add an application →
   Self-hosted** → domain `mcp-home-index.ishaaniconsulting.ca` → add a
   policy: Action `Allow`, rule `Emails` → your own email address only.
3. **Enable Managed OAuth**: on that same application, **Edit → Advanced
   settings tab → turn on Managed OAuth → Save**. A plain Access login wall
   only works for browsers (HTML login page + cookie) — MCP clients (like
   the Claude Android app) can't complete that. Managed OAuth makes the app
   a proper OAuth provider for MCP: a client without a token gets walked
   through a normal Access login (email + one-time PIN) and then stores an
   access token it attaches as `Authorization: Bearer` on every later call —
   the same mechanism used by other remote MCP connectors in Claude. No
   app-level auth code is involved; Cloudflare Access handles it all at the
   edge before anything reaches `app`.
4. **Allow claude.ai to register as a client**: still under that
   application's Advanced settings, find **Dynamic Client Registration**
   (a separate sub-toggle from Managed OAuth itself) and turn it on. Under
   **Allowed redirect URIs**, add:
   ```
   https://claude.ai/api/mcp/auth_callback
   https://claude.com/api/mcp/auth_callback
   ```
   Without this, Cloudflare has no way to trust claude.ai's OAuth callback
   and refuses to register it, surfacing as "Couldn't register with
   <app-name>'s sign-in service" when adding the connector. Leave "Allow
   localhost clients"/"Allow loopback clients" off — those are only for
   CLI tools like Claude Code, not claude.ai web/desktop/Android. Save.
5. In Claude, add `https://mcp-home-index.ishaaniconsulting.ca/mcp` as a
   custom remote MCP connector. This triggers the Access OAuth login once;
   it then syncs to every device signed into that Claude account, including
   Android — no separate per-device login.

The `app` container (and Postgres) must be running (`podman compose up -d
postgres flyway app`) whenever the tunnel is in use — the native connector
doesn't start them for you.

## Disaster Recovery

Backups of the Postgres database and `data/photos` are bundled into one archive and uploaded to Google Drive via `rclone`, on a rolling 7-day retention window.

### One-time setup (Windows host, before first use)

1. Install rclone: `winget install Rclone.Rclone`
2. Create the `secrets/` directory in the repo root — **do this before ever running `podman compose up -d backup` or `podman compose run --rm backup ...`**. If `secrets/rclone.conf` doesn't exist yet when Podman tries to bind-mount it, Podman silently creates an empty *directory* at that path instead, which then breaks rclone in a confusing way.
3. Run:
   ```
   rclone config --config .\secrets\rclone.conf config
   ```
   Choose `n` (new remote), name it `gdrive`, type `drive`, leave client ID/secret blank (uses rclone's shared default), and follow the browser OAuth prompt. `secrets/rclone.conf` is gitignored and never built into an image — it holds a Google OAuth refresh token.
4. Copy `.env.example` to `.env` if you haven't already (see Setup above), or if you already have an `.env` from before this section existed, add the three new lines yourself: `RCLONE_REMOTE`, `RCLONE_BACKUP_FOLDER`, `BACKUP_RETENTION_DAYS`. Set `RCLONE_REMOTE` to whatever you actually named the remote in step 3 (the default `gdrive` is just a suggestion — use `rclone listremotes` if you're not sure what you called it).
5. Build the backup image once: `podman build -f Dockerfile.backup -t home-index-backup:latest .` — and again any time `Dockerfile.backup` or the `scripts/` files change. This is a manual step because this project's Podman Compose setup (the Python `podman-compose` external provider) doesn't reliably build per-service images from a non-default Dockerfile name — `compose.yaml` references the pre-built `home-index-backup:latest` tag directly (`image:`, not `build:`) specifically to avoid that.

### Running backups

    podman compose up -d backup

Starts the `backup` service alongside the rest of the stack. It takes a backup immediately on start, then every 24 hours for as long as it keeps running — cadence tracks how often the container is actually up, not a guaranteed wall-clock schedule, since the Podman machine on a personal laptop isn't always on.

For an ad-hoc backup without waiting:

    podman compose run --rm backup /scripts/backup.sh

### Listing available backups

    podman compose run --rm backup rclone lsf "$RCLONE_REMOTE:$RCLONE_BACKUP_FOLDER"

### Restoring from a specific backup

    podman compose run --rm backup /scripts/restore.sh <exact-filename-from-lsf> --yes

This **replaces** the live database (all of `items`, plus Flyway's migration history) and **replaces** all contents of `data/photos` with what's in that one backup file. Omitting `--yes` prints a warning and exits without touching anything. If migrations have shipped since the backup was taken, run `podman compose run --rm flyway` afterward.

### Rotation

Every successful backup run deletes anything in the Drive folder older than `BACKUP_RETENTION_DAYS` (default 7) — a run that fails to upload never deletes anything, and the newest backup can never delete itself, so you're never left with zero backups. Google Drive moves rotated files to Trash rather than purging them immediately; they auto-empty after 30 days per Google's own policy.

## Tools

| Tool | Purpose |
|---|---|
| `add_item` | Add an item, or increment its quantity if the same name already exists at the same location |
| `update_item` | Change a resolved item's name, location, or quantity (identify it by name, optionally + location) |
| `remove_item` | Permanently delete a resolved item (identify it by name, optionally + location) |
| `find_items` | Answer "where is X" / "how many X do I have" — returns every matching item with its location and quantity |

None of the tools accept a photo — voice mode can't transmit image data. The `photo_path` column exists in the schema but nothing currently writes to it.
