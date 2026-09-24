---
name: cleanup
description: Remove a merged issue's worktree and delete its local branch, after the PR has landed on main. Resolves the target from an issue number or release version, verifies the PR is merged and the worktree is clean, runs `git worktree remove` + `git branch -D`, and clears the issue's scratch under /tmp. Invoke when the user says "cleanup", "clean up the worktree", or reports a PR merged and wants its worktree gone.
argument-hint: <an issue number such as 12, a release version such as 0.2.0, or nothing to resolve from the current worktree>
---

You are removing a completed issue's worktree and local branch from the `tidemark` bare-clone pool. The target is: **$ARGUMENTS** (*empty means resolve from the current working directory*).

The user's standing definition governs this skill, wherein *"when I say cleanup, I mean delete the worktree and local branch."* Cleanup runs only after a PR has merged to `main`, so the local branch's work already lives on `main` as the squash commit and the local ref is safe to force-delete. Milestone closing and remote-branch housekeeping remain separate concerns and stay out of this skill unless the user folds them in.

Any prose this skill produces is a report to the user rather than a published artifact, so it follows `.claude/docs/writing-style.md` → Talking to the User.

The gates run adversarially, treating every claim about state (*the merge having landed, the worktree being clean*) as unproven until the matching check confirms it, because claim and reality diverge exactly when a force-delete is most dangerous.

## Hard Rules

1. Never delete before the merge is confirmed, because the squash-merge strategy means `git branch -d` would refuse the branch (*its commits are not ancestors of `main`*), so this skill uses `branch -D`. The force flag is only safe because Step 2 proves the work already landed on `main`. Skip that proof and the `-D` silently discards unmerged commits.
2. Never `--force` past a dirty worktree on your own, since uncommitted edits or untracked files mean `worktree remove` refuses, which is the right behavior. Surface the dirty state and wait for the user, listing what a force would discard rather than characterizing the loss as acceptable.
3. Never run the removal from inside the worktree being removed, `cd`-ing to the parent project directory first so the shell's working directory survives the removal.
4. All removal commands carry `-C ~/Documents/Projects/tidemark/.bare`, so they operate on the bare clone rather than whichever worktree the shell sits in.
5. Deleting the remote branch is GitHub-mutating and requires explicit approval per `CLAUDE.md` → Agent Authorization. GitHub deletes the head branch on squash-merge, so this is rarely needed and never automatic.

## Step 1: Resolve the Target

List the worktrees and find the one to remove:

```bash
git -C ~/Documents/Projects/tidemark/.bare worktree list --porcelain
```

Each entry is a `worktree <path>` line paired with a `branch refs/heads/<name>` line. Match the target against those entries:

- A numeric issue number (*`12`*) matches the branch `12/<slug>` at worktree `worktrees/12-<slug>`. The branch keeps the slash form while its directory uses the dash form.
- A release version (*`0.2.0`*) matches the branch `release/0.2.0` at worktree `worktrees/release-0.2.0`, dots preserved on both sides.
- An empty argument means resolve from the shell's current directory. If the cwd sits inside one of the listed worktrees, that worktree is the target. If it does not, ask the user which issue to clean up rather than guessing.

If exactly one worktree matches, record its path and branch name and continue. If zero match, report that nothing matches (*the worktree may already be gone*) and run `git -C ~/Documents/Projects/tidemark/.bare worktree list` to show the user what remains. If more than one matches, list the candidates and ask which to remove.

A release cycle leaves two worktrees behind, the shipping issue's worktree and the `release-<version>` worktree. When the user is closing out a release, confirm whether both should go and resolve each in turn.

## Step 2: Verify the PR Merged

This is the safety gate that makes the force-delete in Step 4 safe. Confirm the branch's PR reached `MERGED` state:

```bash
gh pr list --repo nucapstone/tidemark --head <branch> --state all --json number,state,mergedAt,title --jq '.[0]'
```

`--head` matches by the recorded head-ref name, so it still finds the PR after GitHub has deleted the remote branch.

