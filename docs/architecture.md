# Architecture

One Apify Actor, one page, one message. Each run is independent: nothing is remembered between runs.

```
bvk.rs/kvarovi-na-mrezi ──▶ fetchPage ──▶ parsePage ──▶ sendResultsToTelegram ──▶ Telegram chat
                                                                  │
                                                                  ▼ (only if sending did not fail)
                                                          Actor.pushData ──▶ default dataset of the run
```

## A run, step by step

`src/main.ts` does this in order:

1. **Fetch.** `fetchPage` downloads `BVK_URL` with axios. No retries and no explicit timeout.
2. **Parse.** `parsePage` finds every `section[itemtype="https://schema.org/Question"]` (one per date) and takes its answer block. The section name gives the date, the first non-empty `h1` gives the title (usually a deadline such as «До 22:00»), and each `ul li` gives one address entry.
3. **Send.** `sendResultsToTelegram` formats all outages as one HTML message and sends it with the Telegram Bot API. If there are no outages, nothing is sent and the Telegram settings are not even read.
4. **Store.** `Actor.pushData` writes the parsed items to the run's default dataset.

An error at any step fails the run. In particular, if Telegram rejects the message, step 4 never happens and that run stores nothing.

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

There are no coordinates, no start time, no identifier for an outage, and no record of when it was scraped (only the time of the Apify run tells that).

## Storage

**There is no permanent archive.** The code writes only to the default dataset, which is unnamed and separate for every run. Apify deletes unnamed storages when the plan's retention period ends and keeps only named ones indefinitely; on the free plan it keeps the 10 most recent runs ([Apify docs](https://docs.apify.com/storage)). Nothing in this repository writes to a named dataset or a database.

Past outages can therefore be found in two places:

- **the history of the Telegram chat**: date, title, extra text and addresses of every message that was sent;
- **Apify datasets** of the runs that have not expired yet: the full items, including `html`.

## Deployment

The Actor runs on Apify from the `Dockerfile`: a build stage compiles TypeScript to `dist/`, and the final image runs `node dist/main.js`. Environment variables are set on the Actor.

These parts live only on Apify and cannot be seen from the repository:

- the Actor metadata (`.actor/`), which was never committed;
- the schedule;
- how a new version is built: `apify push` by hand, or automatically from a GitHub branch.

GitHub Actions do not deploy. `ci.yml` runs the checks, `claude-code-review.yml` reviews every pull request, and `claude.yml` answers `@claude` mentions; `resolve-conflicts.yml` lets Claude resolve the conflicts that a push to `main` causes in open pull requests, using the shared workflow from [claude-workflows](https://github.com/dmitriy-kostianetskiy/claude-workflows) and the rules in [`.claude/merge-conflict-rules.md`](../.claude/merge-conflict-rules.md). The Claude workflows need the `CLAUDE_CODE_OAUTH_TOKEN` repository secret.

## Known limits

- **Repeated messages.** Every run posts everything on the page, even if nothing has changed since the last run.
- **Long messages.** Telegram accepts at most 4096 characters of text after entities are parsed. The message is not split, so a day with very many outages would fail the run, and that run's data would be lost with it.
- **Layout changes are silent.** If BVK changes its markup, the parser finds nothing, and the run looks the same as a day without outages.
- **Several addresses in one link.** The Google Maps link is built from the whole list item, so it is imprecise when the item holds more than one street.
- **Water only.** Unplanned outages from one page; planned works are published by BVK elsewhere.
