---
name: build
description: Implement a `tidemark` issue end-to-end inside its worktree, in the shape the user actually steers, working through a task list, probing the canonical approach and sourcing its citations, hunting installed primitives, implementing one function and one test at a time, running adversarial multi-round tightening with deepening pattern recognition until the yield turns cosmetic, running the style and writing-style cross-checks, auditing test coverage against the spec, running `mise check` once, and gating the `/commit` and `/deliver` handoffs behind a Proceed modal. Round `--polish` to skip implementation and run only the quality rounds against code already committed on the branch, `--revise` to carry a fresh builder on from the log of a stopped one, and `--no-user` to run every round unattended, commit locally, and stop for the review the session supervising the build runs.
argument-hint: <issue number, e.g. 12> [--polish] [--revise] [--no-user]
arguments: [issue]
---

Arguments: **$ARGUMENTS**, where the issue number comes first, ahead of any flag, because the skill's one named argument takes the first word given. After it, `--polish` runs the polish mode below, `--revise` starts a fresh builder on what its log holds, `--no-user` runs any of them unattended, and anything else runs the full sequence from Step 1.

Paths for this issue:

- Worktree, found with `git -C ~/Projects/tidemark/.bare worktree list` (*look for the branch matching `$issue/<slug>`*)
- Issue spec, read off GitHub with `gh issue view $issue --repo nucapstone/tidemark --json title,body,labels,milestone`

GitHub holds the filed spec, so it is read back with `gh` rather than from a local copy, following the recipes at `.claude/docs/gh-retrieval.md`. Every build command runs inside the worktree after a `cd`.

This skill writes for both audiences `.claude/rules/writing-style.md` separates. The docstrings, the README and `docs/` prose, the commit-message draft, and the PR body are published prose and take the full conventions, whereas a findings list, a round report, and any summary to the user take the narrower set at Talking to the User.

The posture throughout is adversarial, wherein every findings-driven round opens from the presumption that the work, whoever wrote it, contains the defects of speed, the overlooked primitive, the untaken compaction, the unverified claim, the duplicated shape, and hunts for them rather than confirming the work holds up.

---

## Recognizing the Kickoff

The user invokes this skill in response to one of their canonical opener shapes:

- *"build that out in full, following the project's idioms"*
- *"build out the ticket fully idiomatically"*
- *"Add a worktree for N and build out the ticket fully idiomatically"*
- *"code N in full"*
- *"build N"*

What the opener implies, even when unsaid:

1. Read the memory bodies matching the work before touching code, per Step 2
2. Read `.claude/docs/python-style.md` *"scrupulously"*, since that word recurs in their kickoffs and sets the bar
3. Run `/style` after the code lands
4. Run `/tighten` for multiple rounds, going deeper each time, until a round's whole yield leaves the code unchanged, per Critical Rule 13
5. Skip drafting a written plan unless the spec is genuinely ambiguous, because the task list from Step 1 serves as the plan
6. Skip asking for permission to start, since the task list itself serves as the request

The most common follow-up turn after a tightening round arrives verbatim:

> *"Repeat the process and search even more aggressively for compacting idioms. Assume we missed some existing method/object/call pattern from our packages with every snippet of logic. Don't try to add minimal helpers, try to find primitives we overlooked."*

Treat **3 tightening rounds** as the floor rather than the ceiling, with the loop continuing while a round still changes code, per Critical Rule 13.

---

## Critical Rules

These rules supersede the procedure below wherever the two conflict.

1. Never edit the issue spec, so where the spec is wrong, vague, or out of date, add a line to a running departure note that `/deliver` folds into the PR body's Implementation Notes at delivery time. Do not edit the filed issue body on GitHub during the buildout, and do not offer to, since the answer is always the departure note.

2. Every fact and every choice is verified, meaning a threshold, a search radius, a datum transform, a tide correction, and a model choice each trace to a source a student could have found and nothing is composed to fill a gap. A choice that advances the research is cited, framed as research rather than asserted as domain knowledge, and checked in order against the class materials read off `nucapstone/fall-2026`, the official documentation of the library or the data product that owns the technique (*the SWOT product description documents, the NOAA CO-OPS datum pages, the NGS geoid model pages*), and a reputable paper, each verified to say what is claimed. The class's own policy reads *"Don't trust; verify"* and *"Own what you submit"*, and the user has to walk the instructor and the stakeholder through every line.

3. Present tightening findings before applying them, because every tightening round ends with a numbered list of findings rendered in the response body, and approval comes before any edit. Raise that approval through an `AskUserQuestion` modal rather than waiting for typed text, following the shape in **The Approval Modal** below, so the common case clears on a single Enter and the freeform replies the user has always used (*"All but #3", "Yes to both"*) arrive through the modal's auto *"Other"* option. Never apply a finding before the findings list has rendered and the modal has returned a selection. Under `--no-user` the list still renders in the response body before the first edit, and the round takes **Approve all** in the modal's place, raising neither `AskUserQuestion` nor its nudge, per **Mode Selection** → Unattended Mode.

4. Commit on the issue's own branch alone. Routine local work (*editing files, running tests, `uv sync`, `mise check`, a fetch task*) proceeds without approval, and `git add` and `git commit` on an issue or release branch run under the standing approval `CLAUDE.md` → Agent Authorization gives, while a build still lands its commit through `/commit`, which shows its plan as a message before committing. Under `--no-user`, `/commit` lands the commit once every round through Step 13b is complete, and again for each revision a fresh builder lands under `--revise`, whereas every write to GitHub keeps the approval `CLAUDE.md` → Agent Authorization gives it in either mode.

5. Apply the style guides as you write, so `.claude/docs/python-style.md`, `.claude/rules/code-comments.md`, and `.claude/rules/writing-style.md` govern each line as it is written and `mise format` settles mechanical form, whereas the vertical alignment and the singleton rule the formatter gives the Python are kept by hand in the project's TOML, YAML, and bash frontmatter. The Step 11 `/style` cross-check is a safety net rather than the first line of defense.

6. Read every figure and every table the build writes before the README or a `docs/` page quotes it, always opening the rendered image under `docs/pages/figures/` and confirming the picture supports the claim. Never chain a figure task into a commit blindly. A figure rendering output the round did not intend is a finding about the implementation rather than an artifact to commit.

7. No comments that restate the code, in that comments and docstrings state logic rather than motivation, so the why goes to the PR body's Implementation Notes instead. A `#` comment lands only where a line makes a non-default choice, no multi-paragraph docstring, no *"added for X"* references, no emojis. Full rules at `.claude/rules/code-comments.md`.

8. Tone-shift is a hard stop, so if the user's reply contains profanity, *"every fucking time"*, *"Are you serious?"*, *"So stupid"*, *"ridiculous"*, *"What a waste"*, or any escalation, halt the current action immediately. Re-read the most recent two memories that match the topic of the correction, then surface what was about to happen and why it was wrong. Do not continue the action that caused the escalation.

9. Cap commit-message body bullets at **~15 words**, with a backticked token counting as one word, mirroring the budget `.claude/skills/commit/SKILL.md` enforces.

10. Drop one-bullet commit-message bodies, so a draft body landing on exactly one bullet folds that detail into a more descriptive title and ships title-only, since the lone bullet just restates the title at slightly more depth, the same rule `.claude/skills/commit/SKILL.md` carries.

11. Doubt every empty result at once, because a round or a dispatched subagent that comes back with zero findings is never trusted on the first sweep. Re-run it at once with sharper cross-file and cross-function scrutiny, re-deriving the roster, re-reading every file in full, and assuming a missed primitive or duplicated shape hides in a snippet the first sweep skimmed across a function or module boundary. A round counts as converged only after a second scrupulous round also returns empty. This binds the skill's own rounds and every `Explore` or `general-purpose` subagent prompt alike.

