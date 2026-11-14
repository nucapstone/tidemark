---
name: deliver
description: Prepare the delivery artifacts for a completed issue, adversarially comparing the implementation against its spec, proving the six-month rule from a fresh clone, drafting the PR body and keeping only the notes no Key Changes bullet can absorb, and running the publish recipe (push + `gh pr create`) once its gate passes
argument-hint: <issue number, e.g. 12>
---

You are preparing the delivery artifacts for a completed `tidemark` issue. The issue number is: **$ARGUMENTS**

Paths for this issue:

- Worktree, found with `git -C ~/Projects/tidemark/.bare worktree list` (*look for the branch matching `$ARGUMENTS/<slug>`*)
- Issue spec, read off GitHub with `gh issue view $ARGUMENTS --repo nucapstone/tidemark --json title,body,labels,milestone`
- PR body, drafted in this conversation and published from a scratch file under `/tmp`, renamed to end in `.junk` once `gh` returns

GitHub holds every published asset, so the spec is read back with `gh` rather than from a local copy, and the PR body reaches GitHub through `gh pr create --body-file` from a scratch file under `/tmp`, because a body inlined in a HEREDOC embeds `###` section anchors after newlines, which `CLAUDE.md` → Hard Rules forbids in any tool parameter. The retrieval recipes live at `.claude/docs/gh-retrieval.md`. All git commands run inside the issue's worktree.

Run every step this skill names, in sequence, exactly as written. Never abridge, reorder, or improvise on the procedure, and never skip a gate or approval it specifies.

This skill writes for both audiences `.claude/rules/writing-style.md` separates. The PR body is published prose and takes the full conventions, whereas a summary to the user takes the narrower set at Talking to the User. Never shorten the body because a summary runs short.

The skill's checks run adversarially, presuming the implementation departed from the spec somewhere, the clone will not reproduce, and the draft carries a citation or style violation the mechanical lint misses, so Step 2's comparison, Step 3's clone, and Step 6's cross-check exist to prove otherwise rather than to confirm the delivery is ready.

## Never Cite a Local Path

Never cite local, non-tracked paths in the PR body. This is the hardest rule in `CLAUDE.md`'s Hard Rules section and the one this skill exists to enforce. Every parent-level tree under `docs/` that `CLAUDE.md` → Hard Rules names, `memory/`, and every other parent-level artifact is off-limits from PR content, whereas the repository's own `docs/` is tracked and a citation of it is legitimate. The PR body must be fully interpretable from the repository alone, meaning only paths returned by `git ls-files` may appear in it. `#N` references to GitHub issues are fine.

## Step 1: Read Context

Read these in parallel:

1. The issue spec, which is the filed issue body, via `gh issue view $ARGUMENTS --repo nucapstone/tidemark --json title,body,labels,milestone`
2. The PR body already on GitHub if this issue's PR is open, via `gh pr list --repo nucapstone/tidemark --state all --search "$ARGUMENTS in:title" --json number,title,body`
3. The two most recent merged PR bodies, read for section order and bullet shape alone, via `gh pr list --repo nucapstone/tidemark --state merged --limit 2 --json number,title,body -q '.[] | .body'`. Their Implementation Notes are not a reference, because a merged corpus tends to carry behavior-summary sections that the bar in Step 4 rules out, so reading them as a model is what produces the drafted note that has to be cut
4. `CLAUDE.md` sections covering Hard Rules and Git Workflow (*specifically PR title format*), `.claude/rules/writing-style.md`, `.claude/docs/git-workflow.md` for Documentation Ceremony and Opening the PR, `.claude/docs/pr-template.md` for the body template, and `.claude/docs/reproducibility.md` for the six-month rule

Then, inside the issue's worktree:

5. Run `git log --oneline main..HEAD` to see the commit history on the branch
6. Run `git diff main --name-only` to see all files changed relative to `main`
7. Read the source and test files that were added or modified
8. Run `git status --porcelain` and stop on any output, because a delivery never carries uncommitted work
9. Fetch the issue's assignee and milestone, since the PR mirrors both, via `gh api repos/nucapstone/tidemark/issues/$ARGUMENTS --jq '{milestone: .milestone.title, assignees: [.assignees[].login]}'`
10. Read `.cache/build/$ARGUMENTS.json` where the worktree carries one, which is the log `/build --no-user` leaves of every choice it made in the user's place, per `/build` → Mode Selection → Unattended Mode

