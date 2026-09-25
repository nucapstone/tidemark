# Git Workflow Recipes

The recipes below are the executable procedure for the bare-clone-and-worktrees layout, covering where the artifacts live, how a worktree is created and removed, how a PR is pushed and opened, and the hazards a shared clone carries. The branch, commit, PR, and merge conventions these recipes follow live in `CLAUDE.md` → Git Workflow, the release procedure at `.claude/docs/release.md`, and the issue-dependency procedure at `.claude/docs/issue-deps.md`.

## Repository Structure

| **Path** | **What It Is** |
|---|---|
| `.bare/` | The bare clone, the source of truth, so no worktree is permanent |
| `worktrees/main/` | A worktree on `main`, materialized only when wanted, via `git -C .bare worktree add ../worktrees/main main` |
| `worktrees/<issue>-<slug>/` | One worktree per issue branch `<issue>/<slug>`, dash-separated where the branch is slash-separated |
| `worktrees/release-<version>/` | The worktree for the branch `release/<version>`, the dots preserved |
| `.claude/` | The `agents`, `hooks`, `settings.json`, and `skills` of one worktree, linked here by `mise run workspace:link` so a session started at this level reads them |

The parent `tidemark/` directory is not itself a git repository. `.bare/` and `worktrees/` carry the `com.apple.fileprovider.ignore#P` attribute, so the clone and every build directory stay out of iCloud sync and a new worktree inherits the exclusion from its parent with no per-worktree step, whereas the parent-level `docs/` syncs because nothing in it is on GitHub. `.claude/` is tracked in the repository, so every worktree checks out its own copy and a session launched there reads the settings, hooks, skills, and agents from that checkout. A session launched at the parent reads them through the `.claude/` that `mise run workspace:link` links into it from one worktree, and `.claude/hooks/hook.sh` then resolves each payload against the checkout its `cwd` sits in.

## Setting Up the Bare Clone

A teammate keeping every branch checked out at once builds the layout above from nothing with the recipe below, run from the directory that will hold `tidemark/`:

```bash
git clone --bare https://github.com/nucapstone/tidemark.git tidemark/.bare
git -C tidemark/.bare config remote.origin.fetch "+refs/heads/*:refs/remotes/origin/*"
git -C tidemark/.bare fetch origin
git -C tidemark/.bare worktree add ../worktrees/main main
cd tidemark/worktrees/main
mise trust
mise install
mise run workspace:link
```

- `git clone --bare` leaves `remote.origin.fetch` unset, so the second line is what lets a later `git fetch` update the remote-tracking branches each new worktree is created from
- `uv run tidemark` and `mise doctor project` then run from that worktree exactly as they do in a plain clone
- `mise run workspace:link` runs again from whichever worktree the level above should link into, and the `workspace` check in `mise doctor project` reports when nothing is linked there or when the worktree it linked into has since been removed

## Documentation Ceremony

GitHub holds every published artifact, so no local copy of one is kept, because a copy that outlives its publication drifts from the version the user edits on GitHub and then misleads whoever reads it next.

| **Artifact** | **Lives** | **Read Back With** | **Local Copy** |
|---|---|---|---|
| An unfiled spec | `docs/unfiled/<milestone>/<slug>.md`, the folder named for the milestone the spec is planned for and the file by a kebab-case subject slug rather than a number | The file itself | Deleted once `gh issue create` returns the number, the filed body becoming the only copy |
| A filed issue's body, labels, milestone | GitHub | `.claude/docs/gh-retrieval.md` | None |
| A PR body | A scratch file under `/tmp` while drafting, then GitHub | `.claude/docs/gh-retrieval.md` | Deleted the moment `gh` returns |
| Release notes | Drafted in the conversation, then the GitHub Release body above the generated list | `.claude/docs/gh-retrieval.md` | None |
| A milestone description, a comment | GitHub | `.claude/docs/gh-retrieval.md` | None |

The rules governing every draft that passes through disk:

- A spec is written against `.claude/docs/spec-writing.md`, above all its cap on lead length
- Every release-shipping PR sweeps `docs/unfiled/` before merge, filing the folder whose milestone opens next, moving any spec that slipped into the following folder, and discarding what no longer applies, so the cycle never closes with stale planning artifacts
- A PR body is drafted in the conversation against `.claude/docs/pr-template.md`, linted through `mise run drafts:lint`, and reviewed by the user there before any of it reaches GitHub
- A PR body publishes through a scratch file and `gh pr create --body-file` rather than an inline HEREDOC, because every body opens its sections with `###` anchors and the hard rule in `CLAUDE.md` forbids a `#`-prefixed line after a newline inside any tool parameter. The scratch file lives outside the worktree, so no stray draft can be committed
- A body amended after follow-up commits takes the same path, drafted and presented in the conversation, linted, and only then pushed with `gh pr edit --body-file`, because the conversation is the only review surface a published body has
- In-title issue references stay raw `[12]` in every artifact

## Creating an Issue Worktree

Before the recipe runs, confirm on GitHub that the issue carries an assignee and the open milestone, because the closing PR mirrors both, the assignee through `gh pr create` and the milestone through the PATCH under Opening the PR. The recipe below is the only way a worktree is created, so a session never calls the `EnterWorktree` tool. The session addresses the new worktree by absolute path, through `git -C` or a `cd` at the head of each command, since the shell's working directory can reset between calls.

1. Link the branch to the issue from inside `.bare/`, since `gh issue develop` needs a git directory even with `--repo`, and the bare clone is one:

   ```bash
   cd ~/Documents/Projects/tidemark/.bare && gh issue develop 12 --name 12/gauge-catalog --base main --repo nucapstone/tidemark
   ```

2. Prove the link landed, because an empty list means the branch is unlinked, which is a genuine error to surface rather than proceed past:

   ```bash
   gh issue develop --list 12 --repo nucapstone/tidemark
   ```

3. Fetch and add the worktree, both carrying `-C` so they run from anywhere:

   ```bash
   git -C ~/Documents/Projects/tidemark/.bare fetch origin
   git -C ~/Documents/Projects/tidemark/.bare worktree add -b 12/gauge-catalog ../worktrees/12-gauge-catalog origin/12/gauge-catalog
   ```

4. Enter the worktree and create its environment with `mise x -- uv sync`, which builds it from `uv.lock` against the interpreter mise pins. The `[tool.uv]` table in `pyproject.toml` sets `python-preference` to `only-system` and `python-downloads` to `never`, so uv builds on that interpreter or stops with an error, and `UV_LOCKED` in the `[env]` block of `.mise/config.toml` makes the sync refuse a `uv.lock` that lags the manifest rather than rewrite it:

   ```bash
   cd ~/Documents/Projects/tidemark/worktrees/12-gauge-catalog
   mise trust
   mise x -- uv sync
   ```

### Release-Shipping Worktree

The same steps run with `release/<version>` as the branch and `release-<version>` as the directory, against the filed finalize issue, because `gh issue develop --name <anything>` links the branch whatever the slug's shape:

```bash
cd ~/Documents/Projects/tidemark/.bare && gh issue develop <N> --name release/0.2.0 --base main --repo nucapstone/tidemark
gh issue develop --list <N> --repo nucapstone/tidemark
git -C ~/Documents/Projects/tidemark/.bare fetch origin
git -C ~/Documents/Projects/tidemark/.bare worktree add -b release/0.2.0 ../worktrees/release-0.2.0 origin/release/0.2.0
```

## Removing a Worktree

Removal runs through `/cleanup <issue>` at `.claude/skills/cleanup/`, which resolves the worktree and branch from an issue number or release version, verifies the PR merged and the worktree is clean, and only then runs the two commands below. Reach for the skill rather than the raw commands, because the merge-verification and clean-worktree gates are what make the force `branch -D` safe.

