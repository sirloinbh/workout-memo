# 748. deploy.ps1 and the runbook use the shared deploy lock

[Issue #748](https://github.com/sirloinbh/workout-memo/issues/748)

- `scripts/deploy.ps1` took an old lock that only it still used, and changed the server checkout before the real lock. A
  manual deploy could therefore swap the checkout under a running automatic deploy. It now takes
  `/run/lock/apps-deploy.lock`, the lock `autodeploy.sh` and `remote-deploy.sh` use, for the fetch, the checkout and the
  deploy, and passes `APPS_DEPLOY_LOCKED=1`.
- `docs/deployment.md` sections 2 and 2-1 describe what the scripts do now: the lock shared by every app, the image pull
  with a build as the fallback, the health check, and the retry of a commit whose CI turns green on a re-run.
- The old lock name is gone from the repo, also from the #75 record.

## Checks

- Dry run with a stand-in for `ssh`: the remote commands of a deploy and a rollback take the shared lock before the
  checkout, and `bash -n` accepts them. The script was not run against the server.