Every step below reads against that context, so understand what was built before drafting anything.

## Step 2: Compare Implementation Against the Spec

Work the comparison adversarially, presuming the implementation departed from the spec somewhere and hunting for the divergence, because a reader who reads to confirm compliance rubber-stamps the requirement that was quietly dropped. This runs as a correctness check on the delivery rather than as material for the PR body, so what it turns up decides whether the work is ready rather than what the body says about it. For each requirement in the issue spec, classify into one of three categories:

- Met as written, where the implementation satisfies the requirement exactly
- Departed, where the implementation achieved the goal differently, or the requirement no longer applies in the form it was written
- Not met, where the requirement was not addressed

A clean comparison does not skip Step 4, because a note earns its place on its own terms rather than on a divergence this step happened to find.

If any requirement was not met, stop and surface it to the user before proceeding. The PR is not ready.

## Step 2a: Adjudicate the Claims

This step runs only where the branch adds a page under the repository's `docs/` or analysis prose, since the review exists to hold new content against the precedent the repository already carries. An infrastructure or tooling branch skips it, and `/build` → Step 13b applies the same test, so a change reviewed there is not reviewed again here.

Where it does apply, invoke `/adjudicate` via the `Skill` tool with the branch's changed files as scope, before the body is drafted. `/adjudicate` → Step 3 sets out how the reading runs.

Each returned disagreement then faces one further judgment this skill owns. A disagreement the branch took deliberately is a departure rather than a defect, so it becomes a candidate Implementation Note and enters the Step 4 roster, where it faces the same two tests every other candidate note faces and is dropped unless no Key Changes bullet can absorb it. A disagreement the branch did not intend is a defect to fix on the branch through `/commit` before the body is drafted, exactly as a Step 2 requirement that was not met is. A gap in the account is a page to write rather than a note to draft, so it lands under the repository's `docs/` or in the docstring the sentence belongs to.

## Step 3: Prove the Six-Month Rule

Before a single word of the body is drafted, clone the branch into a fresh temporary directory outside the workspace and run the commands **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives under `mise x --` with `FORCE_COLOR`, `CLICOLOR`, and `COLORTERM` unset and `TERM=dumb`, per `.claude/docs/reproducibility.md` → The Six-Month Rule. The reproducibility claim then rests on a tree the grader could have cloned rather than on the worktree this session edited:

```bash
scratch=$(mktemp -d /tmp/tidemark-$ARGUMENTS-repro.XXXXXX)
git clone --branch <branch> ~/Projects/tidemark/.bare "$scratch/repo"
cd "$scratch/repo" && unset FORCE_COLOR CLICOLOR COLORTERM && export TERM=dumb
mise trust && mise install && mise x -- tidemark
VERIFY_STAMPS=~/Projects/tidemark/worktrees/<NN>-<slug>/.cache/verify mise stamp
```

The clone reads the branch from the bare clone, so a branch not yet pushed still reproduces. `mise stamp` runs `mise verify` unless a passing run already holds the same key, meaning the tree on disk, the tool versions, the platform, and the day, and records each passing run in the worktree's `.cache/verify`, so a second delivery of an unchanged commit installs and runs `tidemark` again without a second full sweep. That sweep is the one full local run a delivery keeps, and it waits in the foreground with no worker count, per `.claude/docs/testing.md` → Heavy Runs. Where the branch adds a fetch task or a figure builder, run that task and diff the regenerated figures under `docs/pages/figures/` against the committed ones. A figure that differs only in typeface passes, whereas a figure that differs in data or layout, a fetch that fails, or an import that fails is a finding to fix on the branch before continuing, and the fix goes through `/commit`. Once the clone reproduces, rename it by the path its `mktemp` printed, as `mv /tmp/tidemark-<N>-repro.<suffix> /tmp/tidemark-<N>-repro.<suffix>.junk`, keeping only a path an open review cites, per `.claude/docs/git-workflow.md` → Clearing Scratch. This clone runs once, before the push, and never again after the push or the merge.

