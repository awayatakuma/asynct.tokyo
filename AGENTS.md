# asynct.tokyo contributor guide

## Start here

Run these commands before editing. Check the current directory, branch, outstanding changes, and other worktrees.

```sh
git status -sb
git worktree list
git fetch origin
```

- `main` is production. A merge triggers a live Cloudflare Workers deployment. Never push directly to it.
- `develop` is the shared integration branch. Push directly only when you have exclusive use of the checkout and are the only contributor working on it.
- If another agent is active, the checkout has someone else's changes, or ownership is unclear, use a separate worktree. Leave the other checkout, its index, and its running servers alone.
- Never force-push, rewrite shared history, discard someone else's edits, or commit credentials. Stage only the paths you changed and inspect `git diff --cached`.

## One contributor

In a clean, dedicated checkout, run `git switch develop` and `git pull --ff-only origin develop`. Test your changes before committing. When publishing is requested, push with `git push origin develop`. If the push is rejected, fetch and inspect the incoming commits. Integrate and retest before retrying.

## Parallel contributors

Agree on file ownership first. Assign shared files to one person or agent. For each task, choose a unique branch name, sibling directory, and free port. Replace the examples below.

```sh
git worktree add --no-track -b feat/avatar-focus ../asynct-avatar-focus origin/develop
cd ../asynct-avatar-focus
npm ci
npm run dev -- --host 127.0.0.1 --port 4331
```

Keep changes on your task branch. Before publishing, fetch again and merge `origin/develop` if it moved. Coordinate overlapping edits with their owner. After testing and committing, use the following commands for an authorized PR.

```sh
git push -u origin feat/avatar-focus
gh pr create --base develop --head feat/avatar-focus --fill
```

One integrator merges PRs into `develop` in sequence. Check CI and the preview, then recheck each remaining PR against the updated branch. Report the branch, commit, affected files, test results, and any open issues. Remove only your own clean worktree after its changes are merged.

## Verification

Use Node.js 24 and npm. Run `npm ci` in each new checkout. Before handoff, run the CI checks from that checkout.

```sh
npm run check
npm run build
npm run test:content && npm run test:seo && npm run test:dialogue
```

For UI changes, check desktop and mobile. Browser tests require Chrome and a production preview on **127.0.0.1:4321**. Only one checkout can use that port at a time. Coordinate with the other contributors and verify the server belongs to your checkout. Never stop another user's server. See [README.md](README.md#testing) for the test commands.

## Release

Only release when the user asks. Review `git log --oneline origin/main..origin/develop` and `git diff --stat origin/main...origin/develop` with fresh refs. A release includes **all** changes on `develop`. If the scope changes, review again.

1. Open `gh pr create --base main --head develop --fill`. Keep the release branch stable during review.
2. Check GitHub Actions, the Cloudflare preview, and open conversations. Use a regular merge commit. Keep both long-lived branches.
3. Verify the production deployment. In the clean integration checkout, run the commands below so the next release includes the merge commit.

```sh
git fetch origin
git switch develop
git pull --ff-only origin develop
git merge --ff-only origin/main
git push origin develop
```

If the fast-forward fails, inspect both branches. Preserve new work by merging `origin/main` into `develop` and rerun checks before pushing.
