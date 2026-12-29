# 778. One failing save no longer holds back later ones

[Issue #778](https://github.com/sirloinbh/workout-memo/issues/778). Removes the limit noted in
[#729](729-resend-queued-saves.md).

- Each queued save counts the server errors (5xx) it got. After three, it is **set aside**: a run goes on with the saves
  of other logs instead of stopping there.
- Nothing is dropped. A set-aside save is still sent, last in each timed run, so an outage that lasted long enough to set
  every save aside still clears by itself. This is why it is not marked as rejected, which would need a tap per save.
- A later save of the same log waits until the set-aside one is through, so the two never change places.
- The page shows it in a banner of its own with Retry and Discard, and the badge counts it as not saved.
- No answer, a timeout, 401 and 429 are not counted: they say nothing about the save.

## Checks

- `src/offline` (36 passed), lint of the changed files and the frontend typecheck pass locally. The full suites and e2e
  run in CI only.
- Chrome at 390x844 and 1440x900, a production build with the fixed UI fixtures and two queued saves: the failing one is
  set aside with its banner, the other one is sent; no sideways scrolling.
