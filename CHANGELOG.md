# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Fixed

- The container no longer crashes with "permission denied" on package.json
  when the source files have owner-only permissions.

### Added

- One Linky device per meter (PRM) of the Conso API token, without Gladys Plus.
- Daily consumption, or half-hourly consumption from the load curve, fed into
  the Gladys energy monitoring (cost computed by Gladys from your contract).
- Import of up to 3 years of history at the first sync, then one read a day
  from 8 a.m., retried every 2 hours until Enedis publishes yesterday.
- "Test the connection", "Sync now" and "Import the history again" buttons.
