# CLAUDE.md

Gladys Assistant **external integration** (Node.js 22+, ESM, no build step)
reading Linky consumption from Conso API (https://conso.boris.sh). Runs in a
sandboxed Docker container; its only runtime dependency is
`@gladysassistant/integration-sdk`.

## Commands

```bash
npm test && npm run lint && npm run format:check
```

## Rules

- **External ids are forever**: `gladys.externalIds('meter', prm)`, feature
  keys `daily_consumption` / `thirty_minutes_consumption`. Never rename them.
- **One consumption feature per meter** (daily OR half-hourly): two would be
  counted twice by the energy monitoring.
- Readings go through `publishEnergyConsumption`, never `publishState`.
- **Be gentle with Conso API**: shared free quotas (5 req/s, 10,000 req/h for
  all users). One read a day per meter, pauses between history chunks.
- Write only under `/data`. Never log the token or a response body.
- Every feature carries `name`, `min`, `max`, `read_only`, `has_feedback`.
- User-facing text in English and French (manifest, `src/messages.js`,
  `docs/`). Tests never touch the network.
- Versions belong to the Release workflow; changelog lines go under
  `## [Unreleased]`.
