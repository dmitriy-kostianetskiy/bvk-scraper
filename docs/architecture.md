# Architecture

One Apify Actor, one page, one message, one archive. A run never reads the archive to decide what to send.

```
bvk.rs/kvarovi-na-mrezi ──▶ fetchPage ──▶ parsePage ──▶ archive ──▶ sendResultsToTelegram ──▶ Telegram chat
                                                    │                 │
                                                    ▼                 ▼ (only if sending did not fail)
                                                Firestore      Actor.pushData ──▶ default dataset of the run
```

## A run, step by step

`src/main.ts` does this in order:

1. **Fetch.** `fetchPage` downloads `BVK_URL` with axios. No retries and no explicit timeout. It adds a unique `nocache` parameter: from 29 September to 28 December 2026 the cache of bvk.rs kept returning one old copy of the plain URL, and the bot posted it every day.
2. **Parse.** `parsePage` finds every `section[itemtype="https://schema.org/Question"]` (one per date) and takes its answer block. The section name gives the date, the first non-empty `h1` gives the title (usually a deadline such as «До 22:00»), and each `ul li` gives one address entry.
3. **Archive.** If `FIREBASE_SERVICE_ACCOUNT` is set and there are outages, `saveSnapshots` writes them to Firestore. A failure here does not stop the message; the run is marked as failed at the end.
4. **Send.** `sendResultsToTelegram` formats all outages as one HTML message and sends it with the Telegram Bot API. If there are no outages, nothing is sent and the Telegram settings are not even read.
5. **Store.** `Actor.pushData` writes the parsed items to the run's default dataset.

An error at any other step fails the run at once. If Telegram rejects the message, step 5 never happens, but the archive already has the data.

## Data

Each dataset item is a `ParsePageResultItem`:

| Field       | Meaning                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------ |
| `date`      | Calendar date of the section, UTC midnight; `null` if it could not be read                 |
| `title`     | The heading, usually the expected time of repair, as free text                             |
| `text`      | Everything else as plain text, address lines included                                      |
| `html`      | The original HTML of the answer block, enough to parse it again later                      |
| `addresses` | `{municipality, label, url}` per list item; `url` is a Google Maps link built from `label` |

One `addresses` entry is **one list item, not one address**. BVK groups by municipality, so an entry can hold several streets, some with a settlement after a dash:

> Палилула: Јастребачка 44, Братства и јединства 44 – Борча

The archive adds the time of the run, splits entries into single addresses and gives them ids: [data-model.md](data-model.md). There are still no coordinates.

## Storage

The permanent archive is Firestore, see [data-model.md](data-model.md). It is optional, so check that `FIREBASE_SERVICE_ACCOUNT` is set on the Actor.

The default dataset is not an archive: it is unnamed and separate for every run. Apify deletes unnamed storages when the plan's retention period ends and keeps only named ones indefinitely; on the free plan it keeps the 10 most recent runs ([Apify docs](https://docs.apify.com/storage)).

Outages from before the archive can be found in two places:

- **the history of the Telegram chat**: date, title, extra text and addresses of every message that was sent; `src/import-telegram.ts` reads its export;
- **Apify datasets** of the runs that have not expired yet: the full items, including `html`.

## Deployment

The Actor runs on Apify from the `Dockerfile`: a build stage compiles TypeScript to `dist/`, and the final image runs `node dist/main.js`. Environment variables are set on the Actor.

There are two Actors with the same source, `bvk-prod` and `bvk-staging`, both run daily at 10:00 Belgrade time. A GitHub webhook starts a build of `main` in both on every push and pull request event, so **a merge to `main` is a deployment**. Apify keeps running the last successful build when a new one fails, and nothing in GitHub shows the failure: check the Builds tab after a merge.

The Actor metadata (`.actor/`), the schedule and the environment variables live only on Apify.

GitHub Actions do not deploy. `ci.yml` runs the checks, `claude-code-review.yml` reviews every pull request that is not a draft and fails if Claude posted no summary for the last commit (a pull request that changes this workflow is not reviewed and only gets a warning), and `claude.yml` answers `@claude` mentions; `resolve-conflicts.yml` lets Claude resolve the conflicts that a push to `main` causes in open pull requests, using the shared workflow from [claude-workflows](https://github.com/dmitriy-kostianetskiy/claude-workflows) and the rules in [`.claude/merge-conflict-rules.md`](../.claude/merge-conflict-rules.md). The Claude workflows need the `CLAUDE_CODE_OAUTH_TOKEN` repository secret.

## Known limits

- **Repeated messages.** Every run posts everything on the page, even if nothing has changed since the last run.
- **Long messages.** Telegram accepts at most 4096 characters of text after entities are parsed. The message is not split, so a day with very many outages would fail the run.
- **Layout changes are silent.** If BVK changes its markup, the parser finds nothing, and the run looks the same as a day without outages.
- **Several addresses in one link.** The Google Maps link is built from the whole list item, so it is imprecise when the item holds more than one street.
- **Water only.** Unplanned outages from one page; planned works are published by BVK elsewhere.
