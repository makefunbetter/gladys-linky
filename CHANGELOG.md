# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.1] - 2026-12-10

### Fixed

- Follow the Conso API rules (https://conso.boris.sh/blocage-ip), whose
  breach gets the IP address blocked for months: at most 3 requests a day per
  meter, buttons and history included, kept across restarts; one retry in the
  afternoon instead of every 1-2 hours; history fetched one chunk a day, most
  recent first, instead of in a burst; a refused token (401) or a blocked IP
  (403, now told apart) stops every automatic call until the configuration is
  saved again.
- The container no longer crashes with "permission denied" on package.json
  when the source files have owner-only permissions.

### Added

- One Linky device per meter (PRM) of the Conso API token.
- Daily consumption, or half-hourly consumption from the load curve, fed into
  the Gladys energy monitoring (cost computed by Gladys from your contract).
- Import of up to 3 years of history at the first sync, then one read a day
  from 8 a.m., retried every 2 hours until Enedis publishes yesterday.
- "Test the connection", "Sync now" and "Import the history again" buttons.

[Unreleased]: https://github.com/makefunbetter/gladys-linky/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/makefunbetter/gladys-linky/releases/tag/v1.0.1
