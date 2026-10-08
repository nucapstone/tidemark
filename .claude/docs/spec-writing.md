# Spec and PR Writing

The issue spec that becomes a filed issue's body and the PR body that reaches GitHub through `gh pr create` share the content conventions below, and both are published prose taking the full conventions at `.claude/docs/writing-style.md`. A spec waits for one last review in the folder under `docs/unfiled/` named for the milestone it is planned for (*`docs/unfiled/0.1/`, `docs/unfiled/0.2/`, and so on*), so a teammate sees at a glance what each week carries. A session files a spec, and replaces a filed issue's body, only through the `/file` skill at `.claude/skills/file/`, which holds the draft to the checks below and reads it against this file, and the Bash hook denies a bare `gh issue create` or `gh issue edit` that goes around it. Filing that way bypasses GitHub's own templates, so `.github/ISSUE_TEMPLATE/spec.md` carries this shape for a teammate filing in the browser instead, with `bug.md` beside it pre-labeled for a defect. The release sweep that files each folder and the removal of every local copy once published are set out at `.claude/docs/git-workflow.md` → Documentation Ceremony, the literal PR body structure at `.claude/docs/pr-template.md`, and the retrieval recipes at `.claude/docs/gh-retrieval.md`.

## Spec Frontmatter

An unfiled spec opens on YAML frontmatter carrying the metadata GitHub keeps in its own fields, leaving everything below the closing fence as the filed issue body verbatim:

```markdown
---
title   : Build the gauge catalog with positions and datums
labels  : [🛟 gauges, 🌐 geodesy]
depends : [12]
---

Every comparison starts from where a gauge is and what its readings are measured against, and no single table carries both for Maine's network today:
```

| **Field** | **What Filing Sets** | **Rule** |
|---|---|---|
| `title` | `--title` | Sentence case, every code token backticked, and within the title limit under The Checks a Spec Takes |
| `labels` | One `--label` flag apiece | Names from `.github/labels.toml` verbatim, one per domain the work touches, so a spec often carries two (*a catalog of gauges and their datums takes both `🛟 gauges` and `🌐 geodesy`*). A spec whose work fixes a defect or ends in a finding takes `🦞 bug` or `✨ discovery` beside its domain labels |
| `depends` | One blocking edge apiece, wired through `gh issue edit --add-blocked-by` per `.claude/docs/issue-deps.md` | Issue numbers, or the slug of a spec not yet filed, which filing maps to the number `gh issue create` returns, and these entries rather than the milestone folders record what a spec waits on |

The colons align across the block, and these fields are the whole set. A spec carries no `status`, `owner`, `milestone`, or `reviewer`, because the milestone is set at filing time from the one open milestone and the assignee from whichever teammate takes the issue, and a PR body has no frontmatter at all.

## The Spec Lead

Everything before the `### Requirements` header is the lead, and it stays compact and actionable, describing the problem and what must change rather than how to implement it.

- Cap the lead near **150 words**, counted before filing rather than trusted to feel short, because past that it is carrying the same information twice, where three paragraphs is already generous and one paragraph over two bullets is a shape that reliably works
- Cut the sentence restating a bullet's consequence, the paragraph justifying a constraint the numbered requirements already impose, and any background a reader of the tracker already holds, because every one of those is true and none reads badly, which is exactly how padding survives a draft
- Reach for a bare `#NN` wherever a prior ticket has already explained something, so the canonical explanation stays in one place
- Trim whole sentences rather than compressing each surviving one into a fragment, since document-level concision is a different axis from `.claude/docs/writing-style.md` → The Voice, which keeps full sentences with their connectives, and the register and the italicized asides all stay

## The Voice a Spec Takes

`.claude/docs/writing-style.md` → The Voice governs every sentence in a spec, the lead and the numbered requirements alike, and these failures recur in a first draft:

| **Failure** | **Fix** |
|---|---|
| The lead inventories every defect, stating the whole ticket twice | The lead says what is wrong and what the ticket is for, leaving each mechanism, figure, and path to the requirement that acts on it, and a figure enters the lead only where it is the reason the ticket exists |
| A metaphor stands in for an operation (*a defect "sits in" a surface, an action "floats to" a version, a pass "lands on" a gauge, a loader "hands" a frame "fresh columns"*) | The literal verb (*is in, installs, crosses, adds*) |
| Four findings share one clause, or a dropped `that` sends a reader into the wrong reading of a relative clause (*"the gauges the stakeholder provides"*) | One operation per sentence, and the `that` restored wherever the embedded subject is a compound noun |

## Never in a Spec

| **Never** | **Because** |
|---|---|
| Another local file, whether a reference to another unfiled spec by filename or a narration of local-file housekeeping (*"this absorbs spec X", "supersedes Z"*) | *A spec becomes the issue body verbatim, and supersession is tracked by deleting the absorbed file* |
| A task that updates an internal convention document, such as *"update the plotting reference with a map convention"* | *The update still happens at build time in the change that needs it, whereas the spec carries only what the research work must deliver* |
| The buildout, such as a sentence about the cadence a `/build` session keeps | *A spec describes what changes and what must hold afterward, never how the build runs* |
| The class as the reason | *The tracker is the research project's rather than the course's, so where a ticket exists because the class asks for it, the `🐟 classroom` label carries that fact and the lead describes the work in the project's own terms* |

