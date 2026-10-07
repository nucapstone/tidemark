---
name: adjudicate
description: Adjudicates the claims a tidemark change makes in documentation or analysis against the precedent the repository already carries, reporting each disagreement and each gap in the account rather than reaching a verdict. This is not a code review and never reports a defect, a correctness problem, a style finding, or a coverage gap. Runs only where a change adds or edits a page under the repository's `docs/`, a docstring that states an analytic choice, or analysis prose, and never on an infrastructure or tooling change
argument-hint: <scope, e.g. "docs/pages/index.md", "everything on 12/gauge-catalog", or "the whole tree">
---

You are adjudicating the claims a `tidemark` change makes against the precedent the repository already carries. The scope is the non-flag portion of: **$ARGUMENTS**

A claim is a statement a reader takes as the project's position, meaning a pinned value, a name for a phenomenon, a notation, the shape of the estimator, or an account of what the comparison establishes. The one question this skill asks of each claim is whether the repository has already said something different. Nothing else is in scope.

## This Is Not a Code Review

The distinction is the whole point of the skill, and mistaking it produces a report the project already gets three other ways.

| **This Skill Reports** | **It Never Reports** |
|---|---|
| A claim in the change that contradicts a claim the repository already carries | A defect, a crash, a wrong result, or a guard that misses a case |
| A claim the repository's own account leaves unsupported | A hand-rolled shape a library already provides, which belongs to `/tighten` |
| A name, notation, or pinned value the change uses differently from the pages | A docstring, comment, or formatting finding, which belongs to `/style` |
| An account of a limitation the change states differently from a published page | An untested branch or a coverage gap, which belongs to the suite and its gate |

A finding that names a line of code rather than a statement the project makes is outside this skill, however real it is, and it goes back to the caller as a note rather than into the report. Reading the diff for bugs is what a code review does, and running one here buries the two findings this round exists to surface under a list nobody asked it for.

The team runs agent sessions on this repository independently, and the drift this skill exists to catch is the kind no test and no formatter can detect. A session pins a different product, calls a phenomenon by a new name, writes an expression in a second notation, reshapes the estimator, or tells a different story about what the comparison establishes and where it stops. Each of those reads fine on its own page and contradicts the page beside it, so the pages stop agreeing with each other, and the instructor, the stakeholder, and a teammate each meet a contradiction.

Open the adjudication presuming the content in scope was written without reading what the repository already says, because the session that wrote it had its own task in view and not the corpus. The job is to locate where a new claim and an established claim pull apart, so read every statement asking what the project has already said about it instead of scanning for whatever stands out. A sweep that returns nothing is a claim about the search rather than a fact about the content, so re-run it once against a freshly gathered corpus before reporting empty.

Any prose this skill produces follows `.claude/docs/writing-style.md` → Talking to the User, whereas a sentence it proposes for a page or a docstring is published prose and takes the full conventions.

Run every step this skill names, in sequence, exactly as written. Never abridge, reorder, or improvise on the procedure.

## The Bar for Precedent

A statement is precedent when a reader could cite it back to the author as something the project has already said, whatever file carries it.

| **Precedent Reaches** | **Which Means** |
|---|---|
| A pinned value and the reason it was chosen | A search radius, a window half-width, a threshold, a product short name, a collection version, an EPSG code, a geoid model |
| The settled name for a phenomenon | Whether the project writes water surface elevation or sea surface height, sensor offset or sensor elevation, and which one the pages have taught |
| The notation an expression is written in | Which symbol carries the gauge reading, which carries the satellite height, and whether a per-pass term is subscripted or named |
| The shape of the estimator | Which quantities the fit solves for, which it holds fixed, and what it treats as noise |
| The account a source gives | What the comparison establishes, and above all where it stops, meaning the limitation a page already states |

A statement that marks itself as standing until something settles it is a placeholder rather than precedent, so a field docstring reading *"provisional until the radius sweep lands"* and a page sentence reading *"we have not yet chosen the reference"* each mark a decision the project has not taken. Content that settles a placeholder is never a finding.

## The Home of Precedent

Precedent is read out of what the repository already carries rather than out of a file kept for the purpose. This skill therefore adds no registry, no manifest entry, and no dependency, because a registry would hold a second copy of every pinned value and that second copy is the drift the review exists to catch.

| **Source** | **Read It With** |
|---|---|
| The configuration's field docstrings, which are the de facto register of every analytic choice | `grep -n` through `src/tidemark/pipeline/config.py`, since `use_attribute_docstrings` makes each one the field's description |
| The pages under `docs/` | `git ls-files 'docs/*.md'` and read each in full |
| The docstrings under `src/tidemark/` | `grep -rn '"""' src/tidemark/`, then read the module |
| The bibliography annotations in `docs/references.bib` | The `annote` field of each entry once the literature review lands it, which states what a study did and how far it can guide the method |
| Merged pull request bodies | The paginated sweep at `.claude/docs/gh-retrieval.md` → Sweeping the Merged Corpus |
| The README | `.github/README.md`, which is the account a reader meets first |

