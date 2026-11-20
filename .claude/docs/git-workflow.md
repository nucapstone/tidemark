# Git Workflow Recipes

The recipes below are the executable procedure for the bare-clone-and-worktrees layout, covering where the artifacts live, how a worktree is created and removed, how a PR is pushed and opened, and the hazards a shared clone carries. The branch, commit, PR, and merge conventions these recipes follow live in `CLAUDE.md` → Git Workflow, the release procedure at `.claude/docs/release.md`, and the issue-dependency procedure at `.claude/docs/issue-deps.md`.

## Repository Structure

| **Path** | **What It Is** |
|---|---|
| `.bare/` | The bare clone, the source of truth, so no worktree is permanent |
| `worktrees/main/` | A worktree on `main`, materialized only when wanted, via `git -C .bare worktree add ../worktrees/main main` |
| `worktrees/<issue>-<slug>/` | One worktree per issue branch `<issue>/<slug>`, dash-separated where the branch is slash-separated |
| `.claude/` | Links into one worktree's `.claude/`, which `mise run workspace:link` writes here so a session started at this level reads what a session in that worktree reads |

The parent `tidemark/` directory is not itself a git repository. `.claude/` is tracked in the repository, so every worktree checks out its own copy and a session launched there reads the paths `.claude/rules/claude-code.md` → The Paths Claude Code Reads names from that checkout. A session launched at the parent reads those paths through the `.claude/` that `mise run workspace:link` links into it from one worktree, and `.claude/hooks/hook.sh` then resolves each payload against the checkout its `cwd` sits in.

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
- `tidemark` and `mise doctor project` then run from that worktree exactly as they do in a plain clone
- `mise run workspace:link` runs again from whichever worktree the level above should link into, and the `workspace` check in `mise doctor project` reports when nothing is linked there or when the worktree it linked into has since been removed

## Documentation Ceremony

GitHub holds every published artifact, so no local copy of one is kept, because a copy that outlives its publication drifts from the version the user edits on GitHub and then misleads whoever reads it next.

| **Artifact** | **Lives** | **Read Back With** | **Local Copy** |
|---|---|---|---|
| An unfiled spec | `docs/unfiled/<slug>.md`, a draft staged in one flat folder for the user's review before `/file` files it, named by a kebab-case subject slug rather than a number | The file itself | Moved out of `docs/unfiled/` by `/file` once the filed issue reads back against it, the filed body becoming the only copy |
| A filed issue's body, labels, milestone | GitHub | `.claude/docs/gh-retrieval.md` | None |
| A PR body | A scratch file under `/tmp` while drafting, then GitHub | `.claude/docs/gh-retrieval.md` | Renamed to end in `.junk` once `gh` returns, for the sweep to remove, per Clearing Scratch below |
| Release notes | GitHub, the list the `🌊 Draft` workflow generates beneath the line `gha:cut` opens them on, published as it stands | `.claude/docs/gh-retrieval.md` | None |
| A milestone description, a comment | GitHub | `.claude/docs/gh-retrieval.md` | None |

The rules governing every draft that passes through disk:

- A spec is written against `.claude/docs/spec-writing.md`, above all its cap on lead length
- A spec is filed, and a filed issue's body replaced, only through `/file` at `.claude/skills/file/`, which runs `drafts:lint` over the draft and reads it against `.claude/docs/spec-writing.md`, raises the approval modal for a new issue while an existing issue's body, title, or blockers change with no modal, wires each `depends` entry as a blocking edge, and reads the issue back, while the Bash hook denies a `gh issue create` or `gh issue edit` whose body goes around it
- A PR body is drafted in the conversation against `.claude/docs/pr-template.md`, linted through `mise run drafts:lint`, and reviewed by the user there before any of it reaches GitHub
- A PR body publishes through a scratch file and `gh pr create --body-file` rather than an inline HEREDOC, because every body opens its sections with `###` anchors and the hard rule in `CLAUDE.md` forbids a `#`-prefixed line after a newline inside any tool parameter. The scratch file lives outside the worktree, so no stray draft can be committed
- A body amended after follow-up commits takes the same path, drafted and presented in the conversation, linted, and only then pushed with `gh pr edit --body-file`, because the conversation is the only review surface a published body has
- In-title issue references stay raw `[12]` in every artifact

## Creating an Issue Worktree

