---
name: cleanup
description: Remove a merged issue's worktree and delete its local branch, after the PR has landed on main. Resolves the worktree from an issue number, verifies the PR is merged and the worktree is clean, runs `git worktree remove` + `git branch -D`, and clears the issue's scratch under /tmp. Invoke when the user says "cleanup", "clean up the worktree", or reports a PR merged and wants its worktree gone.
argument-hint: <an issue number such as 12, or nothing to resolve from the current worktree>
---

You are removing a completed issue's worktree and local branch from the `tidemark` bare-clone pool. The worktree to remove is named by: **$ARGUMENTS** (*empty means resolve from the current working directory*).

The user's standing definition governs this skill, wherein *"when I say cleanup, I mean delete the worktree and local branch."* Cleanup runs only after a PR has merged to `main`, so the local branch's work already lives on `main` as the squash commit and the local ref is safe to force-delete. Milestone closing and remote-branch housekeeping remain separate concerns and stay out of this skill unless the user folds them in.

Any prose this skill produces is a report to the user rather than a published artifact, so it follows `.claude/rules/writing-style.md` → Talking to the User.

The gates run adversarially, treating every claim about state (*the merge having landed, the worktree being clean*) as unproven until the matching check confirms it, because claim and reality diverge exactly when a force-delete is most dangerous.

## Hard Rules

1. Never delete before the merge is confirmed, because the squash-merge strategy means `git branch -d` would refuse the branch (*its commits are not ancestors of `main`*), so this skill uses `branch -D`. The force flag is only safe because Step 2 proves the work already landed on `main`. Skip that proof and the `-D` silently discards unmerged commits.
2. Never `--force` past a dirty worktree on your own, since uncommitted edits or untracked files mean `worktree remove` refuses, which is the right behavior. Surface the dirty state and wait for the user, listing what a force would discard rather than characterizing the loss as acceptable.
3. Never run the removal from inside the worktree being removed, `cd`-ing to the parent project directory first so the shell's working directory survives the removal.
4. All removal commands carry `-C ~/Projects/tidemark/.bare`, so they operate on the bare clone rather than whichever worktree the shell sits in.
5. Deleting the remote branch is GitHub-mutating and requires explicit approval per `CLAUDE.md` → Agent Authorization. GitHub deletes the head branch on squash-merge, so this is rarely needed and never automatic.

## Step 1: Resolve the Worktree

List the worktrees and find the one to remove:

```bash
git -C ~/Projects/tidemark/.bare worktree list --porcelain
```

Each entry is a `worktree <path>` line paired with a `branch refs/heads/<name>` line. Match the argument against those entries:

- A numeric issue number (*`12`*) matches the branch `12/<slug>` at worktree `worktrees/12-<slug>`. The branch keeps the slash form while its directory uses the dash form.
- An empty argument means resolve from the shell's current directory. If the cwd sits inside one of the listed worktrees, that worktree is the one to remove. If it does not, ask the user which issue to clean up rather than guessing.

If exactly one worktree matches, record its path and branch name and continue. If zero match, report that nothing matches (*the worktree may already be gone*) and run `git -C ~/Projects/tidemark/.bare worktree list` to show the user what remains. If more than one matches, list the candidates and ask which to remove.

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

With the merge verified and the worktree clean, run the removal through `shipyard:stop`, from the checkout the workspace's `.claude` links to as Step 5 runs its sweep, since a serve started by a push from this worktree reads its code and its `.cache/shipyard/` from it. The stop drains the machine's serve from whichever checkout it serves and waits until that serve has let its runners finish their jobs and exited, so no job is killed mid-run. It then holds the machine's lock while the removal runs and exits with the removal's status. A serve a push starts meanwhile takes the lock only once the removal ends, and stops there where it started from the removed worktree, since git no longer reads that checkout. Where the drained serve ran from another checkout that git still reads once the removal ends, the stop starts `shipyard:serve` again there, so the jobs that serve would have taken still get a runner. Run it from outside the worktree being removed:

```bash
cd ~/Projects/tidemark
mise -C "$(cd -P ~/Projects/tidemark/.claude/hooks/../.. && pwd)" run shipyard:stop -- git -C ~/Projects/tidemark/.bare worktree remove ../worktrees/<NN>-<slug>
git -C ~/Projects/tidemark/.bare branch -D <NN>/<slug>
```

Substitute the resolved directory and branch names. The two commands may be `&&`-chained, since the stop exits with the removal's status.

This deletion proceeds without a fresh approval prompt, because the user already authorized cleanup by reporting the merge and invoking this skill, and Steps 2 and 3 confirmed nothing is at stake. Asking again here would be redundant. Stop and report to the user only when a gate fails.

### A Removal That Stops Partway

`git worktree remove` removes a worktree's ignored build output, such as `.venv/`, `.cache/`, and `docs/node_modules/`, along with its tracked files. Where it still stops with `error: failed to delete '<path>': Directory not empty`, the failure is not atomic, in that the command still strips the worktree's gitdir metadata from `.bare/worktrees/`. The directory then drops out of `git worktree list` while its `.git` file points at a missing gitdir, so `worktree remove --force` no longer works as a retry. `shipyard:stop` exits with git's status there and starts no serve from that directory, since git no longer reads a checkout in it.

Recovery runs only after Step 3 confirmed `git status --porcelain` is empty, which establishes that what remains is disposable build output rather than work at stake. It moves the de-registered directory into scratch under a name ending in `.junk` rather than removing it, since `hooks.bash` denies an `rm`, and the sweep removes it when the turn ends:

```bash
git -C ~/Projects/tidemark/.bare worktree prune
mv ~/Projects/tidemark/worktrees/<NN>-<slug> "$(mktemp -u /tmp/tidemark-<NN>-worktree.XXXXXX).junk"
git -C ~/Projects/tidemark/.bare branch -D <NN>/<slug>
```

The `mv` names the exact de-registered directory and nothing above it.

## Step 5: Clear the Issue's Scratch

The sessions that worked on the issue named their scratch `/tmp/tidemark-<NN>-<purpose>.XXXXXX`, per `.claude/docs/git-workflow.md` → Scratch Work and Shared-Clone Hazards, so a match on the issue number finds what they left. Run the sweep through the `hooks:sweep` task of the checkout the workspace's `.claude` links to, since `hooks.bash` denies an `rm` and the task removes through the same code the hooks run. It removes every entry named for the issue whatever its age, but keeps one an unfiled spec cites as evidence and one changed in the last 90 minutes, since a session may still be writing there:

```bash
mise -C "$(cd -P ~/Projects/tidemark/.claude/hooks/../.. && pwd)" run hooks:sweep -- <NN>
```

Each line it prints opens on `clear`, `busy`, or `cited`, followed by the entry. The sweep proceeds without a fresh approval prompt for the same reason Step 4 does, and a directory it reports as busy or cited stays for the user to decide.

## Step 6: Confirm and Report

Show the resulting pool so the user sees the worktree is gone:

```bash
git -C ~/Projects/tidemark/.bare worktree list
```

Report which worktree and branch were removed in one line, and which scratch directories were cleared or left in another. If a remote branch lingered past the squash-merge, mention it and offer the explicit-approval recipe rather than running it:

```bash
git -C ~/Projects/tidemark/.bare push origin --delete <NN>/<slug>
```

Stop there, because milestone closing and starting the next issue are the user's separate calls rather than part of cleanup.