## Step 4: Choose What the Notes Carry

A note faces two tests in order and survives only by passing both. First, does a reviewer have to know the point before reading the diff. Second, can a Key Changes bullet carry it neatly, wherein a yes folds what the note holds into that bullet and drops the note, a test run by writing the note as one clause of the bullet nearest it and keeping the note only when that clause will not fit, per `.claude/docs/pr-template.md` → Keeping a Note. Failing either deletes it rather than shortening it, however interesting the fact it carries. Where a note does survive, fold it into the PR body's 🔭 Implementation Notes when drafting in Step 5, with one `####` subsection in Title Case. Write it as a self-contained account of the code and never cite the spec, the issue, or what was asked for, because the reviewer reads the body against the diff rather than against a document they cannot open. Vary the phrasing note to note and never repeat an opener across two notes in one body, since leading with the current reality (*"The ERDDAP client never reaches the stakeholder's stations, because..."*) reads as well as any other opening. Lead with what changed, then name the tradeoff it makes or the boundary it draws around what the code guarantees. If nothing survives, the Implementation Notes section is omitted entirely.

The one note that reliably earns its place here is a data-access constraint the grader has to know before running the commands **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives, such as a file the stakeholder provides by hand or a credential the fetch task reads from `~/.netrc`.

## Step 5: Draft the PR

The weekly bump takes the one fixed body at `bump.md` beside this skill, written into the Step 6 scratch file with each `<version>` replaced by the version `mise bump` wrote (*`sed "s/<version>/0.5.0/g" .claude/skills/deliver/bump.md`*), so it drafts nothing and keeps no note. That body names no issue, because the branch `gh issue develop` created for the bump issue links the pull request to it, and the merge closes it.

Every other PR body is drafted in this conversation following the template at `.claude/docs/pr-template.md` and the content rules at `.claude/docs/spec-writing.md`. The body is exactly what the scratch file behind `gh pr create --body-file` carries, so it opens on its first section while the title and labels are passed as their own flags:

- Title mirrors the filed issue's title verbatim behind an `[N]` prefix. No 🌊 in the title, because the wave lives in the body's Quick Summary anchor instead
- Labels mirror the filed issue's labels unless scope has genuinely changed, passing as one `--label` flag apiece
- Single `---` dividers separate sections
- Section anchors run in order 🌊 Quick Summary, 🗺️ Key Changes, 🔭 Implementation Notes (*optional*), ⚓ Files to Review (*written once the pull request has its number, per Step 7*), 🪢 Related Issues
- All sub-headers (*`##`, `###`, `####`*) use title case
- Key Changes bullets use active present-tense verbs (*"Adds", "Wires", "Fetches", "Plots"*), with a blank line between each bullet so they render as separate visual blocks, naming the function, file, column, or task each one touches, and carrying only the changes `.claude/docs/pr-template.md` → Choosing the Key Changes keeps, so a test, a helper rename, or an instruction-file edit is named inside the bullet of the change it supports, and each bullet is one sentence that stops at the change and its effect
- Quick Summary opener varies the verb. Prefer the verb from the issue-spec title (*`Stand up` becomes "Stands up", `Build` becomes "Builds", `Wire` becomes "Wires"*). If the issue verb doesn't fit, reach for *"Introduces"*, *"Ships"*, *"Delivers"*, *"Establishes"*, or *"Brings online"*
- Writing style carries no em-dashes, no colons or semicolons as clause connectives (*use "meaning", "in that", "whereas", "because", "resulting in", "such that", "wherein"*), no *"namely"* as a connective, and no anthropomorphized code or tools (*nothing "wants", "asks for", or "cares"*). Italicize parenthetical asides as `(*like this*)`. Italicize *Tidemark* (*the project*) in body prose, while `tidemark` the package and command stays as code. Inline code for identifiers, file paths, type names
- Register fails in two opposite directions and both disqualify, per the paragraph below and the worked example at `.claude/docs/pr-template.md` → Plain Sentences Carrying Real Names
- Wherever the body names a choice the build's log records, it states that choice as the change's own (*"The reader stays hand-written, since the parser adds a dependency"*), crediting it neither to the build nor to the user, per `.claude/rules/writing-style.md` → The Process Stays Out

