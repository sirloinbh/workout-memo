# Update web-push to 4.0.0 and @hookform/resolvers to 7.0.12 (dependabot #709)

- `web-push` 4 is an ES module with named exports and no default export, so `backend/src/web-push.ts` imports `sendNotification` by name and `backend/src/types/web-push.d.ts` declares it as a named function. The options the app passes (`vapidDetails`, `TTL`, `urgency`, `timeout`) are still read by `sendNotification` in 4.0.0, and `WebPushError.statusCode` is unchanged, so the 404/410 clean-up works as before.
- `@hookform/resolvers` 7: only `zodResolver` is used (`frontend/src/workspace/goal-form.tsx`); CI runs the typecheck and the form tests.