12. Run every round and step in sequence, and never let a search substitute for them. Each round below is its own present-then-approve round, run one at a time against a freshly re-derived roster:

    - Phase A
    - Rounds 1, 2, and 3
    - Every further round until the loop stops per Critical Rule 13
    - Cruft round 2
    - The primitive round
    - The decomposition round
    - The config round
    - The object round
    - The `/style` and writing-style cross-checks
    - The coverage audit
    - The claims adjudication through `/adjudicate`
    - The review under `--no-user`, which the session supervising the build runs once its builder stops, per Step 14a

    Never collapse, batch, reorder, or skip them, and never jump ahead to a later step on the presumption an earlier one is a no-op. A `Workflow`, an `Explore` fan-out, or any single comprehensive search is a search aid that feeds at most one round, leaving every remaining round to still run on its own afterward. Running one exhaustive sweep and treating the round sequence as satisfied is a hard violation ranking beside applying-before-presenting. When unsure whether a round applies, run it and report the actual result rather than reasoning it away.

    Two tells say the sequence collapsed. The first is a batch `TaskUpdate` moving more than one round-task to `completed` in a single message, or a single write moving more than one of the log's `tasks` to `completed` in a background build. The second is a claim that *"X already ran during Y, so that round is covered"*, wherein `mise check` or one `/tighten` is offered to discharge a named round, because the rounds are different lenses rather than re-looks at one surface, and a prediction that a round will be empty is the signal to run it.

13. Stop the tightening loop on yield rather than on zero, so Rounds 1 through 3 always run, every round after them runs while the previous round changed code, and the loop ends at the first round whose entire yield sits below the code-changing threshold, covering a docstring or README wording change, a departure-note paragraph, a figure caption, and anything else that leaves every Python statement as it stood. That round still runs in full, still renders its findings, and still gates through the consolidated cosmetic gate Critical Rule 14 describes, and it is simply the last one.

14. Batch the cosmetic gates, so a round whose findings all sit below the code-changing threshold renders them in its own message, applies nothing, and carries them forward to one consolidated gate that covers every deferred round at once and opens immediately before Step 14 hands to `/commit`, a single modal to the user. A round with even one code-changing finding gates on its own as usual, carrying its cosmetic findings along with it rather than deferring them. This collapses the gates a polish session spends on wording into one, and it changes nothing about present-before-applying, since a deferred finding is rendered when its round produces it and applied only after a verdict, which is the one deferral `CLAUDE.md` → Hard Rules names as part of the sequence rather than a departure from it.

---

## Sub-Agent Prompt Discipline

A round may dispatch `Explore` or `general-purpose` subagents to widen the search surface when a round runs large, and the fan-out always serves a single round on a single snapshot of the code. Mechanical work runs from a definition pinning Sonnet and launches with no `model` parameter, meaning `lookup` for a lookup, a sweep, a log or CI read, a link or citation check, and a read-only audit, and `mover` for a file move, whereas a round of takes runs under `board`. Every agent prompt opens with the presumption of defects, gives explicit examples of violations and non-violations, marks every finding HIGH / MEDIUM / LOW, tells the agent to verify each finding against the actual file and against the installed signature for any primitive it proposes, instructs it to distrust its own zero-finding result and re-sweep before reporting empty, caps its response length, and reminds it what previous rounds covered. After every agent report arrives, verify each finding against the actual file before forwarding to the user.

## Known False-Positive Patterns

Agents and aggressive rounds over-flag in predictable ways here, and the patterns below recur often enough to refuse on sight, with the fuller list at `.claude/docs/false-positives.md`:

- **DRY across genuinely divergent modules**, where a merge needs several parameters to paper over real differences, reads worse than the repetition it removes, so count the divergence axes before proposing the merge
- **Helpers used exactly once**, where extracting a helper consumed by a single caller adds an indirection that costs more than it saves, stay inline
- **A binding whose name teaches**, such as the `residual` before a threshold or the `pass_time` before an interpolation, stays however many times it reads, since a single-use binding is no defect
- **A primitive no tutorial would point a student toward**, where a dense one-liner replaces four readable polars lines in the analysis's own vocabulary and the user then has to explain the one-liner to the stakeholder
- **Universal-baseline overlap**, where two figure builders both set a title and axis labels, shares baseline scaffolding rather than a meaningful pattern worth a helper
- **A `*_`, a positional-only `/`, or a derived input that clears a lint finding**, such as `*_` taking the arguments an outside API passes and the body never reads, which a plainer form would turn back into a finding, since a finding is cleared by a shape that needs no `# prose:` directive, per `.claude/docs/python-style.md` → Clearing a Finding
- **A property, a constructor, or a context manager on the record holding its data**, such as `Graph.adapters`, `Run.from_settings`, or `Chart.drawn`, which the object round put there, stays on the record even where one caller reads it, because it states a fact about the record rather than one step of the function that calls it, so a later round leaves it in place rather than folding it back into that function as a helper used once

---

## Mode Selection

Three modes share the same steps and differ only in where they start, and each runs attended or, under `--no-user`, unattended.

- **Full build** is the default, running from Step 1
- **Polish** runs via `--polish`, skipping the implementation step and starting the quality rounds against a branch already carrying the work, with Step 1's task list still created against the polish subset. Polish mode does not run the canonicality probe or the primitive hunt from scratch, though Round 1 re-hunts for missed primitives within what is already there
- **Revision** runs via `--revise`, starting a fresh builder from the log of a stopped one, per Revision Mode below

Polish-mode warm-up, before the first round: `cd` into the worktree, run `git status` and surface any dirty state, read the issue spec once, read the memory bodies matching the work, read the `.claude/docs/` conventions the work needs, derive the file roster from `git diff --name-only main`, and read every file in the roster in full.

### Unattended Mode

Under `--no-user`, the build runs every step and every round in the order Critical Rule 12 gives, renders each findings list before applying it, and answers each gate itself, so the session moves from Step 1 to its commit without waiting on the user, holding only the work a visual decision shapes until a take is chosen, per item 6. A build running as a subagent stops at that commit, and the session that launched it, the session supervising the build, runs Step 14a's review and `/deliver` from there. Where no other session launched the build, its own session supervises it.

The build opens on a readiness gate, because a build missing any of these has no point at which it is finished. Its brief, or the issue where no brief applies, names the scope the change stays inside, the files it touches, the test command that proves it, and the stop condition that ends it, on the four lines opening `Scope:`, `Files:`, `Test:`, and `Stop:` that the template `brief.md` beside this skill sets out, which a check outside the repository reads before a builder launches. Where any of the four is missing, the build changes nothing and returns a report opening on NOT-READY that names each one missing.

1. Start only from an existing worktree, because creating one runs `gh issue develop` against GitHub, so where Step 1 finds no branch starting with `$issue/`, the session stops and reports the recipe for the user to approve
2. Write the setting into the worktree at Step 1 as `.cache/build/$issue.json`, which the `/.cache/` line in `.gitignore` keeps out of git, beginning as `{"mode": "no-user", "decisions": [], "contradictions": [], "merges": [], "tasks": []}`. Each list then gathers one kind of entry:

   - `decisions`, each choice the session makes in the user's place, as `{"round": …, "question": …, "options": […], "chosen": …, "why": …}`
   - `contradictions`, each pair of `graybeard` findings that ask for opposite edits, as `{"findings": […], "why": …}`
   - `merges`, each note on how the branch meets another open pull request, as `{"pull": …, "note": …}`
   - `tasks`, Step 1's list as `{"task": …, "state": …}`, each state moving from `pending` through `in_progress` to `completed` as its step runs, so the hooks can name each one still open ahead of the entry naming `/commit`
   - `findings`, each in-branch fix the review verified, as `{"file": …, "fix": …}`, which the session supervising the build writes
   - `directions`, each pick among a visual decision's takes and each other direction reaching that session after the stop, in the user's words

   A build updates the log after every pass, meaning each task, decision, and finished file, and rereads it and its brief after a compaction, so a fresh builder restarts from the log and the uncommitted diff.

   An attended session that finds the file sets `mode` to `"attended"` and leaves the lists as they stand.