```bash
git -C ~/Documents/Projects/tidemark/.bare worktree remove ../worktrees/12-gauge-catalog
git -C ~/Documents/Projects/tidemark/.bare branch -D 12/gauge-catalog
```

Where the worktree removed is the one the level above links into, `mise run workspace:link` runs again from a surviving worktree, because the links left at the parent still name a checkout that is gone and the `workspace` check in `mise doctor project` fails until they are repointed.

## Resolving a Mid-Flight Main Merge

When PRs have merged to `main` since the branch was cut, which happens whenever a teammate's PR lands first:

1. Bring the new `main` into the worktree before opening or updating the PR
2. Resolve the conflicts, presenting each resolution for review before pushing
3. Hunt the duplication the changed `main` created, presuming a helper that just landed on `main` now subsumes work on the branch until the sweep proves otherwise

## Opening the PR

Every command below that reaches GitHub waits for explicit approval per `CLAUDE.md` → Agent Authorization, and the branch is pushed only once `mise ci` is green, since the local gate is the union of every check CI runs rather than the one test that last failed.

1. Confirm the assignee and the milestone the PR mirrors from the issue:

   ```bash
   gh api repos/nucapstone/tidemark/issues/<N> --jq '{milestone: .milestone.title, assignees: [.assignees[].login]}'
   ```

2. Push from inside the issue's worktree:

   ```bash
   cd ~/Documents/Projects/tidemark/worktrees/<NN>-<slug> && git push origin <NN>/<slug>
   ```

3. Write the reviewed body to a scratch file, composing the section anchors from a variable so no `#`-prefixed line sits in the tool parameter:

   ```bash
   DRAFT=$(mktemp /tmp/tidemark-pr-body.XXXXXX)
   python3 - "$DRAFT" <<'PY'
   import sys
   anchor = '#' * 3
   lines  = [
       f'{anchor} 🌊 Quick Summary', '', '...', '',
       '---', '',
       f'{anchor} 🗺️ Key Changes', '', '- ...', '',
       '---', '',
       f'{anchor} 🪢 Related Issues', '', '- Closes #<N>'
   ]
   open(sys.argv[1], 'w').write('\n'.join(lines) + '\n')
   PY
   ```

4. Lint the draft, open the PR against it, and delete the file the moment `gh` returns:

   ```bash
   mise run drafts:lint "$DRAFT"

   gh pr create --repo nucapstone/tidemark --base main \
     --title '[<N>] <Descriptive title>' \
     --label "<emoji> <label>" \
     --assignee <login> \
     --body-file "$DRAFT"

   rm -f "$DRAFT"
   ```

5. Append the milestone by number, reading the PR number off the URL `gh pr create` returned, and confirm the result:

   ```bash
   gh api 'repos/nucapstone/tidemark/milestones?state=all' --jq '.[] | "\(.number): \(.title)"'
   gh api repos/nucapstone/tidemark/issues/<PR_NUMBER> -X PATCH -F milestone=<MILESTONE_NUMBER>
   gh pr view <PR_NUMBER> --repo nucapstone/tidemark --json milestone,labels,assignees
   ```

| **Detail** | **Why It Is Load-Bearing** |
|---|---|
| The title is single-quoted | *It backticks its code tokens, which a double-quoted shell string reads as command substitution* |
| The assignee is whichever teammate took the issue, and the labels pass as one `--label` flag apiece | *The PR mirrors whatever the issue already sets* |
| The create call never takes `--milestone` | *That flag resolves open milestones only, and a milestone closes the moment its release ships, so a PR delivered after the week's release fails with `could not add to milestone`, whereas the PATCH appends it by number, per `.claude/docs/release.md` → Patches and Milestones* |

## Scratch Work and Shared-Clone Hazards

Investigation, probes, data samples, and patches live under a fresh `mktemp -d /tmp/tidemark-<issue>-<purpose>.XXXXXX` rather than in a worktree, the repository root, or a job's own temp directory, with the `<issue>-` dropped for work no issue owns, so `/cleanup` finds a branch's scratch by its number. A background job told to keep its temporary files under `$CLAUDE_JOB_DIR/tmp` uses this directory instead, because the suffix `mktemp` adds already keeps parallel jobs apart, and a job's directory is deleted along with the job while another session may still need the files.