Before the recipe runs, confirm on GitHub that the issue carries an assignee and the open milestone, because the closing PR mirrors both through `gh pr create` under Opening the PR. The recipe below is the only way a worktree is created, so a session never calls the `EnterWorktree` tool. The session addresses the new worktree by absolute path, through `git -C` or a `cd` at the head of each command, since the shell's working directory can reset between calls.

1. Link the branch to the issue from inside `.bare/`, since `gh issue develop` needs a git directory even with `--repo`, and the bare clone is one:

   ```bash
   cd ~/Projects/tidemark/.bare && gh issue develop 12 --name 12/gauge-catalog --base main --repo nucapstone/tidemark
   ```

2. Prove the link landed, because an empty list means the branch is unlinked, which is a genuine error to surface rather than proceed past:

   ```bash
   gh issue develop --list 12 --repo nucapstone/tidemark
   ```

3. Fetch and add the worktree, both carrying `-C` so they run from anywhere:

   ```bash
   git -C ~/Projects/tidemark/.bare fetch origin
   git -C ~/Projects/tidemark/.bare worktree add -b 12/gauge-catalog ../worktrees/12-gauge-catalog origin/12/gauge-catalog
   ```

4. Enter the worktree and create its environment with `mise x -- uv sync`, which builds it from `uv.lock` against the interpreter mise pins. The `[tool.uv]` table in `pyproject.toml` sets `python-preference` to `only-system` and `python-downloads` to `never`, so uv builds on that interpreter or stops with an error, and `UV_LOCKED` in the `[env]` block of `.mise/config.toml` makes the sync refuse a `uv.lock` that lags the manifest rather than rewrite it:

   ```bash
   cd ~/Projects/tidemark/worktrees/12-gauge-catalog
   mise trust
   mise x -- uv sync
   ```

## Removing a Worktree

Removal runs through `/cleanup <issue>` at `.claude/skills/cleanup/`, which resolves the worktree and branch from an issue number, verifies the PR merged and the worktree is clean, and only then runs the two commands below. Reach for the skill rather than the raw commands, because the merge-verification and clean-worktree gates are what make the force `branch -D` safe.

```bash
git -C ~/Projects/tidemark/.bare worktree remove ../worktrees/12-gauge-catalog
git -C ~/Projects/tidemark/.bare branch -D 12/gauge-catalog
```

Where the worktree removed is the one the level above links into, `mise run workspace:link` runs again from a surviving worktree, because the links left at the parent still name a checkout that is gone and the `workspace` check in `mise doctor project` fails until they are repointed.

## Resolving a Mid-Flight Main Merge

When pull requests have merged to `main` since the branch was cut, which happens whenever a teammate's pull request lands first, merge the new `main` into the branch before its own pull request opens or updates. `hooks.bash` returns these steps as the `merge` advisory whenever a `git merge`, `git pull`, or `git rebase` names `main`, other than a merge or a pull run with `--ff-only`, and again on a commit or a `git merge --continue` while the merge is in progress.

1. Run `git fetch origin` and then `git merge --no-ff --no-commit origin/main`, never a rebase, so the branch's own commits keep the hashes already pushed, cited, or read
2. Keep both flags, since without `--no-commit` a merge with no conflicts commits at once under git's default message, and without `--no-ff` a branch with no commits of its own fast-forwards and leaves no merge commit to hold the consolidation
3. Resolve each conflict hunk by hunk, keeping what both sides changed. Never resolve through `git checkout --ours` or `--theirs` on a file, which drops the other side's clean hunks in it, or through `-s ours`, which drops every change `main` made
4. List what landed on `main` since the merge base with `git diff HEAD...MERGE_HEAD`, and sweep the whole tree against it rather than only the conflicted files, since a fact the branch and a pull request that just landed both declare rarely conflicts as text
5. Keep one declaration of each helper, record, constant, fixture, advisory, or fact that the branch and an incoming pull request, or two incoming pull requests, both declare, and have every other place read it
6. Regenerate the rendered pages with `mise run docs:render`, since a page may take a region from a declaration either side changed
7. Run `mise check`, then commit a mechanical merge through `/commit` without its modal, and present any other merge to the user before committing it, naming each hunk that needs a choice about content beside the resolution it proposes. A merge is mechanical where it needs no consolidation under step 5 and either has no conflict or resolves every conflict in one of the ways below, since keeping one of two declarations the branch and `main` both make is a choice about content and reaches the user like a conflicting hunk:

   - Keeping the lines both sides added
   - Rendering a generated file again through the branch's own code
   - Keeping a file the branch retires retired

