# Babuni Dev — Visitor statistics dashboard

**Date:** 2026-12-14
**Status:** Live since 2026-12-14. Statistics tab, report command and build setting in Babuni Admin; report command installed, collector and Nginx address active, live release `20261214-212859-1484866-site` sends events, first counts read back the same evening. The daily GitHub publish also builds with statistics on (babuni.dev `1816641`).
**Creative direction:** Babuni wants to see whether people visit the portfolio and which projects and sections they explore, without identifying or following individuals. Babuni will publish through the local admin tool. ChatGPT (GPT-6.2) prepared the website counters and this handoff.

## Source and deployment contract

The website implementation is in [babunidev/babuni.dev](https://github.com/babunidev/babuni.dev/tree/2fdadf70b07d280006d1d30ef9e871cff400373c). Read its [VISITOR_STATISTICS.md](https://github.com/babunidev/babuni.dev/blob/main/docs/VISITOR_STATISTICS.md) before implementing anything. The static site submits fixed events to its own Nginx endpoint; a loopback-only Python service stores daily aggregates in private SQLite. The one-time VPS setup, logging audit and explicit build flag PUBLIC_VISITOR_STATISTICS=true are required for collection. A normal build with the flag unset does not submit events. Ensure the operator's checked build and publish use the same setting; verify it survives future rebuilds. Do not silently deploy or enable collection.

## Local dashboard

Add a Statistics view in the existing Babuni Dev workspace, using the established local-only architecture and existing scoped portfolio connection. Show today, last 7 days, last 30 days and all-time page views; daily page-view chart; ranked project openings, section openings, reader openings, and About openings. Use the existing visual system. Show the selected date range, Stockholm calendar days, data freshness and a clear disabled/unconfigured/unavailable state, not misleading zeros. Label counts as page views/openings, not unique visitors. The collector report currently supplies daily page views, all-time page views and totals per kind/project/module for the selected period. Do not add distinct counts together as visits. Map stable IDs to public names from the portfolio catalog. No per-person journeys, referrers, IPs, browser/device data, cookies or new tracking.

## Private retrieval and setup

The report command described by the website documentation returns aggregate JSON only; there is no public read endpoint. Implement an operator-approved, narrowly scoped read-only SSH helper or equivalent fixed report interface, with pinned host verification, bounded date-range options, JSON validation and clear errors. A root-owned fixed wrapper with exact sudo permissions may be needed because the SQLite state belongs to the dynamic collector account; review that separately. Do not grant arbitrary shell, filesystem, sudo or Morkahja permissions. Do not expose the database or raw logs to the browser. Do not create a public admin API. Reuse the portfolio connection rather than adding a second admin application. The local developer should inspect current publisher configuration, keep the same build flag for checks and actual releases, and review the legacy scheduled publishing workflow with Babuni before changing it.

## Acceptance

- Website collector is installed separately from static releases, with approved privacy notice, access-log and proxy configuration, and test coverage; ordinary site/security logs and third-party integrations are reviewed separately.
- Local read interface uses least privilege; malformed data, unavailable service and stale results are handled clearly.
- Dashboard figures match known aggregate events, including deep links and direct reader loads, and remain correct when changing date ranges.
- A publish does not reset counters or accidentally enable/disable analytics.
- No changes to the game or its existing administration capabilities. Operator approval and live checks precede activation.