- State `MERGED` confirms the squash commit is on `main`. Proceed.
- State `OPEN` or an empty result means the work is not on `main` yet. Stop. Surface that the PR is not merged and do not delete anything. The user reporting a merge is the trigger, whereas this check is the proof, and the two diverge when a merge is still pending or the wrong issue was named.
- If `gh` itself errors (*network, rate limit*), the merge cannot be independently verified. Fall back to the user's stated confirmation plus the Step 3 clean-worktree check, and tell the user the merge was not independently verified so they can weigh the deletion.

## Step 3: Check the Worktree Is Clean

A merged branch can still carry uncommitted local edits or stray untracked files. Removing the worktree would discard them:

```bash
git -C <worktree-path> status --porcelain
```

Empty output means clean, so continue to Step 4, whereas any output means the worktree is dirty, so list what is uncommitted or untracked and stop rather than reaching for `--force`, since the user decides whether the residue is disposable build output or real work to preserve. Only after the user explicitly approves discarding it does `worktree remove --force` enter the picture.

## Step 4: Remove Worktree and Branch

With the merge verified and the worktree clean, run the removal from outside the target:

```bash
cd ~/Documents/Projects/tidemark
git -C ~/Documents/Projects/tidemark/.bare worktree remove ../worktrees/<NN>-<slug>
git -C ~/Documents/Projects/tidemark/.bare branch -D <NN>/<slug>
```

Substitute the resolved directory and branch names, where release targets use `../worktrees/release-<version>` and `release/<version>`. The two commands may be `&&`-chained.

This deletion proceeds without a fresh approval prompt, because the user already authorized cleanup by reporting the merge and invoking this skill, and Steps 2 and 3 confirmed nothing is at stake. Asking again here would be redundant. Stop and surface only when a gate fails.

### Build Output That Blocks Removal

A worktree that has been synced and tested carries gitignored `.venv/` and `.cache/` directories, and `git worktree remove` refuses them with `error: failed to delete '<path>': Directory not empty`, because it removes the tracked files and leaves the ignored output in place. Most cleanups hit this, since `/build` runs `uv sync` and `mise ci`. The failure is not atomic, in that the command still strips the worktree's gitdir metadata from `.bare/worktrees/`, leaving the directory absent from `git worktree list` with its `.git` file pointing at a missing gitdir, so `worktree remove --force` no longer works as a retry.

Recovery runs only after Step 3 confirmed `git status --porcelain` is empty, which establishes that the sole blocker is disposable build output rather than work at stake:

```bash
git -C ~/Documents/Projects/tidemark/.bare worktree prune
rm -rf ~/Documents/Projects/tidemark/worktrees/<NN>-<slug>
git -C ~/Documents/Projects/tidemark/.bare branch -D <NN>/<slug>
```

The `rm -rf` names the exact de-registered directory and nothing above it.

## Step 5: Clear the Issue's Scratch

The sessions that worked the issue named their scratch `/tmp/tidemark-<NN>-<purpose>.XXXXXX`, per `.claude/docs/git-workflow.md` → Clearing Scratch, so the issue number finds what they left. Run the sweep from the parent directory, so the parent-level `docs/unfiled/` is at hand. It skips a directory written in the last 90 minutes, since a session may still be writing there, and one an unfiled spec cites as evidence:

```bash
cd ~/Documents/Projects/tidemark
find /private/tmp -maxdepth 1 -name 'tidemark-<NN>-*' | while IFS= read -r d; do
  if find "$d" -mmin -90 -print -quit | grep -q .; then echo "busy   $d"
  elif grep -rqF "$(basename "$d")" docs/unfiled; then echo "cited  $d"
  else rm -rf -- "$d" && echo "clear  $d"
  fi
done
```

Release targets carry `release-<version>` in place of the number. The sweep proceeds without a fresh approval prompt for the same reason Step 4 does, and a directory it reports as busy or cited stays for the user to decide.

## Step 6: Confirm and Report

Show the resulting pool so the user sees the target is gone:

```bash
git -C ~/Documents/Projects/tidemark/.bare worktree list
```

Report which worktree and branch were removed in one line, and which scratch directories were cleared or left in another. If a remote branch lingered past the squash-merge, mention it and offer the explicit-approval recipe rather than running it:

```bash
git -C ~/Documents/Projects/tidemark/.bare push origin --delete <NN>/<slug>
```

Stop there, because milestone closing and starting the next issue are the user's separate calls rather than part of cleanup.
