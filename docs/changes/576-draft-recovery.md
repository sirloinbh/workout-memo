# #576 Local draft recovery card out of App

The draft state itself already lived in `useWorkoutDraft`; the card that offers to restore or discard a local draft was still inline in `app.tsx`. It is now `workspace/draft-recovery.tsx` (`DraftRecovery`), and `app.tsx` is 506 lines. No behavior change; the 769 frontend tests pass unchanged.

Not done: `newWorkout` and `quickWorkout` stay in App because they read the routine progress and the machine list that App loads.
