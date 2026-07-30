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
