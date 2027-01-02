## Summary

<!-- What changes for players, in one or two plain sentences. Link the issue: "Closes #123". -->

## Checks run

- [ ] `npm run check` and `npm test` pass
- [ ] New behavior has tests (bug fixes: a test that fails without the fix)
- [ ] UI checked at 360x640, 390x780, 1030x583 and picture-in-picture 400x225
- [ ] Multiplayer changes played with two or more dev users
- [ ] New concepts explained for beginners (InfoHint, Term or howTo)
- [ ] Works in servers that added Rok without a bot (see "No bot in servers" in AGENTS.md)
- [ ] Nothing new is collected, stored in the browser or posted in Discord, or the Privacy page says so (see "Privacy page" in AGENTS.md)

## Screenshots

<!-- For UI changes: phone and desktop, before and after. Delete this section otherwise. -->

## Translations

- [ ] No player-facing text changed, or `npm run i18n:extract -- <area>` was run and the Turkish catalog is updated

## Migrations

- [ ] No `schema.ts` change, or a new migration is included (`npm run db:generate -w @rok/server`); existing migrations are untouched
- [ ] Saved games and live sessions from the previous release still load (see Deploy safety in AGENTS.md)