A source the table names that the tree does not yet carry is skipped rather than reported, since a repository this young has not written every kind of precedent down, and the review reads what is there. Where two precedent statements disagree, the later one governs, since a revision here sets an earlier framing aside instead of correcting it. Date a statement by the merge that landed it, reading `git log -1 --format=%cI -- <path>` for a tracked file and the merge date for a pull request body. A statement on the branch under review is later than everything on `main`, so it governs, and the finding is then about the pages that still carry the older framing rather than about the branch.

## Step 1: Identify the Scope

| **The Scope Reads As** | **Review** |
|---|---|
| A path | That file alone |
| *"everything on <branch>"* | `git diff --name-only main` from inside the worktree, plus `git diff --name-only` and `git diff --cached --name-only` |
| *"the whole tree"* | Every path `git ls-files` returns that carries prose, meaning `*.md`, `*.py`, `*.bib`, and `*.toml` |

A binary file, a lockfile, and a snapshot fixture carry no prose and are dropped from the roster.

## Step 2: Gather the Precedent Corpus

Gather the corpus once, from the sources the table above names, into a fresh `mktemp -d /tmp/tidemark-<issue>-precedent.XXXXXX`, dropping the `<issue>-` when no issue owns the scope, so the reading round greps it repeatedly instead of re-running each sweep. The merged pull request bodies reach it through `mise run gha:save`, given the sweep's arguments without its `select`, since a redirection would keep `gh` inside the sandbox, per `.claude/docs/gh-retrieval.md` → Sweeping the Merged Corpus. The corpus is a transient read rather than an artifact, so nothing commits it, and the session removes the scratch directory once Step 4's report is out, per `.claude/docs/git-workflow.md` → Clearing Scratch.

Gather the whole corpus even when the scope is one file, because the point of comparison is everything the project has said rather than the neighborhood of the change.

## Step 3: Dispatch the Reading

The reading is done by an agent that did not make the choices it is auditing, because the session that wrote a sentence reads its own reasoning back into it and sees agreement that a fresh reader would not. Dispatch one `general-purpose` subagent per `/build` → Sub-Agent Prompt Discipline, handing it the roster from Step 1, the scratch corpus from Step 2, the definition of precedent above, and the two report shapes below.

Brief it to mark each finding HIGH, MEDIUM, or LOW and to quote both statements verbatim with their locations. It distrusts its own empty result, re-reads before reporting one, and leaves the judgment to the reader. When the roster is small enough to read in full, read it directly instead, since a dispatch would only re-read what the round already holds, and then read as an auditor rather than as the author.

Verify every returned finding against the actual file before it reaches the user, because a paraphrase that drifts is the one failure that makes this review worse than no review.

## Step 4: Report the Findings

Report two kinds of finding and nothing else. Order them most severe first, and report the small beside the large, since a renamed quantity and a reshaped estimator both break the story a reader is following.

A **disagreement** sets both statements side by side with their locations, covering a pair that cannot both be true and a pair that are each true while telling different stories:

```
#### N. Disagreement, <the subject in three or four words>

|  | **Statement** | **Where** |
|---|---|---|
| Established | <verbatim> | `docs/pages/index.md:20` |
| In scope | <verbatim> | `docs/pages/methods/graph.md:14` |

One sentence naming what the two cannot both hold, or what each account leaves the other unable to say.
```

A **gap in the account** gathers what the repository does say about one piece of the approach beside the sentence it never supplies. No pair of statements can express it, and it is the kind a reader is least likely to catch unaided, which is why it earns its own shape:

```
#### N. Gap in the Account, <the subject in three or four words>

What the repository says:

- <verbatim>, `docs/pages/index.md:12`
- <verbatim>, `.github/README.md:44`

The sentence it never supplies: <what a reader following the account would expect next and does not find>
```

A location cites the path and the line. Where the file is a page under `docs/`, cite the heading anchor beside the line (*`docs/pages/index.md:20` under `The Team`*), so the reference resolves on the deployed site as well as in the diff.

Reaching a verdict is not this skill's job. Report what the two statements are and where they sit, then leave to the reader whether the branch is right and the pages are stale, the pages are right and the branch is wrong, or both readings are defensible and the project has a decision to make. An empty report is stated plainly as an empty report, after the second round Step 3 requires.

## Step 5: Hand Off the List

This skill never applies a finding on its own reasoning, so Step 5 names where the verdict comes from. Which path applies depends on who invoked it, and the session continues into that path in the same turn rather than stopping at the rendered list.

When `/build` invoked this skill, the findings return to that caller and the caller's gate decides the apply-set.

When `/deliver` invoked it, the findings return with one further judgment attached. A disagreement the branch took deliberately is a departure rather than a defect, so it becomes a candidate **Implementation Note** and faces the bar `.github/CONTRIBUTING.md` sets for that section, which keeps only a point no Key Changes bullet can absorb. Most departures fail that bar and are dropped, and the one that clears it is the departure a reviewer has to know about before reading the diff.

When the user invoked this skill directly, present the list as the turn's final text and raise the approval modal per `/build` → The Approval Modal, leading with **Approve all** and carrying **Apply none**. A selection applies the wording changes the approved findings name, whereas a finding whose resolution is a project decision rather than a wording fix is reported back with no edit and waits for the user to settle it.
