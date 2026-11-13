---
name: commit
description: Create a conventional commit for tidemark, following its strict format and git rules, with an adversarial pre-flight on the drafted message
argument-hint: "[optional scope hint]"
---

You are creating a git commit for the `tidemark` project. If a scope hint is provided: **$ARGUMENTS**

The commit subject and body follow `.claude/rules/writing-style.md`, and any prose addressed to the user follows that file's Talking to the User section.

The message checks run adversarially, presuming the draft cites a forbidden path, overruns a bullet's word budget, or pads the bullet count until the pre-flight and the bullet audit prove otherwise.

## Approval Before Committing

Do not commit without explicit user approval, because the user reviews all work on `tidemark` before it lands in git. Draft the commit message and the list of files to stage, then present the full plan to the user and wait for approval before running `git add` or `git commit`, since staging ahead of approval is itself overreach per `CLAUDE.md` → Agent Authorization.

Two commits are exceptions, and in each the plan still renders as the message while the commit runs without the modal:

- A commit `/build --no-user` invokes, meaning the build's own commit once every round through its Step 13b is complete, and each revision a fresh builder lands under its `--revise`, wherever `.cache/build/<issue>.json` in the worktree names `"mode": "no-user"`, the `<issue>` being the number leading the branch that `git branch --show-current` prints
- A mechanical merge of `main` into a branch of the user's own, as step 7 of `.claude/docs/git-workflow.md` → Resolving a Mid-Flight Main Merge defines it

A commit the user asks for by typing `/commit` keeps its modal in every mode. A push and every other write to GitHub keep the approval `CLAUDE.md` → Agent Authorization gives them.

## Rules

### Format

```
type(scope): concise description of the change

- First thematic change
- Second thematic change
```

- Types are `feat`, `fix`, `refactor`, `chore`, `docs`, or `test`
- Scopes are the package module the change lives in (*`swot`, `gauges`, `geodesy`, `matchup`, `citations`, `credentials`, `identity`, `pipeline`, `repo`, `services`, `startup`, `storage`*), or `cli`, `docs`, `build`, or `tests`, matching `.github/CONTRIBUTING.md` → Committing
- Title stays lowercase after the prefix, encompassing and descriptive
- Scope is optional when the change is cross-cutting or does not fit a single domain
- Body is a hyphenated list of thematic changes, each opening with a capitalized imperative verb (*"Add", "Wire", "Fetch", "Plot", "Pin"*) rather than the present-tense narration used in PR bodies. The capital-first rule yields only when the bullet's head is a backticked identifier whose natural casing is lowercase (*a bullet opening with `gh issue develop`, `uv lock`, or a snake-case symbol name stays lowercase*) or another token whose lowercase form is non-negotiable. The exception is rare in practice. Include as many bullets as necessary, and prefer more granular bullets over one sprawling one. Keep each bullet near **15 words**, where each backticked code reference counts toward the budget the same as a word, long enough to be specific and short enough to scan at a glance
- A draft that lands on exactly one bullet should drop the bullet entirely and fold its specificity into a more descriptive title. A lone bullet just restates the title at slightly more depth, which is what a stronger title should carry directly. Reach for two or more bullets only when the diff has multiple thematic strands worth surfacing
- Audit each bullet and land on the count the change earns, splitting any bullet that bundles two distinct themes, merging two that restate the same theme, and dropping any that describes something the diff would not stand on its own to mention
- Never hand-wrap a bullet across multiple lines, since each bullet is one physical line. GitHub renders the squashed commit and the PR description with its own wrapping, and manual line breaks become forced soft breaks the renderer cannot reflow
- Omit style-only fixes, documentation-only tweaks, and formatting adjustments from the body unless those are the change
- No `Co-Authored-By` and no Claude Code attribution

### Git Commands

- Inside this skill's own sequence, never use `git -C` and never chain the git commands with `&&`, so `cd` into the worktree first and run `git add` and `git commit` as separate sequential commands whose status is read one at a time, whereas the worktree recipes in `.claude/docs/git-workflow.md` carry `-C .bare` by design. Where a shell's directory resets between calls, as a subagent's does, each of those commands opens on `cd <worktree> &&`, so a hook reads the directory the command runs in
- Always pass the commit message through a single-quoted HEREDOC (*`-m "$(cat <<'EOF' ... EOF)"`*), even for title-only commits. Never pass the message inline with `git commit -m "..."`, because a double-quoted shell string treats backticks as command substitution and any backtick in the title or body (*`` `load_station` ``, `` `DataFrame` ``, file paths, type names*) would trigger an injection or silently strip to empty. The HEREDOC's `'EOF'` quoting preserves backticks literally
- Never stage a file under `data/`, a notebook, a credential, or a scratch file, per `.claude/docs/reproducibility.md`, and read the untracked list for a figure under `docs/pages/figures/` a page embeds, because the figure sits untracked until it is added
- Never add a `Co-Authored-By` line to the commit message
- Never run `git push` without explicit user request

## Procedure

1. If a scope hint names a worktree, `cd` into that directory. Otherwise use the current working directory, and confirm with `git rev-parse --show-toplevel` which worktree it resolves to.

2. Run `git status` and `git diff` (*staged and unstaged*) to see all changes, reading the untracked list closely, because a new test module or a new figure sits untracked until it is added and a commit that omits it pushes the change without its guard while CI stays green for want of a case to fail.

3. Run `git log --oneline -10` and `git log -5 --format="%B---"` to study recent commits. Match the established tone, casing, and bullet verbosity, and on a branch whose only history is the initial commit, fall back to the format rules above.

4. Analyze the changes and draft a commit message following the format above. Consider whether this is a `feat`, `fix`, `refactor`, `chore`, `docs`, or `test`, whether it fits a single scope or runs cross-cutting, and what the thematic changes are for the body.

5. Run a local-path pre-flight, presuming the draft cites a forbidden path until the scan proves otherwise. Scan the drafted message for any path citation, because the commit message becomes the PR description on `main` via squash-merge, which makes it a GitHub-facing asset. Every path referenced in the subject line or body must be returned by `git ls-files`. Run a mental grep against these never-cite prefixes and reject any match: each parent-level tree under `docs/` that `CLAUDE.md` → Hard Rules names (*never the repository's own `docs/`, which is tracked*), `memory/`, `~/Projects/`, `~/Documents/`, `~/.claude/`, and `/Users/`. If a referenced path fails the check, rewrite the bullet to describe the change without the citation, or inline the relevant content.

6. Present the full plan to the user. Show the drafted commit message and the files that will be staged as the turn's final text, then raise the approval modal per `/build` → The Approval Modal, leading with **Run the commit** and carrying **Stop here**. The reply shapes the user types (*"Yes to all"*, *"More bullets than that"*, *"All but #N"*, *"Approved"*) arrive through the modal's auto *"Other"* option, where a reshaping reply redrafts the message and presents it again. Treat message-shape approval and commit-action approval as distinct, so a *"the message looks good"* reply still needs the lead option or an explicit go-ahead before `git commit` runs. Under either exception above, the plan goes out as the message and the procedure continues into step 7 with no modal.

7. On approval, stage the relevant files with `git add` naming each path rather than `git add -A`, since a scratch file in the working tree is not necessarily gitignored. Then commit:

```bash
git commit -m "$(cat <<'EOF'
type(scope): description

- First change
- Second change
EOF
)"
```

8. Run `git status` to verify the commit succeeded.

Do not push and do not amend, because the user handles both separately.