8. Land the merge as one commit of its own in the form below. Then read it back with `git show --remerge-diff HEAD`, which shows only what the resolution changed, and sweep that output for a duplicate the resolution left
9. Where the branch has an open pull request, mark it a draft with `gh pr ready <N> --undo` before pushing the merge, then mark it ready again with `gh pr ready <N>` where it stood ready before the merge, all without a modal. Every job skips on a draft, so the wait for every check to pass on the pushed head SHA starts once the pull request is ready

These steps run without asking only on a branch of the user's own, so a merge of `main` into a branch a teammate opened, like the pull request's own merge, stays with the user.

```text
chore: take `main` into the branch after <what landed on main> landed

- Take `<sha>`, `<sha>`, and `<sha>` into the branch, conflicting in <count> files
- Keep `main`'s <piece> beside this branch's <piece>
- <One consolidation per bullet, opening on an imperative verb>
- Regenerate <the pages> through `docs:render`
```

Where the merge carried a consolidation worth naming, the title closes on it after an *"and"* instead, such as ``chore: take `main` into the branch and fetch the gauges and the SWOT passes through one `fetch` group``. The first bullet names every commit taken and how many files conflicted, and each bullet after it names one consolidation, one hunk kept from `main`, or one regeneration. A merge commit with no conflict and no consolidation carries the title alone.

## Opening the PR

The push and `gh pr create` below run without a modal per `CLAUDE.md` → Agent Authorization, whereas every other command reaching GitHub waits for approval, and the branch is pushed once `mise check` is green, leaving the full suite to the CI run the push starts, so the pull request is ready only once CI is green on its head SHA, per `.claude/docs/testing.md` → Test Tiers.

1. Confirm the assignee and the milestone the PR mirrors from the issue:

   ```bash
   gh api repos/nucapstone/tidemark/issues/<N> --jq '{milestone: .milestone.title, assignees: [.assignees[].login]}'
   ```

2. Push from inside the issue's worktree:

   ```bash
   cd ~/Projects/tidemark/worktrees/<NN>-<slug> && git push origin <NN>/<slug>
   ```

3. Create a scratch file with `mktemp` and name it in every later command by the path `mktemp` prints, since each Bash call starts a shell of its own and a variable set in one call is empty in the next, where `<suffix>` stands for the characters `mktemp` wrote in place of the `X`s:

   ```bash
   mktemp /tmp/tidemark-<N>-pr-body.XXXXXX
   ```