| **Need** | **Recipe** |
|---|---|
| A probe that imports the package | `mise x -- uv run --locked python <path>` from the worktree, so the package's bytecode lands under `.cache/pycache` rather than beside its source |
| A scratch checkout | `git clone --shared` or `git archive` into the scratch directory, never `worktree add` |
| A deliverable for a peer session | A patch or tarball under `/tmp` |
| Finding what sits in `/tmp` on macOS | Look under `/private/tmp`, because `/tmp` is a symlink and a `find /tmp -maxdepth 1` sweep reports nothing |
| Whether a directory is still in use | `find <dir> -mmin -90 -print -quit`, which prints a path when anything under it changed in the last 90 minutes, whereas `find` here is bfs, which rejects a relative `-newermt '-90 minutes'` as an invalid timestamp and exits nonzero, so a sweep that discards errors reads every directory as idle |

Some git operations and the `EnterWorktree` tool alter the shared clone silently, and each has a safe form:

| **Hazard** | **What It Does** | **Safe Form** |
|---|---|---|
| `git fetch --depth=1` from any worktree | Writes `.bare/shallow` and turns every worktree shallow, so a plain fast-forward push is rejected as behind its remote and `git rev-parse --is-shallow-repository` prints `true` | *Smoke-test a depth-fetching command from a scratch clone, and repair with `git fetch --unshallow origin`* |
| The `EnterWorktree` tool | Fails from the parent, which is not a git repository, and from inside a worktree registers a new one under `.claude/worktrees/` on a branch cut from `origin/main`, so the shared clone gains a worktree and a branch that no issue is linked to and no recipe removes | *Create the worktree through the recipe under Creating an Issue Worktree and address it by absolute path* |
| `git checkout <ref> -- <pathspec>`, or the same without the `--` | Stages that ref's tree into the live index without moving `HEAD` and leaves behind the files that ref no longer carries | *`git show <ref>:<path>`, `git ls-tree`, or `git diff <ref> -- <path>`, bracing the variable as `"${ref}:<path>"` because zsh reads a bare `$ref:c` as the `:c` history modifier* |
| A bare `git stash`, a `git stash pop`, or a `git stash drop` or `git stash branch` that names no entry | Reaches a stash stack every worktree and every session shares | *Park work as a temporary WIP commit* |
| `rm -rf a/* b/*` in zsh | Aborts the whole command when either glob matches nothing | *Name the paths or use `find`* |
| `for d in $list` in zsh | Reads a newline-separated list as one word, because zsh never splits an unquoted variable, so a removal loop matches no path and reports nothing | *Feed the list through `while IFS= read -r d`* |

### Clearing Scratch

macOS clears `/tmp` only at a reboot, so scratch left for the system piles up across every session on the machine until the data volume fills and every build on it stops. The session that made a scratch directory therefore clears it, on the schedule below.

| **Scratch** | **Cleared** |
|---|---|
| A session's own `/tmp/tidemark-<issue>-<purpose>.XXXXXX` | By that session, without asking, once its figures are quoted, its findings sent, or its patch applied |
| A study clone or a staged corpus | Once the read it serves is reported |
| A measurement arm | Nothing is left to clear, because an arm runs in the issue's worktree against the dependencies already installed there rather than in a fresh clone, which is a second full install of `node_modules` and `.venv` |
| A worktree's `.venv/`, `.cache/`, `docs/node_modules/`, and `docs/.vitepress/dist/` | With the worktree, through `/cleanup` once its PR merges |
| Another session's scratch | Only once that session confirms it has finished, or the user says so |

A path that an unfiled spec, an open review, or a pending decision cites as evidence stays until that work closes, whoever made it. Before a job stages a large copy, such as the fresh clone `/deliver` runs or a study clone, check the room left with `df -h /System/Volumes/Data`.
