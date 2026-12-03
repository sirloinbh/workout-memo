# Add the today_summary AI tool (#592)

Part of sirloinbh/project-standards#1312. The home screen reads one read-only tool from each app (`docs/ai-tools.md` in project-standards).

- `backend/src/today-summary.ts`: today's workout count, sets and volume, and cardio sessions and minutes, as a headline plus up to 2 items. Counts only; no titles or notes.
- `backend/src/ai-tools.ts`: the `today_summary` tool (read scope, optional `date`, default today in Asia/Seoul).
- Tests: `test/today-summary.test.ts` (formatter); the integration test lists the tool.
- `docs/api.md`: one more row in the tool table.