3. Reread the setting at the start of every round in either mode, with `test -f .cache/build/$issue.json && jq -r .mode .cache/build/$issue.json`, so a session whose context was summarized carries on in the mode the file names rather than in whatever mode the summary happens to mention
4. Take **Approve all** wherever a round would raise the approval modal, and the lead option (*Proceed to `/commit`, Proceed to `/deliver`*) wherever a handoff would. The message that would have preceded the modal still renders first, but neither `AskUserQuestion` nor its nudge is raised, so none of these rounds ends the turn. A question only the user can decide joins the queue `CLAUDE.md` → The Decisions Queue sets out, and the build carries on with the work the question does not block.
5. Take the option that stays inside the spec wherever a round surfaces a fork or a question Step 5 would escalate, and record each such choice in `decisions`. Where a maintained package's primitive replaces hand-rolled code, adopt the package instead, recording in `decisions` the package, its version, and what it replaces, per `CLAUDE.md` → Upstream Primitives First
6. Set a visual decision apart from the forks item 5 settles, since Step 5 gives it no default. The build writes the decision's takes under the worktree's git-ignored `.cache/takes/$issue/`, each on the real component as Step 5 sets out, and holds only the work the decision shapes, carrying on with the work it leaves open. Its report names each take beside the sentence on what it changes, and a fresh builder under `--revise` lands the take the user picks, as the paragraph on subagents below sets out.
7. Commit through `/commit` without its modal once every round through Step 13b is complete, per Critical Rule 4, then run step 1 of Step 14a and stop
8. Stop and report STUCK where the same failure survives three attempts to fix it, naming the failure, each attempt, and what each changed, rather than trying a fourth, and leave the uncommitted diff and the log as they stand for the session supervising the build

The log records only the choices made in the user's place, so a round whose findings are all applied under **Approve all** adds no entry. `/deliver` sets the log out in its readiness report, where the user reverses any entry on the branch before the merge, and the PR body states each choice as the change's own, per `.claude/rules/writing-style.md` → The Process Stays Out.