**Compressed jargon** stacks three or four modifiers into a name for something the sentence never introduced (*"the pre-interpolation datum-shift residual"*), abbreviating a paragraph the reader never got. **Going vague to escape it** is the more damaging failure because it reads smooth, wherein *"improves how the matchup handles gaps"* and *"a fix to the height logic"* tell a reviewer nothing checkable against the diff and leave them asking which function and which column. Symbol names, type names, column names, task names, and file paths all stay, since naming `load_station`, `sel(method="nearest")`, and `py:cover` is precision rather than jargon. Write the sentence you would say aloud to another engineer, which stays fully technical while sounding like speech

**Implementation Notes keeps only what a reviewer has to know before reading the diff and what no Key Changes bullet absorbs, so it defaults to absent and most PRs ship without it.** A drafted note passes both questions from Step 4 or it goes, because a fact that is interesting, hard-won, or expensive to discover is still not a fact this section exists to hold. The usual failure is a true and well-written paragraph that a bullet could have carried in a sentence.

Two shapes recur and both are deletions rather than rewrites:

- A summary of how the code behaves, however it was measured. A matchup run's pair counts, a before-and-after residual tally, a note that nothing regressed, and a verification report of any kind all describe behavior and none of them is essential.
- A note the diff already answers, covering a design choice the code makes obvious, a bullet restated at greater length, alternatives considered and rejected, and any accounting for why a file went untouched, since the absence of an edit is not a change.

When a note clears the bar, give it a `####` subsection in title case. Read `.claude/docs/pr-template.md` → Exemplars and Their Omissions before drafting one, since the machinery each exemplar leaves unmentioned is the more useful half of the lesson.

Judge one note at a time rather than the section as a whole, because reading the notes as a group raises the wrong question. Reviewing them as a group raises the question of whether the section runs too long, which consolidation answers, whereas each note on its own faces the two questions that decide it. Before drafting the body, write the roster of candidate notes with a one-line verdict apiece naming which test it failed or why it cleared both, and carry only the survivors into the draft:

```
The station list comes from the catalog  -> CUT, restates a Key Changes bullet
Interpolation uses the gauge cadence     -> CUT, restates a Key Changes bullet
Two builders moved to figures            -> CUT, narrates a defect found during the build
Pair counts per station                  -> CUT, a behavior summary
Stakeholder file placed by hand          -> KEEP, a data-access constraint no bullet holds
```

A roster landing on all-CUT is the common outcome and the section is then absent, which is what most PRs ship.

When the implementation introduced code that is genuinely hard to test (*a network fetch against NASA Earthdata, a credential prompt, a platform-specific path*), surface that in Implementation Notes and explain whether the code isolates the network call behind a function the tests replace, or marks the branch with a coverage exclusion. The project gates coverage at **95%** on the project total through `fail_under`, so a reviewer seeing a coverage failure on an otherwise-reasonable PR should be able to read the Implementation Notes and understand the constraint without asking. This is the lone carve-out from the two tests above, and it stays narrow, meaning it covers what the coverage gate cannot reach rather than what the test suite found.

## Step 6: Pre-Flight the PR Body

Before presenting the draft to the user, lint the PR body mechanically, then run the git-tracked cross-check for any path the lint cannot reach. Presume the draft carries one violation the lint will catch and one it cannot, so the cross-check runs even when the lint prints `clean`.

1. Create a scratch file outside the worktree with `mktemp`, and name it in every later command by the path `mktemp` prints, since each Bash call starts a shell of its own and a variable set in one call is empty in the next. Write the body there with the section anchors composed from a variable, per the recipe at `.claude/docs/git-workflow.md` → Opening the PR. Then run the lint on that file, which checks what `.claude/docs/pr-template.md` → The Lint describes. The lint prints `clean` and exits zero on a clean draft, and otherwise prints one `<path>:line: kind (token) -> snippet` line per finding and exits nonzero, so fix each one in the file before continuing, where `<suffix>` stands for the characters `mktemp` wrote in place of the `X`s:

