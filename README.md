# BVK Scraper

Typed Apify Actor that scrapes [Beogradski Voodovod i Kanalizacija](https://www.bvk.rs/kvarovi-na-mrezi/) outage announcements, normalizes the data, and forwards the results to a Telegram chat.

How it works inside, and what it does not do: [docs/architecture.md](docs/architecture.md). Instructions for AI agents: [AGENTS.md](AGENTS.md).

## Key capabilities

- Parse [Beogradski Voodovod i Kanalizacija](https://www.bvk.rs/kvarovi-na-mrezi/) HTML and emit structured outage records.
- Extract street-level addresses from bullet lists, generate Google Maps `https://www.google.com/maps/place/...` links, and avoid duplicating plain text when links are shown.
- Format HTML-safe Telegram messages with Serbian localization, trimming empty sections automatically.
- Keep every outage in a permanent Firestore archive, if it is set up: [docs/data-model.md](docs/data-model.md).
- Push results to the default dataset of each Apify run.

## Requirements

- Node.js 22 (the version used by the Docker image and CI).
- npm (ships with Node) for dependency management.
- [direnv](https://direnv.net/) (optional, recommended for auto-loading `.env`).

## Installation

```bash
npm install
```

## Local usage

1. **Prepare environment variables**

```bash
cp .env.example .env
```

Update the placeholders:

- `BVK_URL` – source page for outages (required; `.env.example` has the official BVK outage page).
- `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` – required whenever the page lists at least one outage, even in a dry run.
- `TELEGRAM_DRY_RUN` – optional toggle (`true`/`false`) to print the message instead of sending it (defaults to `false`). Set it to `true` for local runs, otherwise the message goes to the real chat.

2. **Enable automatic env loading with direnv (optional but handy)**

```bash
brew install direnv               # or use your package manager
echo 'eval "$(direnv hook zsh)"' >> ~/.zshrc
direnv allow
```

The committed `.envrc` uses `dotenv` so every time you `cd` into the repo, values from `.env` are exported automatically.

3. **Run the actor locally**

- Login into Apify (first time only):

  ```bash
  apify login
  ```

- Pull Actor:

  ```bash
  apify pull %ACTOR_ID%
  ```

- Run Apify runtime

  ```bash
  npx apify run
  ```

The actor fetches the configured URL, parses outages, sends the Telegram summary, and then pushes structured items to `storage/datasets/default`.

### Archive

Optional; without it the bot works as before and only logs that the archive is off.

1. In the [Firebase console](https://console.firebase.google.com) create a project, then a Firestore database in production mode (region `europe-west1`).
2. Project settings → Service accounts → Generate new private key.
3. Put the contents of the downloaded file in `FIREBASE_SERVICE_ACCOUNT` of the Actor on Apify, as a secret variable.

To load past outages, export the chat in Telegram Desktop (HTML, no media) and run:

```bash
npm run import:telegram -- path/to/messages.html --out outages.json   # only look
npm run import:telegram -- path/to/messages.html --save               # write to the archive
```

`--save` needs `FIREBASE_SERVICE_ACCOUNT` and can be repeated: it does not create duplicates. Message times are read as Belgrade time.

### Environment validation

- Environment variables are validated via [Zod v4](https://zod.dev) (`src/config/`).
- `BVK_URL` is required and must be a non-empty string; the actor exits immediately if it is missing.
- `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are checked only when there are outages to send, after the page has been fetched. If either is missing at that point, the run fails.
- `FIREBASE_SERVICE_ACCOUNT` may be empty; if set, it must be a valid JSON key, otherwise the run is marked as failed after the message is sent.
- `TELEGRAM_DRY_RUN` must be either `true` or `false`. When `true`, the actor logs the message but skips talking to the Telegram API.

## Testing

Unit tests use the Node.js test runner via `tsx`:

```bash
npm test
```

## Checks

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

CI runs the same checks and the build on every pull request, and Claude reviews it. Mention `@claude` in an issue or a pull request comment to ask it for something.

## Output structure

Each dataset item (`ParsePageResultItem`) contains:

- `date`: Outage date (`Date | null` in code, an ISO string in the dataset).
- `title`: Announcement heading (string, may be empty).
- `text`: The announcement text without the heading. Address lines are still in it; only the Telegram message leaves them out.
- `html`: Raw HTML snippet for reference.
- `addresses`: Array of `{ municipality, label, url }`, where `municipality` is one of the 17 Belgrade municipalities or `null`, and `url` is a Google Maps link derived from the label.

Telegram messages follow this shape:

```
Datum: DD.MM.YYYY
Naslov: …
Detalji: …            (only when non-address text is available)
Adrese:
• Label → Google Maps link

Više detalja ovde: ovde  (BVK source link)
```

## Repository layout

```
src/
  main.ts             # Actor entry point
  fetch-page.ts       # Downloads the BVK page
  parse-page.ts       # HTML parsing and address extraction
  telegram-message.ts # HTML message formatter with address de-duplication
  telegram.ts         # Telegram delivery
  archive/            # Permanent archive: snapshots, outages, Telegram import
  import-telegram.ts  # Loads past outages from a chat export
  config/             # Environment variables and their validation
docs/architecture.md  # How it works, storage, known limits
examples/             # A saved BVK page, used by the parser tests
.github/workflows/    # CI and Claude
storage/              # Local Apify storage (created at runtime, not in git)
```

The Actor metadata (`.actor/`) is not in the repository; `apify pull` brings it from Apify.
