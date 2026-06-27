# Aurora — Agent Rules

## Git & Pull Requests

- **No direct pushes to `main`.** All changes must go through a feature or fix branch.
- **No merging pull requests.** Open the PR and stop. The human reviewer merges.
- When a change is ready, create a PR via the Gitea tools and report the PR URL. Do not merge it.
- **Maximum PR size is 800 lines changed** (additions + deletions combined). If a task would exceed this, split the work into multiple PRs.

## Branch naming

Use the format `type/short-description`, e.g. `fix/locale-decimal` or `feature/export-adif`.

## Commit messages

Prefix commits with `[CS]` followed by a concise description of what changed and why.
