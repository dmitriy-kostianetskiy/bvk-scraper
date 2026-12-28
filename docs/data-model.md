# Data model

The archive is a Firestore database. The source of truth for the fields is `src/archive/outages.ts`. All times are ISO strings in UTC, all dates are `YYYY-MM-DD` in Belgrade.

## `snapshots/{id}` — what the page said

One document per bot run or per imported Telegram message: `{provider, source, capturedAt, items[{date, title, text, html, addresses[{municipality, label, heading}]}]}`.

- The id is `actor-{time}` or `telegram-{message id}`.
- `label` is the original line and can hold several addresses. `heading` is the heading of its list, such as «До 15:00»: one date can have several lists. `html` is `null` for imported messages.
- This is the raw layer. It is never edited, so outages can be rebuilt from it when the splitting rules improve.

## `outages/{id}` — one address on one date

`{provider, utility, date, municipality, settlement, street, expectedEnd, firstSeenAt, lastSeenAt}`

- The id is a hash of provider, date, municipality, settlement and street, so saving the same outage again updates it.
- `street` is the street with house numbers, for example «Липа 14», or a place description such as «Крунска бб (угао Београдске)».
- `settlement` is what BVK writes after the dash. In «Јастребачка 44, Братства и јединства 44 – Борча» only the second address gets «Борча»: the source does not say more.
- `expectedEnd` is `HH:MM`, or `null` if there was no time or it is unclear which list the address belonged to (some imported messages).
- `firstSeenAt` and `lastSeenAt` are when a run saw the address, not when the water went off or came back. The bot runs about once a day, so for a time slider use `date`.
- Fields added by other code, such as coordinates, survive later saves.

## Gaps

There is no data from 30 September to 27 December 2026: the bot was getting a stale copy of the page (see [architecture.md](architecture.md)).

## Access

The database is created in production mode: clients can neither read nor write. The bot uses a service account, which is not subject to the rules.