4. Write the reviewed body to that file, composing the section anchors from a variable so no `#`-prefixed line sits in the tool parameter:

   ```bash
   python3 - /tmp/tidemark-<N>-pr-body.<suffix> <<'PY'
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

5. Lint the draft, open the PR against it, and rename the file to end in `.junk` once `gh` returns, per Clearing Scratch below:

   ```bash
   mise run drafts:lint /tmp/tidemark-<N>-pr-body.<suffix>

   gh pr create --repo nucapstone/tidemark --base main \
     --title '[<N>] <Descriptive title>' \
     --label "<emoji> <label>" \
     --assignee <login> \
     --milestone '<milestone>' \
     --body-file /tmp/tidemark-<N>-pr-body.<suffix>

   mv /tmp/tidemark-<N>-pr-body.<suffix> /tmp/tidemark-<N>-pr-body.<suffix>.junk
   ```

6. Confirm the PR carries the issue's assignee, labels, and milestone, reading the PR number off the URL `gh pr create` returned:

   ```bash
   gh pr view <PR_NUMBER> --repo nucapstone/tidemark --json milestone,labels,assignees
   ```

7. Write the ⚓ Files to Review section above Related Issues, or at the end of a body carrying none, as the weekly bump's does, linking each file the pull request changes under `src/` and `pyproject.toml` to its diff on the Files tab, whose anchor GitHub forms as `diff-` followed by the SHA-256 of the file's path. The script reads the body and the changed files back from GitHub into a fresh scratch file from `mktemp /tmp/tidemark-<N>-pr-body.XXXXXX`, replaces a section an earlier run wrote rather than adding a second, and leaves the section out where the pull request changes none of those files:

   ```bash
   python3 - <PR_NUMBER> /tmp/tidemark-<N>-pr-body.<suffix> <<'PY'
   import hashlib, subprocess, sys
   number, out = sys.argv[1:]
   def gh(*args):
       return subprocess.run(['gh', *args], capture_output=True, text=True, check=True).stdout
   anchor  = '#' * 3
   heading = f'{anchor} ⚓ Files to Review'
   related = f'{anchor} 🪢 Related Issues'
   changed = gh('api', '--paginate', f'repos/nucapstone/tidemark/pulls/{number}/files', '--jq', '.[].filename')
   paths   = sorted(path for path in changed.splitlines() if path.startswith('src/') or path == 'pyproject.toml')
   links   = [f'- [`{path}`](https://github.com/nucapstone/tidemark/pull/{number}/files#diff-{hashlib.sha256(path.encode()).hexdigest()})' for path in paths]
   text    = gh('pr', 'view', number, '--repo', 'nucapstone/tidemark', '--json', 'body', '--jq', '.body').rstrip()
   if heading in text:
       start = text.index(heading)
       end   = text.find(related, start)
       text  = text[:start].rstrip().removesuffix('---').rstrip() + (f'\n\n---\n\n{text[end:]}' if end != -1 else '')
   if links:
       section = '\n'.join([heading, '', *links])
       text    = text.replace(related, f'{section}\n\n---\n\n{related}', 1) if related in text else f'{text}\n\n---\n\n{section}'
   open(out, 'w').write(f'{text}\n')
   PY
   ```

   Then lint the body, replace the pull request's with it, and rename the file to end in `.junk`:

   ```bash
   mise run drafts:lint /tmp/tidemark-<N>-pr-body.<suffix>
   gh pr edit <PR_NUMBER> --repo nucapstone/tidemark --body-file /tmp/tidemark-<N>-pr-body.<suffix>
   mv /tmp/tidemark-<N>-pr-body.<suffix> /tmp/tidemark-<N>-pr-body.<suffix>.junk
   ```

| **Detail** | **Why It Is Load-Bearing** |
|---|---|
| The title is single-quoted | *It backticks its code tokens, which a double-quoted shell string reads as command substitution* |
| The assignee is whichever teammate took the issue, and the labels pass as one `--label` flag apiece | *The PR mirrors whatever the issue already sets* |
| The create call takes the issue's milestone by its title | *`--milestone` resolves open milestones alone, and the one an open issue carries is always open, because `mise run gha:roll` moves every open issue and pull request into the next milestone before it closes the released one* |

## Scratch Work and Shared-Clone Hazards

Every experiment, probe, data sample, and patch starts in a fresh `mktemp -d /tmp/tidemark-<issue>-<purpose>.XXXXXX`, never as a throwaway file in a worktree, the repository root, or `tests/`, because a file made there has to be removed again by hand. The `<issue>-` is dropped for work no issue owns, so `/cleanup` finds a branch's scratch by its number. A background job told to keep its temporary files under `$CLAUDE_JOB_DIR/tmp` uses this directory instead, because the suffix `mktemp` adds already keeps parallel jobs apart, and a job's directory is deleted along with the job while another session may still need the files.

| **Need** | **Recipe** |
|---|---|
| A probe that imports the package | `mise x -- uv run --locked python <path>` from the worktree, so the package's bytecode lands under `.cache/pycache` rather than beside its source |
| A scratch checkout | `git clone --shared` or `git archive` into the scratch directory, never `worktree add` |
| A deliverable for a peer session | A patch or tarball under `/tmp`, which the peer reads within the three days Clearing Scratch below gives it |
| Finding what sits in `/tmp` on macOS | Look under `/private/tmp`, because `/tmp` is a symlink and a `find /tmp -maxdepth 1` sweep reports nothing |
| Whether a directory is still in use | `find <dir> -mmin -90 -print -quit`, which prints a path when anything under it changed in the last 90 minutes. The `find` here is bfs, which rejects a relative `-newermt '-90 minutes'` as an invalid timestamp and exits nonzero, so a sweep that discards errors reads every directory as idle |

Some git operations and the `EnterWorktree` tool alter the shared clone silently, and each has a safe form:

| **Hazard** | **What It Does** | **Safe Form** |
|---|---|---|
| `git fetch --depth=1` from any worktree | Writes `.bare/shallow` and turns every worktree shallow, so a plain fast-forward push is rejected as behind its remote and `git rev-parse --is-shallow-repository` prints `true` | *Smoke-test a depth-fetching command from a scratch clone, and repair with `git fetch --unshallow origin`* |
| The `EnterWorktree` tool | Fails from the parent, which is not a git repository. From inside a worktree it registers a new one under `.claude/worktrees/` on a branch cut from `origin/main`, so the shared clone gains a worktree and a branch that no issue is linked to and no recipe removes | *Create the worktree through the recipe under Creating an Issue Worktree and address it by absolute path* |
| `git checkout <ref> -- <pathspec>`, or the same without the `--` | Stages that ref's tree into the live index without moving `HEAD` and leaves behind the files that ref no longer carries | *`git show <ref>:<path>`, `git ls-tree`, or `git diff <ref> -- <path>`, bracing the variable as `"${ref}:<path>"` because zsh reads a bare `$ref:c` as the `:c` history modifier* |
| A bare `git stash`, a `git stash pop`, or a `git stash drop` or `git stash branch` that names no entry | Reaches a stash stack every worktree and every session shares | *Park work as a temporary WIP commit* |
| A `cd` into a scratch directory joined to the `git` command after it by anything but `&&`, such as a `;` or a newline | Runs that command in the checkout whenever the `cd` fails, so `hooks.bash` judges a shallow fetch, a pathspec checkout, or a stash after it as running there until a later `cd` that no `||` joins names an absolute path, a `~`, or a variable the hook expands to one | *Give the `cd` the directory's absolute path and join it to the command with `&&`, or name that path through `git -C`* |
| A command naming two globs in zsh (*`mv a/* b/* "$S"`*) | Aborts the whole command when either glob matches nothing | *Name the paths or use `find`* |
| `for d in $list` in zsh | Reads a newline-separated list as one word, because zsh never splits an unquoted variable, so a loop over the list matches no path and reports nothing | *Feed the list through `while IFS= read -r d`* |

### Clearing Scratch

No session removes a file, whether its own scratch, a stray file in a worktree, or a file the change drops, because each removal waits on the user's approval. `hooks.bash` therefore denies `rm`, `rmdir`, `unlink`, a `find` that deletes, and a `git clean` that is not a dry run, and names the routes below in its reason. Once a scratch directory's work is done, meaning its figures are quoted, its findings sent, its patch applied, or its report written, the session that made it renames it with `mv "$S" "$S.junk"`, which is a rename rather than a removal.

The sweep in `.claude/hooks/sweep.py` runs whenever a session starts and whenever a turn ends, and removes the project's scratch in a detached process, so neither waits on a large clone:

- Every `/tmp/tidemark-*.junk` entry, at once
- Every other `/tmp/tidemark-*` entry that holds no file changed in three days, which is the rule macOS 14 and later applies to each file under `/tmp` through `tmp_cleaner`, per `man 8 tmp_cleaner`, and which the sweep applies on Linux and under WSL 2 as well

The sweep keeps an entry changed in the last 90 minutes, and one a spec under the parent-level `docs/unfiled/` names, whatever its age. `/cleanup <issue>` runs the same sweep for one issue once its pull request merges, removing that issue's scratch whatever its age. The limits the sweep reads sit in the `[scratch]` table of `.claude/hooks/advice.toml`.

| **What** | **Where It Goes** |
|---|---|
| A session's own scratch under `/tmp/tidemark-<issue>-*`, whether a directory holding a study clone or a staged corpus, or a PR body draft | Renamed to end in `.junk` once its work is done, and otherwise left for the sweep once three days pass with nothing in it changed |
| A stray file a session left in a worktree | Moves into a fresh scratch directory with `mv` |
| A tracked file the change removes | Moves into a fresh scratch directory with `mv` as well, which leaves the deletion unstaged for `/commit`. `git rm` would stage it ahead of the commit plan `/commit` presents |
| A measurement arm | Nothing is left to clear, because an arm runs in the issue's worktree against the dependencies already installed there, whereas a fresh clone would need a second full install of `node_modules` and `.venv` |
| A worktree's `.venv/`, `.cache/`, `docs/node_modules/`, and `docs/.vitepress/dist/` | With the worktree, through `/cleanup` once its PR merges |

The macOS cleaner deletes file by file, so a scratch clone nobody touches for three days is left half deleted rather than gone. Anything that has to outlive three untouched days, such as a patch a peer session has not read yet or a file an unfiled spec, an open review, or a pending decision cites as evidence, therefore lives outside `/tmp`, under the `.cache/` of the worktree the work happens in, which `.gitignore` excludes. Before a job stages a large copy, such as a study clone, check the room left with `df -h /System/Volumes/Data`. A session that starts on a data volume with less free space than the floor the `[scratch]` table sets is told so, with the largest scratch entries named beside their sizes and each worktree's build folders named after them, because a volume that fills stops every build on the machine.