The sentence assigning such a task comes out of the spec entirely rather than being reworded to drop the path. A spec whose own focus is that convention names it freely.

Before drafting a new spec, confirm that no other open issue already plans the same work, and read the milestone's open issues before filing into it, since a teammate may have filed the same slice from their side.

## Bug Specs Run Terse

A bug spec stays terse and high-level, stating the bug, the fix, and the before-and-after diff, and it skips the `### Requirements` scaffold. The full solution and implementation detail belong in the worktree at build time rather than packed into the spec.

## Requirements as Their Own Section

A `### Requirements` header and its numbered scaffold earn their place only when the spec carries three or more non-standard steps, and below that the header, the `---` divider, and the numbering all come out, so the requirement or two reads as one passage inside the lead.

- Tests are standard work on every spec, so they never count toward the threshold and never stand as a numbered requirement
- A ticket carries one coherent deliverable of three or more steps rather than one step apiece, so a loader's fetch slice, its caching slice, and its catalog slice are requirements inside the loader ticket rather than tickets of their own, whereas a docs-only or figure-only ticket earns its place only as a substantial self-contained deliverable
- A bump spec names, in one sentence, the version it moves to and the release draft the new version keeps current (*"Bump the package to `0.2.0` so each merge refreshes the release draft"*), and leaves the lockfile and the citation out, since `mise bump` updates both along with the manifest
- The opening verb varies across the numbered requirements, and the section closes on its last one, adding no summary, recap, or test-pinning line beneath

## The Checks a Spec Takes

`mise run drafts:lint` reads a draft opening on frontmatter as a spec and holds it to the checks below, beside every check `.claude/docs/pr-template.md` → The Lint sets for a PR body. Each word limit is declared once, in `Spec.limits` in `.claude/drafts/lint.py`, which the rows below name rather than restate. The Bash hook holds a `gh issue create` or `gh issue edit` to the same rules, reading the body from its `--body-file`, the title from its `--title`, and each label from its `--label` or `--add-label`.

| **Check** | **Flags** |
|---|---|
| Frontmatter | A block that does not read as YAML, a field other than `title`, `labels`, and `depends`, a label absent from `.github/labels.toml`, and a `depends` entry that is neither an issue number nor a kebab-case slug |
| Title | More words than the title limit, a code span counting as one, since the pull request that closes the issue and its squash commit on `main` carry the title whole |
| Lead | More words than the lead limit before `### Requirements`, or across the whole body where no such section appears, which is the lint's reading of the cap near 150 words under The Spec Lead, with a code span counting as one word and a fenced block, a link's address, and a footnote definition counting as none |
| Requirements | A `### Requirements` section holding fewer than three numbered requirements |
| Nested list | A lead-in that does not end in `:`, a child off the three-space indent, and siblings that disagree on a trailing period, per `.claude/docs/writing-style.md` → Lists |
| Long requirement | A numbered requirement past the requirement limit, reported as a candidate for a nested list, which the reading round in `/file` settles, so it fails neither the lint nor a filing |
| Site link | A link to `tidemark.fyi` written outside bold, per `.claude/docs/writing-style.md` → Site References |

## Naming What a Spec Proposes

- A spec that proposes a new label, a subpackage, a CLI subcommand, a task, or a config key names it by `.claude/docs/taxonomy.md`, so the spec carries the conventional form from the first draft rather than renaming it later
- A spec that carries an open design pick (*a label color, a product choice, a datum*) states the guardrails the pick must satisfy and describes doing the discovery as a bounded step rather than resolving the pick during backlog planning
- A foundational item other specs depend on is sequenced ahead of them through its `depends` entries

## Cited Sources Inside a Spec

A requirement that fixes an analytical choice (*which SWOT product, which geoid model, which tidal datum*) names the authoritative document the choice rests on, in the form a reader can follow (*a product description document's title and version, a NOAA datum page, a library's documentation page*), because the class's LLM policy holds the team to explaining every such choice and the spec is where the choice is first written down. A link to a canonical documentation page is fine, whereas a GitHub `tree/` or `blob/` URL is not.

A claim resting on a published study cites it with a Markdown footnote named for the study's key in the repository's `docs/references.bib`, its definition at the foot of the spec holding the citation and its DOI in the form `.github/CONTRIBUTING.md` → Citing a Study sets out. The issue, the PR that closes it, and the pages therefore cite one study under one key. A study the file does not yet hold takes a key in the same `<surname><year>` form, and the branch that first cites it from a page adds its entry.

Every organization, dataset, service, and library a spec names is linked on its first mention to the canonical page that describes it (*the mission's site, the collection's PO.DAAC page, the ERDDAP, an API's documentation, a library's documentation*), so a reader of the issue reaches the source the work derives from without a search, and the README and the pages under `docs/` link their sources the same way.

## Release-Notes Phrasing

- When describing the prose that precedes the generated PR list in release notes, say *"context"* or describe the content directly, and avoid the *"human-curated body"* framing
- That prose never spends its opening on the version, its ordinal, or its release line, because the release page already carries the tag above the body and repeats it in the changelog link beneath
- The *"The second weekly release"* shape reads as a template rather than as a sentence, so the opener names what the release delivers and lets the tag carry the numbering
