# Set memory limits on the containers (project-standards#1931)

Issue: [project-standards#1931](https://github.com/sirloinbh/project-standards/issues/1931)

## Problem

The containers ran without a memory limit on a server with 2 GB that all apps share, so a leak here could make the kernel stop another app or shared-auth.

## Change

| Container | `mem_limit` | `memswap_limit` (memory plus swap) |
| --------- | ----------- | ---------------------------------- |
| `api`     | 512m        | 1g                                 |
| `db`      | 256m        | 512m                               |
| `web`     | 64m         | 128m                               |

The sizes are the standard in project-standards `docs/conventions/containers.md`. The owner agreed on 2026-12-30, and cert-manager ran a day with its limits first.

The deploy recreates the three containers once, the database too, so the app is away for a few seconds. The data is in a named volume and stays. Way back: revert the pull request; the next deploy removes the limits.