A session may launch the build as a background [subagent](https://code.claude.com/docs/en/sub-agents) through the `Agent` tool, with `subagent_type: "builder"` and no `model` parameter, since a per-call model overrides the definition's pin, as a fresh subagent rather than a fork, with a prompt naming the issue, `--no-user`, the memory directory Step 2 reads, and a brief written from the template `brief.md` beside this skill holds, since the main conversation's auto memory reaches a subagent only as its `MEMORY.md` index. `.claude/agents/builder.md` holds that type, the one definition keeping its prompt cache for an hour. A background subagent carries neither `AskUserQuestion` nor the `TaskCreate` and `TaskUpdate` tools Step 1 calls for, so it keeps Step 1's list as the log's `tasks`, and each stop reaches that session as the subagent's report, covering the recipe that item 1 reports for a missing worktree, its commit beside any takes still waiting on a pick, and a failure a step names. Under auto mode the report travels through `SubagentHandback`, which carries only what the build passes it, so the build passes each stop's message whole, as a report near 200 words counted with `wc -w` on a scratch copy, naming the commits, `mise check` on the final commit, anything waiting on the user, and a pointer to the log, with every other detail left in the log. The user answers each stop through a modal that the launching session raises, except a visual decision, whose pick the user writes after comparing its takes. That session writes the answer into the log's `directions` and starts a fresh builder under `--revise` rather than sending the stopped one a message, since a message reaching a builder idle past its cache's life rewrites its whole context.

A build running as a subagent writes the takes of a visual decision under `.cache/takes/$issue/` in its worktree, which the `/.cache/` line in `.gitignore` keeps out of git, and holds only the work the decision shapes while carrying on with the work it leaves open. The tree stays clean, so `/deliver` opens the pull request as a draft while the pick is pending, and the fresh builder that lands the picked take reads the takes from there. The launching session runs `/deliver` itself, push and pull request included, since a builder pushes nothing. A permission prompt the build meets surfaces in the launching session.

An unattended session stops at the first permission prompt, so it runs in a session whose permission mode lets edits, tasks, `git add`, and `git commit` through without one. Claude Code treats `.claude/` as a [protected directory](https://code.claude.com/docs/en/permission-modes#protected-paths), so a write there prompts under `default` and `acceptEdits`, goes to the classifier under auto mode, is denied under `dontAsk`, and passes only under `bypassPermissions`, whatever allow rules the settings carry. An unattended session therefore takes auto mode, since `.claude/settings.json` carries no allow rule that would let `mise`, `uv`, `git add`, or `git commit` through a mode that prompts. A build running as a subagent takes the mode of the session that launched it, so that session is the one in auto mode. A ticket that edits `.claude/` can still stop there, because the classifier may block a write to the project's own instructions, so such a ticket runs attended or under `bypassPermissions`.

An unattended session removes no file, and `hooks.bash` denies every `rm` it could try. Every experiment starts in a fresh scratch directory under `/tmp`, and a stray file in the worktree, or a tracked file the change drops, moves into scratch with `mv`. Once a scratch directory's work is done, the session renames it with `mv "$S" "$S.junk"`, and the sweep in `.claude/hooks/sweep.py` removes the renamed directory when the turn ends, per `.claude/docs/git-workflow.md` → Clearing Scratch.

### Revision Mode

A fresh builder takes `--revise` to carry on from a stopped one, whether the stop was its commit alone or its commit beside a visual decision's takes, so it starts from the log rather than from a message to the stopped builder.

1. Read the issue once, the log's `tasks`, `decisions`, `findings`, and `directions`, `git status` and `git diff` for any uncommitted work, which is the stopped build's own and stays wherever it holds, and the takes under `.cache/takes/$issue/` where a visual decision waits on a pick
2. Render each entry of `findings` and `directions`, then apply them under **Approve all**
3. Carry on through any task the log's `tasks` hold open, in Step 1's order
4. Run the round check over what it changed, land the revision through `/commit` once `mise check` is green, and run step 1 of Step 14a over it
5. Stop at that commit with the same compact report, leaving what it applied marked in the log

---

## Step 1: Create the Task List

Before reading anything, create a `TaskCreate` task list mirroring the steps below. This list orients the buildout and gives the user a live view of progress. Mark each task `in_progress` as you start it and `completed` as it finishes, never in a batch. A build running as a background subagent keeps the same list, entry for entry, as the `tasks` of its log instead, per **Mode Selection** → Unattended Mode.

Every item below is mandatory and lands in the list as its own task, with no consolidation, merging, or omission. Each one gets checked off and is considered at minimum, even when the step proves a no-op for this issue. A step that does not apply (*the canonicality probe on a pure refactor, the docs scan on a build-only change*) is still surfaced and marked `completed` with a one-line note on why it came back empty, rather than silently skipped. Use the parenthetical short name on each line as that task's `subject` so the list reads familiarly across sessions, keeping the fuller wording as the task body.

The list must include, in order:

1. Locate or create the worktree through the recipe at `.claude/docs/git-workflow.md`, never through the `EnterWorktree` tool, and confirm a clean working tree (*short name: Worktree + clean tree*)
2. Read the issue spec once, every depended-on spec, the memory bodies matching the work, `.claude/docs/python-style.md`, in-scope source files, and recent merged PRs in the same area (*short name: Read context*)
3. Run a canonicality probe across the class materials, the product and library documentation, and the literature for each technique the spec calls for, sourcing the citation each choice will carry (*short name: Canonicality probe*)
4. Hunt installed primitives in polars, numpy, xarray, earthaccess, and erddapy for every shape the spec calls for, verifying each signature against the locked version (*short name: Hunt primitives*)
5. Resolve ambiguities by surfacing only the spec questions that genuinely need the user's decision, holding the work each visual decision shapes until the user picks among its takes, and letting everything else proceed on default (*short name: Resolve ambiguities*)
6. Implement, writing code against the approved direction one function and one test at a time while applying the style guides as the lines land and absorbing mid-flight scope additions into the same buildout (*short name: Implement*)
7. Write tests through `pytest` modules under `tests/`, `pytest.mark.parametrize` for the case tables, and a coverage exclusion only where a network call or a credential prompt cannot be exercised (*short name: Write tests*)
8. Run Phase A cruft round 1, inventorying scratch artifacts, unused imports, unused dependencies, and orphan helpers before tightening begins (*short name: Cruft round 1*)
9. Run Round 1 tightening at the surface level, covering hand-rolled primitives, vectorization, comprehensions, single-use bindings, dropped redundant keyword arguments, and dead code (*short name: Tighten R1, surface*)
10. Run Round 2 tightening at deeper layers, including cross-module DRY, second-order primitives, dead branches revealed by Round 1, and helper consolidation (*short name: Tighten R2, deeper patterns*)
11. Run Round 3 tightening for corner cases such as a helper written generic and used once, redundant guards the data or the type already rules out, dead branches revealed by collapsed logic, and docstring drift (*short name: Tighten R3, corner cases*)
12. Continue Rounds 4 and beyond while the previous round changed code, stopping at the first round whose whole yield sits below the code-changing threshold per Critical Rule 13, and running a further round whenever the user says *"repeat the process"* or *"go deeper"* (*short name: Tighten R4+, until the yield is cosmetic*)
13. Run cruft round 2 to re-hunt the orphans tightening's consolidations have just created (*short name: Cruft round 2*)
14. Run the primitive round, aggressively DRYing near-duplicate loaders, transforms, and figure scaffolds that one or two extra parameters would unify, with a higher bar than the earlier rounds (*short name: Primitive round*)
15. Run the decomposition round as counter-pressure to over-DRY and to the monolithic function, splitting merged shapes back into focused pieces where the merger axes exceeded the gain (*short name: Decomposition round*)
16. Run the config round, sweeping for scattered literals, hand-built lookup maps, and out-of-band partitions that belong as a field of `PipelineConfig`, inline at their one reader, or derived from the data (*short name: Config round*)
17. Run the object round, moving behavior onto the record holding its data and reopening one tightening round on the files it touched whenever it changes code (*short name: Object round*)
18. Run the `/style` cross-check to resolve every formatter finding and the judgment calls the formatter leaves (*short name: /style cross-check*)
19. Run the writing-style cross-check against every `.md` file, docstring, and `#` comment in the file roster, applying `.claude/rules/writing-style.md` (*short name: Writing-style cross-check*)
20. Audit test coverage by walking each branch and behavioral surface of the new logic against the spec, surface gaps and borderline cases to the user, and apply the approved additions under `tests/` (*short name: Coverage audit*)
21. Run the fast check with a single `mise check`, reading the formatter's output verbatim, and leave the full suite to CI (*short name: Fast check*)
22. Land the `docs/` and README updates the change needs, meaning the page that describes the method or the figure the change produced, hunt each page the change touches for a widget to offer as takes, and scan the README for a task, a path, or a claim the change made stale (*short name: Docs + README scan*)
23. Run the claims adjudication through `/adjudicate` when the change adds a page under the repository's `docs/` or analysis prose, reading what it wrote against the precedent the repository already carries, and skip it otherwise (*short name: Adjudicate claims*)
24. Present the completion summary, raise the **Proceed** modal, and on approval invoke `/commit` via the `Skill` tool, passing build-side context (*running departure note, test-count delta, figure roster*) as args so the commit skill drafts and lands the commit (*short name: Proceed → /commit*)
25. Under `--no-user`, run the commit's tasks for real in a scratch clone, land what the run turns up through `/commit`, and stop for the review the session supervising the build runs, marking the task complete with a one-line note in an attended session (*short name: Real run and stop*)
26. Raise the second **Proceed** modal and, on approval, invoke `/deliver $issue` to run the change's data tasks, produce the PR draft, and walk the publish recipe, marking the task complete with a one-line note when the user chooses **Stop here** or the build runs under `--no-user`, since the session supervising it runs `/deliver` (*short name: Proceed → /deliver*)

If `git -C ~/Projects/tidemark/.bare worktree list` has no entry whose branch starts with `$issue/`, create the worktree before proceeding to Step 2, or under `--no-user` stop and report the recipe per **Mode Selection** → Unattended Mode:

1. Read the issue spec with `gh issue view $issue --repo nucapstone/tidemark --json title,body` and derive a candidate slug from its title. Cap at **three load-bearing terms** per `CLAUDE.md` → Branch Naming.

2. Confirm the issue has an assignee and a milestone set on GitHub, via `gh api repos/nucapstone/tidemark/issues/$issue --jq '{milestone: .milestone.title, assignees: [.assignees[].login]}'`. The closing PR mirrors both fields. If either is missing, surface that to the user before running the recipe.

3. Present the worktree-creation recipe from `.claude/docs/git-workflow.md` → Creating an Issue Worktree with the candidate slug filled in. The branch creation mutates GitHub state and requires explicit approval per `CLAUDE.md` → Agent Authorization. Wait for the user to approve, or to override the slug.

4. On approval, run the recipe's commands in order, confirm `gh issue develop --list $issue` reports the branch so the link is proven before building on it, and proceed with Step 2 from inside the new worktree.

## Step 2: Read Context

Read in parallel:

1. The issue spec, read once with `gh issue view $issue --repo nucapstone/tidemark --json title,body`. Its prerequisites come from the `blockedBy` GraphQL query at `.claude/docs/gh-retrieval.md`, which reports each one's state. If any depended-on issue is not yet merged, stop and surface that to the user, unless the brief names the build as working ahead of that blocker, in which case the build runs until the first step that needs the blocker's merged code and stops there with a report opening on NOT-READY that names that step.

2. Every issue it depends on, so the implementation is written against the contract of every function it relies on.

3. The memory bodies whose subject matches the work, chosen from the `MEMORY.md` index that arrives with the session context and read from this project's auto-memory directory under `~/.claude/projects/`, since the one-line index hides the nugget each body carries. A build running as a subagent reads them from the directory its prompt names, per **Mode Selection** → Unattended Mode.

4. `.claude/docs/python-style.md` in the worktree, *"scrupulously"*, plus `.claude/docs/reproducibility.md` when the work adds a fetch or a task, and `.claude/docs/taxonomy.md` when the work names a module, a subcommand, a task, or a label. A session started above the worktrees opens a file inside the worktree first, which attaches that worktree's `.claude/CLAUDE.md`, and each rules file attaches once a file it governs is read, so no step reads again a file a system reminder has already attached.

5. The class guidance and the LLM policy, read off GitHub with `gh api repos/nucapstone/fall-2026/contents/docs/guidance.md -H 'Accept: application/vnd.github.raw+json'`, a header that returns the file's text as it stands, and the same for `docs/llm-policy.md`, since the guidance names the reproducibility bar every deliverable is graded on.

6. Two recent merged PRs in the same surface area (*find them with `git log --oneline main -20` or `gh pr list --repo nucapstone/tidemark --state merged --search "<topic>"`*). These serve as templates for tone, bullet shape, and structure.

7. The source files the spec calls out as in-scope. Use `grep -n` for symbol-shaped questions, `Read` on the located file to take a signature, and a worktree-wide `grep` for call sites before changing any public-facing signature, per `CLAUDE.md` → Answering Symbol Questions.

Inside the worktree:

8. `git log --oneline main..HEAD` to see prior commits on the branch.
9. `git status` to confirm a clean working tree.

## Step 3: Canonicality Probe

Before planning the code, answer the question a careful researcher asks at the start of every technique, which is *"what is the idiomatic way to do this, and what do the canonical sources actually do?"* For each technique the spec calls for, check the class materials first, then the documentation of the data product or the library that owns the technique (*the SWOT product description document for a variable or a flag, the NOAA CO-OPS datum pages for a station's offsets, the `pyproj` documentation for a transform, the `earthaccess` documentation for a search*), then a reputable paper only when the documentation does not cover it. Surface any divergence between what the spec calls for and what the canonical sources do, keep the probe proportional, and carry each sourced citation forward into the docstring of the function that uses it or the `docs/` page that explains it, framed as research rather than asserted as domain knowledge.

## Step 4: Hunt Installed Primitives

For every shape the spec calls for, hunt the installed stack for the primitive before sketching any hand-rolled logic, per `/tighten` → Primary Lens, verifying each candidate's signature against the locked version with `mise x -- uv run --locked python -c "import inspect, ..."`. Fall back to a hand-rolled block only when no primitive fits, and name why in a one-line `#` comment so a later round does not re-investigate. A primitive that needs a new package follows `CLAUDE.md` → Upstream Primitives First, landing in `pyproject.toml` as a bare name in its alphabetical position followed by `mise relock`, after the user's go-ahead in an attended session and with a `decisions` entry under `--no-user`.

## Step 5: Resolve Ambiguities

Walk the spec requirement by requirement and decide, for each, which module carries it, which function answers it, which test pins it, and which figure or `docs/` page shows it. The plan is silent. Escalate to a one-line question only when the spec is genuinely ambiguous and the choice cascades into different downstream modules, when the probe surfaced a divergence from every canonical source, or when a modeling or measurement choice carries a real tradeoff the user would want to weigh, and then proceed on a stated default rather than blocking. Under `--no-user` no such question is raised, and the build takes the default that stays inside the spec, recording it in `decisions` in place of the question.

A visual decision, meaning a page's layout, a widget, a drawing, a control, or a component's look, is the one fork that takes no default in either mode, because each is judged by eye and a default ships a look the user never saw. The build writes its options as takes on the real component under `.cache/takes/$issue/`, in the shape `.claude/docs/docs-site.md` → A Board of Takes sets out, and sets them before the user beside the decisions still open. It holds only the work each decision shapes until the user's written reply names the picks, and carries on with the work the decisions leave open. A visual decision raises no modal, whereas every non-visual question keeps its single-question modal. Under `--no-user` the build holds the same work and names the takes in its report, per item 6 of **Mode Selection** → Unattended Mode.

## Step 6: Implement

Work requirement by requirement, landing each function under the subpackage of `src/tidemark/` whose docstring names its concern (*`swot`, `gauges`, `geodesy`, `matchup`, `identity`*) together with the test that pins it under `tests/`, rather than batching all code first and all tests last. A module opens with a docstring naming what it provides and the task or subcommand that runs it, a function opens on the verb of the operation, and a figure builder writes only to `docs/pages/figures/` at a stable name the page embeds. A fetch lands as a mise task or a subcommand that writes under `data/` and never as a side effect of an import, and a shared shape moves to the subpackage that owns it the moment two modules need it. `mise format` runs over each file as it lands, `mise test` runs the test module covering it, and where a change draws a figure, the task that draws it runs and the image is opened to confirm the picture and the prose agree, fixing the prose rather than rationalizing around the output when they disagree.

Every command the build runs goes through its mise task or through `mise x --`, and an operation the build runs by hand more than once becomes a task, or an argument an existing task forwards, in the same buildout, per `CLAUDE.md` → Tooling.

Before the first function lands on a new data source, characterize the data once it is fetched, meaning the variables, the dimensions, the time cadence, the null pattern, and the flags, so the code and its docstrings can be concrete from the start.

The user routinely adds scope mid-build, so absorb the addition into the current branch and note any interpretation it introduces in the running departure note, which `/deliver` → Step 2 classifies. Where an addition, a pick among a visual decision's takes, or a ruling reaches into work another issue's spec names (*a default a tuning issue owns, a figure a later issue plans*), say so to the user when it comes up and offer the option that stays inside this issue first, and record each overlap the user accepts in the departure note beside the issue it reaches, so `/deliver` carries it into the PR body and a comment on that issue, per `.claude/docs/pr-template.md` → Overlap With Another Issue.

## Step 7: Test

Every function lands with the test that pins it, and each test module runs through `mise test <module>` as the code lands, with `mise cover` showing the lines the tests never reach. A case table takes `pytest.mark.parametrize` so a failure names the input that broke, a fixture under `tests/` carries a small synthetic frame or dataset rather than a download, and a network call against NASA Earthdata or an ERDDAP server sits behind a function the tests replace so the suite runs offline. Where a branch genuinely cannot be exercised (*a credential prompt, a platform-specific path*), mark it with a coverage exclusion and name the constraint in the running departure note, because the project gates coverage at **95%** on the project total through `fail_under` per `.claude/docs/testing.md` → Coverage, and the headroom exists so a hard-to-test branch never forces a contrived test.

---

## Phase A: Cruft Round 1

Before any tightening, inventory the dead code so the tightening rounds focus on compaction rather than cleanup: scratch artifacts and any notebook, unused imports, a dependency `pyproject.toml` names that no module imports and a module import the manifest does not declare, and orphan helpers with no caller. Confirm a seemingly-unused symbol against a sweep of the whole worktree rather than one directory, and check a name a task file or a subcommand constructs from a string before calling it dead. Present every finding in one consolidated apply-set, then raise the approval modal.

## Tightening Rounds, General Operating Mode

Every findings-driven round in this skill, the tightening rounds, Phase A, Steps 10a through 10e, the cross-checks, and the coverage audit alike, runs adversarially. Open each one presuming the buildout ran fast and left its residue throughout, hand-rolling machinery a library already provides, skipping compactions the language offers, and leaving duplication behind in the rush. The presumption holds regardless of who wrote the code, this same session included. A round's job is to locate those defects rather than to confirm the work holds up, so read each file asking where the missed primitive hides instead of whether anything jumps out. An empty findings list is a claim about the search rather than a fact about the code, which is why Critical Rule 11 requires a second scrupulous round of it. A round hunts wide enough to present a substantial batch in one gate, around **fifteen** meaningful findings across code, tests, figures, and docs together, rather than trickling one or two per gate and repeating the round, because each gate costs the user a reply and a two-finding round costs the user the same reply as a fifteen-finding one while delivering an eighth of the work, with the per-finding bar unchanged.

**Three rounds is the floor** rather than the ceiling. Every round named below is mandatory and runs as its own present-then-approve round, so never collapse the sequence into one sweep, never batch several rounds into a single presentation, and never let a `Workflow` or `Explore` fan-out stand in for the sequence, since a fan-out feeds at most one round and the next round still runs on its own.

Rounds have two progression dimensions, and the right dimension depends on the change's shape. For a narrow change touching a handful of modules, rounds run depth-progressively, in that Round 1 covers the surface, Round 2 reaches deeper, and Round 3 hunts corner cases. Steps 8 through 10 below name each depth's lens. For a wide change touching many modules across subpackages, rounds run scope-progressively, in that Round 1 runs within each module, Round 2 between sibling modules in a subpackage, Round 3 within each subpackage, Round 4 across subpackage boundaries, and Round 5 across the whole package. The discipline below stays consistent across both dimensions.

Each round runs through the same sub-steps:

1. Re-derive the file roster from scratch with `git diff --name-only main`, filtering to `.py$` for code work and widening the filter (*or removing it entirely*) when `docs/` pages, task files, or the README sit in the pending diff. Never rely on the previous round's roster, because Round 1's edits change which files matter.
2. Read every in-scope file in full, since a diff alone leaves the surrounding code unread.
3. Present findings as a numbered list, and list only the findings you would recommend applying. Drop every finding you would lean toward skipping rather than surfacing it with a skip recommendation attached, because a list padded with items the user has to reject wastes their attention. A genuine fork, wherein two apply-sets are both defensible, still earns its place as a modal option per **The Approval Modal**, whereas a finding already judged not worth applying never reaches the list. Calibrate the change block per finding, so that under ~8 changed lines a fenced ```diff``` block lets the `+` / `-` markers show the exact edit, and a larger structural rewrite takes a native ```python fenced block showing the After state with a short prose lead naming what was removed. Do not apply anything yet.
4. Raise an `AskUserQuestion` approval modal carrying the selection, per **The Approval Modal** below, following its message-then-nudge-then-modal sequence so the findings from sub-step 3 are on screen before the modal opens.
5. Record the collected names per step 1 of **The Round Check** below, apply the approved set, finish the check, re-run any figure task the touched code serves and re-read its image, re-derive the roster, and open the next round in the same turn, per **The End of a Turn** below.

The same sub-step discipline applies to **Phase A** and to **Steps 10a, 10b, 10c, 10d, and 10e**. Each round re-derives the roster, presents findings, raises the approval modal, applies the approved set, runs the round check, and re-derives once more before the next round starts. The lens shifts per round, leaving the cadence unchanged.

### The Round Check

After a round applies its findings, the build checks only what the round touched rather than running every gate again, because a defect one round introduces is carried into every round after it, whereas the full suite runs in CI on every push.

1. Before the round's first edit, record the suite's collected names with `mkdir -p .cache/build && mise collect > .cache/build/$issue.tests`
2. After the edits, run `mise format`, which rewrites only what the round touched, since every other file already holds the house style the `🪻 Prose` row gates
3. Run `mise check`, which runs the lints, the type check, and the tests reaching what the round changed, through `pytest-testmon`'s record for the package and `vitest --changed` for the site, per `.claude/docs/testing.md` → Test Tiers
4. Compare the collected names with `mise collect | comm -23 .cache/build/$issue.tests -`, where each line printed is a test the round removed, and restore any the round did not mean to remove before it reports, since `prose format` can move an undecorated test to an earlier position in its file, and an edit that cuts out a span of the file around that position removes the test with it while every check stays green

Never claim the tightening has *"reached the floor"*, *"hit primitive surface"*, exhausted *"real wins"*, or *"we're done"*. Report the findings (*or the empty list*) for the current round and stop, letting the user's trigger or silence decide whether further rounds are warranted.

### The End of a Turn

A round stops the turn only when it produces findings that need a selection, and never otherwise. Every other round reports what it did and the next round opens in the same turn, so a session moves from Phase A to `/commit` through as few stops as the findings themselves require.

The rounds that end a turn are the ones raising the approval modal over a non-empty findings list, plus the takes Step 5 sets before the user once no work the decision leaves open remains, the two **Proceed** modals in Step 14, and the worktree-creation recipe in Step 1. The rounds that do not, and that must therefore chain straight into the next one, cover a round returning zero findings after its doubted second sweep, a round whose whole apply-set the user already approved and which has finished applying and verifying it, and any sub-skill applying its own fixes as it reads, which is what `/style` does under every mode.

The failure this rule names is ending a turn on a report that needs no selection. Writing *"moving to the decomposition round"* and stopping, or posting a `/style` summary and waiting, both cost the user a turn to say *"continue"* and gain nothing. The report still gets written in full, because every round posts its own result and the one-round-per-message discipline from Critical Rule 12 holds. What changes is that the message ends the round rather than the turn, with the next round's first tool call following it. Under `--no-user` only a missing worktree, per item 1 of **Mode Selection** → Unattended Mode, ends the turn before the build's commit, so the session otherwise chains from Step 1 through to that commit.

### The Approval Modal

Every present-then-approve gate raises its selection through a single-question, single-select `AskUserQuestion` modal rather than a wait for typed text, whereas a question outside the build's own gates that only the user can decide joins the queue `CLAUDE.md` → The Decisions Queue sets out and reaches the user in its batched modal at the end of a work block, never mid-build, while a visual decision raises none, since the user's written reply naming one of its takes is the pick, per Step 5. Everything below governs the modal in an attended session, whereas under `--no-user` the gate follows item 4 of **Mode Selection** → Unattended Mode instead, and a visual decision holds only the work it shapes in either mode, per item 6.

The findings list must already be on the user's screen when the modal opens, carrying the per-finding diff and native blocks from sub-step 3, because the modal's option labels are too short to hold a diff. The harness makes that ordering non-trivial, in that any text emitted in the same turn that raises an `AskUserQuestion` is dropped from the display, so a findings list and its modal sent together reach the user as a bare modal with nothing above it. The sequence below is the shape that renders both.

#### Message, Then Nudge, Then Modal

1. In the findings turn, make exactly one tool call, a nudge through the `Monitor` tool with `command: "echo ready"` and `timeout_ms: 60000`, which prints its one line and exits, so nothing stays running in the background past the turn. Its notification is what re-invokes the agent after the turn ends, standing in for the user reply the modal would otherwise wait on. Its `description` follows the template *"Raising the ⟨gate⟩ modal once the message lands"* (*"Raising the Round 2 modal once the findings land", "Raising the Proceed modal once the summary lands"*), which is the line the user reads while the nudge runs and again on its completion notice, so it names the gate it serves rather than the command the nudge runs.
2. Close that same turn with the findings message as its final text, nothing after it. Ending the turn is what flushes the message to the screen, so no tool call, not a `TaskUpdate` and above all not the modal, may follow the findings text.
3. The nudge's completion notification arrives as the next turn. Raise the `AskUserQuestion` alone in that turn, with no accompanying text, the question referencing the findings *"listed in the message above"*.

When a completion notification arrives early, before the findings message has gone out, it triggers nothing, so keep working and launch a fresh nudge alongside the eventual message. Never emit findings text and the modal in one turn, and never park the flow waiting for the user to reply between message and modal, because the nudge removes the need for either.

The question names the round or round (*"Apply Round 2's findings?", "Apply the primitive round's findings?"*). Its options run in a fixed order:

1. **Approve all**, always first, so Enter applies every finding exactly as proposed. This is the round's common outcome and the whole reason the gate is a modal rather than a typed reply.
2. Any genuine fork the round surfaced, one option per fork, each a ready-made alternative apply-set the user would otherwise type by hand. A fork earns an option only when two shapes are both defensible (*a judgment call between a generic and a concrete helper, a canonicality divergence the probe flagged, an almost-right library call worth naming*). The label states the concrete outcome (*"Approve all, keep #4 concrete"*) rather than the question. Most rounds surface no fork and skip this slot.
3. When no fork exists, a second option of **Apply none** fills the two-option minimum and gives a clean reject path.

The modal's auto *"Other"* option carries the open-ended response for partial selection (*"All but #3"*), a redirect, or any direction the baked options miss, leaving the typed path the user has always used open underneath the one-key default. A typed reply that arrives instead of a selection is honored as the selection it names, whereas after a reply that only comments on the message's shape (*"More bullets than that"*), the message is redrafted and presented again.

A gate outside a findings round, such as a commit plan on `main` or a **Proceed** handoff, follows the same sequence, its lead option being that gate's own approval (*Run the commit, Proceed to `/commit`*) and **Stop here** filling the two-option minimum.

Cap the baked options at the fork count plus the Approve-all lead, never padding to four. A round with no fork shows exactly Approve all and Apply none. A judgment-shaped round shows Approve all plus the one or two forks that genuinely divide.

A visual decision's takes stand outside this order and outside the modal, since Step 5 gives them no default and the user's written reply naming a take is the pick.

---

## Step 8: Round 1 Tightening, Surface

Invoke `/tighten` via the `Skill` tool with the file roster as scope. The surface lens re-runs the Step 4 hunt against the code as it now stands, then covers vectorization over iteration, comprehensions over accumulator loops, single-use bindings, walrus, dropped redundant keyword arguments, and dead code. `/tighten` → Step 4 returns its list to this skill and applies nothing itself, so present the returned list and raise the modal from here.

## Step 9: Round 2 Tightening, Deeper Patterns

After Round 1's edits land, re-derive and hunt the defects only visible afterward: cross-module DRY where a load, a transform, or a figure scaffold repeated across modules fits the subpackage that owns it, second-order primitives that surface only once Round 1 compacts the code, dead branches Round 1 revealed, and helper consolidation where two near-identical helpers Round 1 made interchangeable merge when the abstraction is real.

## Step 10: Round 3 Tightening, Corner Cases

Re-derive a third time and hunt a helper written generic and used once, redundant guards the data or the type already rules out, dead branches revealed by collapsed logic, an `xarray` selection that a `.sel` with `method="nearest"` collapses, and docstring or README drift where a prior round changed the code a sentence describes. If Round 3 produces code-changing findings, present-approve-apply and run Round 3 again against a fresh roster, continuing into Round 4 and beyond per Critical Rule 13.

## Step 10a: Cruft Round 2

Re-run the Phase A inventory against the now-tightened roster, because the rounds can strand an import, a helper, or a dependency that was live before, and present a single consolidated apply-set.

## Step 10b: Primitive Round, Aggressive DRY

This round sets a higher bar than Rounds 1 through 3, hunting near-duplicate loaders, transforms, or figure scaffolds that one or two extra parameters would unify into a helper in the subpackage that owns the concern, with three guardrails: skip mergers that need four or more parameters, skip mergers where the shared structure is already factored at a different layer, and skip mergers where the overlap is universal baseline. Dispatch an `Explore` subagent only where the code's footprint warrants one, meaning a roster too wide to read in full within the round, and brief it against the post-Round-3 roster with explicit examples of valid and invalid mergers. A roster small enough to read in full is searched directly, because a dispatch would only re-read what the round already holds. Either way, verify each finding against the actual files before forwarding.

## Step 10c: Decomposition Round, Counter-Pressure Split

This round is the counter-pressure to over-DRY and to the monolithic function, so surface the split that lands each conceptual unit of an overloaded function in its own function or its own module, and the merge from an earlier round that papered over real divergence and reads worse for it. Most changes do not need this round, and each finding carries a one-sentence narrative for why the boundary serves the reader.

## Step 10d: Config Round

Sweep the roster for a value repeated inline across modules (*a seed, a search radius, a station list, a vertical reference*), a hand-built lookup map that the data's own column, the station catalog, or a library registry already carries, and a hand-listed partition that a `polars.selectors` call or an `xarray` coordinate would derive. Fold a run setting into a field of `PipelineConfig`, inline a value read by exactly one function, and derive a partition from the data, treating a bare constant as the last resort. Skip a finding when the consolidation's destination does not exist yet.

## Step 10e: Object Round

This round moves behavior onto the record holding the data it reads, per `.claude/docs/python-style.md` → Objects and Their Derivations, and hunts four places where a function sits beside that data instead of on the record:

| **Where the Behavior Sits** | **Where It Moves** |
|---|---|
| A parsed input passed around as a dict, a tuple, or loose arguments | *A typed record whose `read` or `from_*` classmethod builds it* |
| A test on one of a record's fields, written at the call site | *A property on the record* |
| A branch on a flag or a mode a record carries | *A property the caller reads in place of the branch* |
| A setup and a teardown around a block | *A context manager on the record that owns the resource* |

The round proposes no class wrapped around one function, no record with a single caller, and no mutable class where a frozen record fits, since each adds a name without moving any behavior onto its data. Each finding names the record, the behavior moving onto it, and every caller that changes. After `mise format`, reread each record the round touched against `.claude/docs/python-style.md` → Code the Formatter Moves, since the formatter reorders a record's fields without their attribute docstrings and moves a function annotated with its own module's class to the end of the function band.

A round that changes code reopens one tightening round on the files it touched before Step 11 runs, since moving a constructor or a property onto a record can leave the code it replaced unused, or leave a binding that now reads its value only once, and an entry under **Known False-Positive Patterns** stops a later round from folding what this round placed back into its caller.

## Step 11: `/style` Cross-Check

Invoke `/style` via the `Skill` tool with the file roster as scope. The skill runs the formatter, resolves every finding `mise lint` reports, and applies its judgment fixes as it reads, so it holds no gate and the build continues into Step 11a in the same turn, listing what `/style` changed in its report.

## Step 11a: Writing-Style Cross-Check

Apply `.claude/rules/writing-style.md` to the README, every `docs/` page, every docstring, and every `#` comment the build wrote, presuming the build left a violation in a sentence it wrote. Run the grep recipes from `.claude/rules/writing-style.md` → Quick-Reference Checklist against the worktree's Markdown and source, then verify each hit in context, since a colon introducing a list, a semicolon inside a string literal, and a quotation of the instructor's or the stakeholder's text are non-violations. Present findings as a numbered list with a before and after for each, and raise the approval modal.

## Step 12: Coverage Audit

Walk each branch and behavioral surface of the new logic against the spec and confirm a test pins it, since a missed branch reads as a silent gap rather than a visible error. Read `mise cover`'s report for the lines the suite never reaches, then walk the spec requirement by requirement asking which test would fail if that requirement broke, and sweep the borderline cases the data invites (*a gauge with a gap at the pass instant, a pass whose swath misses the station, a height on the wrong side of the datum, an empty search result*). Present the gaps as a numbered list, each with a one-line description of what the test would pin and where it lands under `tests/`, and raise the approval modal before adding any. A proposed test pins behavior the session already confirmed correct rather than behavior assumed correct, and a branch that genuinely cannot be exercised takes the carve-out Step 7 describes rather than a contrived test.

## Step 13: Fast Check

Run the project's fast check once before `/commit`, in the foreground and with no worker count, as every heavy run in this skill takes per `.claude/docs/testing.md` → Heavy Runs:

```bash
mise check
```

The check runs the lints, the type check, and the tests reaching what the branch changed, while the full suite, coverage, the built site's checks, and `repo:audit` run in CI on every push, per `.claude/docs/testing.md` → Test Tiers, so no full `mise verify` runs before a commit. Show the user the raw formatter output and the exact commands that produced it rather than only summarizing, capturing the real exit code without masking it behind a pipe. The fresh-clone proof of the six-month rule runs as the `🪼 Clone` row in CI, per `.claude/docs/reproducibility.md` → The Six-Month Rule, so this step clones nothing. Steps 13a and 13b run the round check over what they change, and where either changes a file, `mise check` runs again after them, so the last run before the commit comes after the last edit. If any gate fails, fix the underlying issue rather than the check, re-run the gate, and re-derive Round 3 against any touched file before continuing.

## Step 13a: Docs and README Scan

Land the `docs/` updates the change needs, meaning the page that describes the method the change implemented or the figure it produced, written for the stakeholder and a general reader per `.claude/docs/docs-site.md`, and embed any new figure from `docs/pages/figures/` with the paragraph that interprets it. Then scan `.github/README.md` for a task, a path, a layout entry, or a claim the change made stale, because the README is the reproduction contract the grader reads. Present the updates as a numbered list and raise the approval modal before writing them.

Beside those docs, hunt each page the change touches for a widget, presuming each page can carry one until a reading of the page shows its prose or its table reads more clearly, per `.claude/docs/docs-site.md` → The Rules a Page Keeps. Each candidate becomes a visual decision under Step 5, its takes written during the build, and the take the user picks lands in the same pull request.

## Step 13b: Adjudicate the Claims

This step runs only where the change adds a page under the repository's `docs/` or analysis prose, since the review exists to hold new content against the precedent the repository already carries, and an infrastructure or tooling change skips it. Where it does apply, invoke `/adjudicate` via the `Skill` tool with the file roster as scope, so the pages, the docstrings, and the configuration field descriptions the build wrote are read against what the repository already states.

The skill returns a disagreement for each pair of statements that cannot both be true or that tell different stories, and a gap in the account for each piece of the approach the repository describes without supplying the sentence a reader would expect next. It reaches no verdict, so present the returned list and raise the approval modal from here, wherein a finding whose resolution is a wording fix applies on approval and a finding whose resolution is a project decision goes back to the user with no edit and a line in the running departure note. Under `--no-user` such a finding also lands in `decisions`, with the page left as it stands.

## Step 14: Invoke `/commit` and `/deliver`

When the fast check is green, present a one-paragraph completion summary (*the file roster, the test-count delta, the figures produced, any running-departure-note lines, the formatter result*), then raise a **Proceed** modal before handing off, following the message-then-nudge-then-modal sequence in **The Approval Modal**, so the summary is on screen before the modal opens. The question asks whether to proceed to `/commit`, leading with **Proceed to `/commit`** so a single Enter enters the commit flow, carrying a second **Stop here** option that ends the build with the changes sitting in the worktree and no commit made.

On a **Proceed to `/commit`** selection, invoke `/commit` directly via the `Skill` tool with no pre-formed message. `/commit` is the canonical place for drafting the commit message, running the local-path pre-flight, presenting the staged plan to the user, waiting for explicit approval, staging the right files, and running the local `git commit` itself. The build skill's contribution at this step is the file roster and any context the commit author would not see at a glance (*the running departure note, the test-count delta, the figure roster*), passed as the `Skill` tool's `args`.

Once `/commit` lands the commit, raise a second **Proceed** modal asking whether to continue into `/deliver`, again per **The Approval Modal**. It leads with **Proceed to `/deliver`** and carries a **Stop here** option that ends the build with the commit landed and delivery left for a later invocation. On a **Proceed to `/deliver`** selection, invoke `/deliver $issue` via the `Skill` tool to run the change's data tasks, produce the PR draft, and run the publish recipe, where `/deliver` pushes the branch and runs `gh pr create` once its gate passes, per `CLAUDE.md` → Agent Authorization. On **Stop here**, end the build, leaving `/deliver $issue` as the next step.

Under `--no-user`, the summary still renders, and the build then takes the lead option at the handoff to `/commit` itself. `/commit` reads the setting and lands the commit without its modal, the build runs step 1 of Step 14a and stops there, and the session supervising the build carries the rest of Step 14a and `/deliver $issue` from there, ending at its readiness report. The worktree recipe of item 1 is the only gate the mode leaves to the user, beside the pick among a visual decision's takes, per item 6 of **Mode Selection** → Unattended Mode.

## Step 14a: Stop and Review

This step runs under `--no-user` alone, after `/commit` lands the build's commit, and an attended session marks its task complete with a one-line note. The builder stops at its commit, so no builder stays open while a review runs, and the session supervising the build runs the review. `.claude/agents/graybeard.md` defines the reviewer, which reads a committed SHA from a `git archive` export and reports without editing. A reviewer is recruited for what a commit changed rather than by default, and only after a real run of the change, since an export whose tests fake every subprocess misses what running the change shows.

1. The builder runs every task and command the commit adds or alters, for real and end to end, in a scratch clone of the branch made the way `.claude/docs/git-workflow.md` → Scratch Work and Shared-Clone Hazards describes, lands what the run turns up through `/commit`, returns its report, and stops
2. The session supervising the build runs `mise run repo:merges -- <sha>` from the worktree, records each conflict the report names in `merges`, and hands the report to every reviewer it launches
3. That session launches three `graybeard` agents in one message through the `Agent` tool with `subagent_type: "graybeard"` and no `model` parameter, each prompt naming the issue, the SHA, the merge report, and one lens:

   - `spec`, the spec, the tests, and a mutation of each new behavior
   - `claims`, each factual claim against its live source and the installed version
   - `merges`, the merge report, the workflows, the lockfiles, and the hook rules

4. It takes each report as its completion notice arrives rather than polling for it, and verifies every finding against the files, per **Sub-Agent Prompt Discipline**
5. It renders the verified findings, then acts on each one by its label:

   - Write each *in-branch fix* into the log's `findings`
   - Record each *decision for the user* in `decisions`, leaving the branch as it stands
   - Record each *merge note* in `merges`
   - Stage each *follow-up* as a spec under the parent-level `docs/unfiled/` for `/file`, leaving the branch as it stands
   - Record in `contradictions` any two findings that ask for opposite edits, leaving both out of `findings`

6. Where `findings` holds a fix, it starts a fresh builder under `--revise`, per Revision Mode, which lands the revision and stops. A pick among a visual decision's takes or a direction arriving after the stop enters `directions` and starts a fresh builder the same way
7. It recruits one `graybeard` for the revision under the lens matching what it changed, reading the revision's diff from the reviewed SHA to the new `HEAD`, and treats its report the same way once, with no review after it:

   - The `spec` lens, for a revision adding behavior, whose mutations test it
   - The `claims` lens, for a revision stating a new external fact, such as a version, a flag, or a service's answer
   - The `merges` lens, for a revision touching a workflow, a lockfile, or a hook rule
   - No reviewer, for a revision changing wording alone or resolving a merge, which the session reads through `git show --remerge-diff` instead

8. It runs `/deliver`, which pushes the branch, and reads CI on the pushed head SHA through `gh pr checks`, writing each failing row into `findings` with its failing line and starting a fresh builder under `--revise` the same way, since a build is done only once its fast check is green, its branch is pushed, and CI is green on that SHA

The review of the session supervising the build may stand in for the revision's reviewer where the revision is small and a real run proved it, whereas the three reviews of the first commit never take a stand-in. Where the reviews carry no in-branch fix, no revision lands and no reviewer is recruited for one. A session whose agent list carries no `graybeard` or no `builder`, because the file or the `agents` link at the parent level arrived after the session started, launches `general-purpose` with the definition's body as its brief and `model: "opus"` in its place, and records the substitution in `decisions`. That agent keeps the model but neither the effort nor the removed tools, so the rules in its brief are all that keep it from writing.

### Supervising a Queue of Builds

A session supervising several builds keeps each one moving without the user, under the rules below.

- Hold each brief to the readiness gate under **Mode Selection** → Unattended Mode before launching its builder, and where the brief misses any of its four lines, queue the issue per `CLAUDE.md` → The Decisions Queue and take up other work
- Report a pull request ready only once CI is green on its head SHA, and send a CI failure back to a fresh builder as a finding, per step 8 of Step 14a
- Park a builder that reports STUCK, recording its issue and evidence in the decisions queue, and never launch it again on the same brief
- Move to another worktree the moment the current one waits on the user, so the open work keeps moving
- Post one plain progress line each time an item lands or is parked, naming the issue, its branch, and the commit or the reason, so the conversation alone shows how far the queue has come
- Write each pull request and issue a progress line, a queue row, a report, or `merge-order.md` names beside its link, per `.claude/rules/writing-style.md` → Linking Pull Requests and Issues
- Before the queue runs out of work, review every open branch together and write `.cache/decisions/merge-order.md` at the workspace root, giving the order the branches should merge in, each pair's conflicts, and why each sits where it does

The cross-branch review runs in two steps:

1. Run the shared overlap check, `~/.claude/decisions/bin/fleet-overlap ~/Projects/tidemark`, which prints the skeleton of `merge-order.md` from the files each open branch changes against `origin/main` and every file two branches share
2. Read each shared file's hunks on both branches, then write the skeleton into `merge-order.md` with the order and the reason for each conflict filled in
