# 752. The package procedure uses the one root lockfile

[Issue #752](https://github.com/sirloinbh/workout-memo/issues/752)

- `procedures.md`: one root lockfile, Docker builds from the repo root as in CI, and the direct `shared/contract.ts` import
  of the frontend. The missing `frontend/src/contract.ts` is gone from the table, and `tesseract.js` is on the list of
  packages that already have an install script.
- `AGENTS.project.md`, `docs/development-baseline.md`, `docs/mobile-app.md`, `stack.md` and the `workout-implementation`
  skill no longer mention the subtree lockfiles or the subtree sync.
- `docs/ai-agent-project-setup.md` is a dated guide for new projects. It now says what changed since, and its lockfile and
  Docker lines are corrected.

## Checks

- The Docker commands match both Dockerfiles and `ci.yml`; no doc or skill asks for a per-folder lockfile.
- `claude-skills.test.mjs` and `docs-commands.test.mjs` pass; prettier passes.
