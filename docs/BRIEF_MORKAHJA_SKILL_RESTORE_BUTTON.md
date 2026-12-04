# Brief — "Restore skill charges" button for Morkahja

**For:** the babuni.admin developer  
**Creative:** Babuni  
**Written:** 2026-12-04 by Claude Code (Claude Opus 5.5), from the Morkahja manager session.  
**Built in babuni.admin 2026-12-04** (see CHANGELOG): tested against the local game; the live part waits for the game release with these endpoints and the one-time server setup `scripts/morkahja-restore-skills-setup.py`. Built against the game's uncommitted working tree of that evening; recheck when the game commits it.
**Original status:** Approved idea. It depends on the game's permanent skills (Morkahja D-081) and a new game admin endpoint, both still being built in `~/Projects/MorkahjaWebApp`, not yet on GitHub or live. Check the endpoint against the game's `docs/ARCHITECTURE.md` once it's committed, before building.

## Why

In Morkahja, racial and role skills are becoming permanent (D-081). Each has daily charges equal to the avatar's level, and the game refills them once a day at **03:00 Stockholm time**. To test that, and to help a stuck player, Babuni wants a button in the admin tool that restores the charges right away instead of waiting until 03:00.

## The game does the restoring

The game's developer is adding admin endpoints under `/game-data/admin`, protected like the other game admin routes (`requireAdminAuth`: `Authorization: Bearer <ADMIN_API_KEY>`):

- `POST /game-data/admin/avatars/:playerId/:avatarId/restore-skills` restores one avatar.
- `POST /game-data/admin/avatars/restore-skills` restores all avatars.

The game fills every permanent skill to the avatar's level in a locked transaction, leaves neutral skills alone, keeps the 03:00 schedule, and tells an open game to refresh. The response reports how many avatars were restored, or that an avatar still has its skill choice pending and nothing was changed.

The admin tool only **calls** these endpoints. It doesn't write charges or other game data itself, so the rule stays in one place.

## The button

- **On an avatar** (player detail, avatar list): "Restore skill charges". A confirmation step, then the game's answer: restored (with the skills and their charges), or "skill choice still pending".
- **For everyone:** "Restore skill charges for all avatars", with a stronger confirmation. Show the count the game returns.
- Write an entry in the admin tool's own action log (who, when, which avatar, or "all").

## Boundaries

- Reach the endpoint the way the admin tool already reaches the game (the Morkahja administrator profile and its SSH connection). Keep the admin key out of the browser, the repository and the logs. Today the admin tool doesn't call `/game-data/admin` yet, so this is a new path; document how the key is supplied.
- Fixed requests only, with parameterized ids; no free URLs or SQL from the browser.
- Touch nothing in the game repository.
- Test against the **local** game first (backend on :3000): spend a skill charge, press the button, and check the charge is back and at most the avatar's level.
- Document it per babuni.admin's AGENTS.md (CHANGELOG, DEVLOG, ARCHITECTURE).