```bash
mktemp /tmp/tidemark-$ARGUMENTS-pr-body.XXXXXX
```

```bash
mise run drafts:lint /tmp/tidemark-$ARGUMENTS-pr-body.<suffix>
```

The same lint reads an unfiled spec (*`docs/unfiled/<slug>.md`*) as a spec and adds the checks `.claude/docs/spec-writing.md` → The Checks a Spec Takes names, which `/file` runs before filing it, and `-` reads a draft from stdin where no file exists yet.

2. For each remaining backticked path in the body, confirm it is tracked from the issue's worktree, because a path that looks in-repo (*`src/tidemark/sources/gauges/typo.py`*) yet is untracked clears the lint and must still not ship:

```bash
git ls-files | grep -F <path>
```

3. If any path is not in `git ls-files`, either inline the content the citation was carrying or rewrite the sentence to not need the citation.

The lint already covers every local path `.claude/docs/pr-template.md` → The Lint lists, skipping external URLs and runtime cache paths, so the `git ls-files` cross-check carries anything outside that set (*a bare `memory/` citation, an untracked in-repo path*). GitHub issue numbers (*`#3`, `#6`*) and tracked in-repo paths (*`src/tidemark/tooling/cli/login.py`, `pyproject.toml`, `.mise/config.toml`, `docs/pages/index.md`, `.github/README.md`*) are fine.

## Step 7: Present the Publish Recipe

Present the draft and the recipe together in one message, the body rendered once as the exact Markdown the scratch file holds and the recipe's commands beneath it. The `--body-file` call carries only the path, so the rendered body is what the user reviews and the recipe is what publishes it. The recipe follows `.claude/docs/git-workflow.md` → Opening the PR. A push of the issue branch, `gh pr create`, and the body edit the recipe ends on run without a modal per `CLAUDE.md` → Agent Authorization, so the message sets out what is about to publish and the recipe runs in the same turn.

Lead with what the recipe itself does not carry:

1. A one-sentence summary of spec versus implementation (*"All requirements met as written"* or *"N requirements met, M departed"*)
2. The Step 3 result, naming the scratch clone and that `mise stamp` and the named tasks reproduced every figure
3. The assignee and the milestone the PR mirrors from the issue, and confirmation that the Step 6 lint printed `clean` and that every cited path returned from `git ls-files`
4. Any reversal from an earlier position in the conversation, such as a drafted note dropped once a Key Changes bullet absorbed what it carried
5. Where the build ran under `--no-user`, every entry in its log as one numbered list, each decision beside the options the build weighed and the one it took, each contradiction with the findings behind it, and each merge note, so the user reverses any entry through a later commit on the branch before the merge

Then show the recipe in three parts, the push, the create call reading the linted scratch file from Step 6, and the edit writing the ⚓ Files to Review section from the number the create call returns, per `.claude/docs/git-workflow.md` → Opening the PR, which every pull request takes, the weekly bump included:

```bash
cd ~/Projects/tidemark/worktrees/<NN>-<slug> && git push origin <NN>/<slug>
```

```bash
gh pr create --repo nucapstone/tidemark --base main \
  --title '[<N>] <Descriptive title>' \
  --label "<emoji> <label>" \
  --assignee <login> \
  --milestone '<milestone>' \
  --body-file /tmp/tidemark-<N>-pr-body.<suffix>

mv /tmp/tidemark-<N>-pr-body.<suffix> /tmp/tidemark-<N>-pr-body.<suffix>.junk
```

The title is single-quoted, because it backticks its code tokens and a double-quoted shell string would read those backticks as command substitution and strip the token silently. The body is passed as the scratch file rather than inline, named by the path Step 6's `mktemp` printed. The `mv` renaming it runs the moment `gh` returns, so the sweep removes the file once the turn ends and the filed PR is the only copy. Multi-label PRs repeat `--label` per label, and the assignee is whichever teammate the issue carries.

