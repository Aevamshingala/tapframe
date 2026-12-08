# Docs work status (updated 2026-12-08)

This is a working note for the developer documentation in `docs/guide/`. It isn't a docs page. Delete it once the docs are finished.

## Request

Complete, detailed developer docs, content only (a docs website will be built from them later).
Each page has front-matter (`title`, `description`, `order`). On 2026-12-08 the user asked for the
**user-facing** docs first ("for developers who use that … with summary and code snippets") and for
no mention of the second (business) phase anywhere in the project.

## Done: user-facing docs (complete)

- `README.md` (index), `introduction.md`, `project-status.md` (as of 2026-12-08), `quick-start.md`
  (npm-first)
- `concepts/`: `architecture.md`, `how-a-demo-plays.md`, `file-format.md`, `bridge-protocol.md`
- `guides/`: `cli.md` (incl. `record`), `configuration.md`, `expo-apps.md` (incl. monorepos),
  `flutter-apps.md`, `shims.md`, `demo-data.md` (incl. `record`), `embedding-the-player.md` (incl.
  mobile overlay), `react.md`, `deployment.md`, `troubleshooting.md`
- `security.md`, `reference/error-codes.md`, `reference/glossary.md`

## Still to write: contributor docs

Listed (unlinked) in `README.md` › "For Tapframe contributors". No page links to these yet.

- `internals/repository.md`, `schema.md`, `core.md`, `cli.md`, `adapter-expo.md`,
  `adapter-flutter.md`, `runtime.md`, `player.md`, `devices.md`, `shims-and-bridge.md`,
  `dart-shims.md`
- `testing.md`, `contributing.md`, `reference/decisions.md`

## Finishing steps

- `pnpm exec prettier --write docs/guide`, check every relative link and anchor.
- Tracking updates (PROGRESS, ROADMAP, DECISIONS: docs location and front-matter; SECURITY: docs only).
- Ask for approval before committing.
