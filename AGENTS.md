# AGENTS.md

Instructions for agents (Claude Code and others) working with this repository. Talk to the owner **in Russian**; code, identifiers, docs and commits are in English.

## What this is

A personal project: an [Apify](https://docs.apify.com) Actor that reads the outage page of the Belgrade water utility (BVK, bvk.rs) and posts it to a Telegram chat. The bot is live.

- [docs/architecture.md](docs/architecture.md) — data flow, output format, storage, deployment, known limits. Read it before changing the parser, the message or the run order.
- [docs/data-model.md](docs/data-model.md) — the archive in Firestore: collections, fields, how outages are derived
- [README.md](README.md) — setup, environment variables, running locally

## Structure

- `src/main.ts` — entry point: fetch, parse, archive, send
- `src/fetch-page.ts` — downloads the page
- `src/parse-page.ts` — HTML to structured outages; no network, no environment
- `src/telegram-message.ts` — outages to Telegram HTML; no network, no environment
- `src/telegram.ts` — sends the message
- `src/archive/` — the archive: page to snapshot, snapshot to outages (pure), `store.ts` writes to Firestore
- `src/import-telegram.ts` — loads past outages from a Telegram chat export
- `src/config/` — environment variables, validated with zod
- `examples/` — a saved real page, used as a test fixture; do not reformat or edit it

## Commands

```bash
npm ci
npm run lint          # ESLint
npm run format        # Prettier (format:check only checks)
npm run typecheck
npm test              # all tests (tsx --test)
npm run build         # compile to dist/, as the Docker image does
```

Before a commit: `npm run lint && npm run format:check && npm run typecheck && npm test`.

## Hard rules

- **Never post to the real Telegram chat while developing.** Any local run needs `TELEGRAM_DRY_RUN=true`. Tests replace `axios.post` and never use the network.
- Do not deploy (`apify push`) or merge to `main` unless the owner says so. A merge to `main` is a deployment: Apify builds it by itself. Check there that the build succeeded.
- The message text and format are what subscribers see. Change them only when the task asks for it, and say so in the pull request.
- Secrets (the bot token, the Firestore key) live only in the Actor's environment variables on Apify and in a local `.env`. Never put them in the repository, a chat or logs. The repository is public.
- Never commit a chat export. Do not write to the production archive without the owner's explicit decision; a local run without `FIREBASE_SERVICE_ACCOUNT` does not touch it.
- Do not delete Apify datasets or runs: they may hold the only structured copy of past outages.
- Be gentle with bvk.rs: one page per run. For parser work use `examples/`, not the live site.

## Code conventions

- TypeScript, strict mode, ES modules: relative imports end in `.js`. No `any`.
- Validate everything from outside (environment, future APIs) with zod in `src/config/` or next to the client that reads it.
- Keep parsing and formatting pure; network calls stay in `fetch-page.ts`, `telegram.ts` and `archive/store.ts`.
- BVK writes in Serbian Cyrillic. Keep source text as it is; do not transliterate it in the parser.
- Outage dates are calendar dates stored as UTC midnight: read them with `getUTC*`.
- Escape everything from the page before it goes into the Telegram message (`escapeHtml`).
- Every parser or message change comes with a test. If the page layout changes, save the new page to `examples/` and test against it.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/): `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`.
- When behaviour described in `docs/architecture.md` changes, update it in the same pull request.
- `npm install` in the Docker image skips dev dependencies, so do not add install hooks (`prepare`, `postinstall`) that need them.