The milestone passes by its title through `--milestone`, which resolves open milestones alone, and the one an open issue carries is always open, because `mise run gha:roll` moves every open issue and pull request into the next milestone before it closes the released one.

Then run the recipe's commands in order, with no modal, per `CLAUDE.md` → Agent Authorization. A build under `--no-user` has stopped at its commit by this point, so the session supervising it runs this skill, per `/build` → Mode Selection → Unattended Mode. Once the commands return, verify with `gh pr view <N> --json milestone,labels,assignees` and report the returned PR URL. Rename every other scratch directory this delivery made the way Step 3 renames its clone. If the push reports `Everything up-to-date` because the branch was already pushed, proceed straight to `gh pr create`.

The delivery then ends on a readiness report rather than on a merge, because the user merges every pull request and no agent runs `gh pr merge`, per `CLAUDE.md` → Hard Rules. Read each line of it live, right before the report, since a pull request's state changes as other branches merge, and name each pull request and issue by its link, per `.claude/rules/writing-style.md` → Linking Pull Requests and Issues:

1. The pull request's head commit
2. Each check row's conclusion
3. `mergeable` and `mergeStateStatus`, where `DIRTY` means GitHub runs no check on the pull request until `main` comes in
4. The approvals `.github/rulesets/main.json` requires, beside `reviewDecision`
5. Each issue the closing issue's `blockedBy` lists, with its state, per `.claude/docs/gh-retrieval.md` → Reading an Issue's Dependencies
6. The issues `closingIssuesReferences` resolves to
7. Whether the pull request is ready, which it is only once no open row in `.cache/decisions/pending.md` holds it, per step 4 of the desk skill, `~/.claude/skills/desk/SKILL.md`, and every check row passed on the head commit of line 1, a row still running leaving it not ready and a failing row going back to a fresh builder as a finding, per `/build` → Step 14a

```bash
gh pr view <N> --repo nucapstone/tidemark \
  --json closingIssuesReferences,headRefOid,mergeStateStatus,mergeable,reviewDecision,statusCheckRollup
```

## Step 8: Refresh the Data Cheat Sheet

The team's Data Cheat Sheet is a claude.ai artifact at https://claude.ai/artifact/6cFdL3dM7gsWDounSWQZAQ, setting out where each piece of the data comes from, the command that fetches it, and the open issues that bring in the rest. Once the user reports the PR merged, read the sheet through the Artifact tool's `read` action at that address. Where the read names this account a writer, bring the sheet up to date with what the merge changed in its data picture. Where it names no writer or cannot open the sheet, as from an account other than the one holding it, write the update the sheet would have taken into the session's handoff file instead, per `.claude/CLAUDE.md` → The Handoff File, as one row of its Open Work table listing each change, so the session that next reaches the sheet applies it.

The sheet holds the data picture and nothing else, so an update stays inside what it already sets out:

- A data source, a folder under `data/`, the command that writes it, or an item's gap the merge changed
- The state of each open issue the sheet lists, read live through `gh`, so an issue the merge closed leaves the open work and its data joins what is on disk to use
- The commit on `main` and the date the sheet says it was checked against, moved to the merge

A merge that changes none of these, such as a change to tooling, the site's design, or the instruction files, leaves the sheet as it stands and adds nothing to the handoff file. An update never adds a section, restyles the page, or describes anything outside the data, and it republishes to the same address through the Artifact tool's `url`, keeping the title and every link the team shares.

## Step 9: Post-Merge Cleanup

The PR now lives on GitHub awaiting review and squash-merge, which the user handles. This skill does not end at the open PR. Once the user reports the PR merged (*"merged", "this is on main now", "cleanup", or similar*), invoke the `cleanup` skill with this issue number to remove the worktree and delete the local branch:

```
/cleanup $ARGUMENTS
```

The `cleanup` skill verifies the merge, checks the worktree is clean, runs `git worktree remove` + `git branch -D` against the bare clone, and clears the scratch the issue's sessions left under `/tmp`. Do not run those commands inline from here, because the cleanup skill carries the merge-verification and clean-worktree gates that make the force-delete safe. If the user has not yet reported a merge when delivery wraps, stop at the open PR and leave cleanup for when the merge lands.
