# PR Body Template

A PR body takes the structure and the register below and passes the lint described here before it reaches GitHub through `gh pr create --body-file` from a scratch file under `/tmp`. That file is renamed to end in `.junk` once `gh` returns, so the sweep removes it, per `.claude/docs/git-workflow.md` → Clearing Scratch. `.github/PULL_REQUEST_TEMPLATE.md` carries the same sections for a teammate opening a pull request in the browser, naming Implementation Notes in a comment rather than pre-filling it, where GitHub pre-fills the body from it and drops every author-only comment. The route and the reason for it live at `.claude/docs/git-workflow.md`, and a PR body is published prose that takes the full conventions at `.claude/rules/writing-style.md`, never the shorter set that governs conversation with the user. The class's LLM policy binds it too, in that the user and their teammates have to be able to explain every line the PR carries, so the body describes what the code does in words either of them would say aloud.

## The Template

```markdown
### 🌊 Quick Summary

Two or three sentences naming what the PR delivers.

---

### 🗺️ Key Changes

- Adds the first change in one sentence, naming what changed, where it lives, and what a reader notices

- Pins the second change the same way, leaving how it works to the diff

- Expands the third change

---

### 🔭 Implementation Notes

Optional and usually absent. Keep only what a reviewer has to know before reading the diff and what no Key Changes bullet absorbs, one `####` subsection per point.

---

### ⚓ Files to Review

- [`pyproject.toml`](https://github.com/nucapstone/tidemark/pull/<PR>/files#diff-<SHA-256 of the path>)

---

### 🪢 Related Issues

- Closes #N
```

| **Piece** | **Rule** |
|---|---|
| Frontmatter | None, unlike an unfiled spec, since nothing about a PR body waits on disk |
| Title | Travels as the `--title` flag in the `[N] Descriptive title` form from `CLAUDE.md` → Pull Requests, single-quoted, free of the 🌊 |
| Labels | Travel as one `--label` flag apiece, carrying whatever the issue already sets |
| Dividers | A single `---` between sections |
| Anchors | The project marks in order, 🌊 on Quick Summary, 🗺️ on Key Changes, 🔭 on Implementation Notes, ⚓ on Files to Review, 🪢 on Related Issues |
| Files to Review | Written once `gh pr create` returns the number its links need, per `.claude/docs/git-workflow.md` → Opening the PR, and left out where the branch changes no file under `src/` and leaves `pyproject.toml` alone |
| Page References | A page on the site or one of its sections the body names or changes, written as a bold link to its address (*"Adds **[The Gauge Series](https://tidemark.fyi/data/series)** page to the site's **[Data](https://tidemark.fyi/data/)** section"*), per `.claude/rules/writing-style.md` → Site References |
| Related Issues | `- Closes #N` lines and nothing else, because a *"Builds on"*, *"Depends on"*, *"Related to"*, or *"Extends"* bullet describes a dependency that belongs in GitHub's native issue dependencies |
| Citations | A study the body cites takes a Markdown footnote named for its key in `src/tidemark/site/citations/tables/references.bib`, the definitions after the Related Issues list in the form `.github/CONTRIBUTING.md` → Citing a Study sets out |

## A PR Body's Subject

A PR body describes only what changed, because the reader has the diff and wants the punch list of what landed rather than the author's thought process. The litmus test before publishing is whether a section could be deleted without changing the reader's understanding of what the diff does.

| **Section** | **Carries** | **Never Carries** |
|---|---|---|
| Quick Summary | Two or three plain sentences naming what the PR delivers, opening on a verb that varies across PRs, preferring the issue title's own (*`Build` becoming "Builds"*) and reaching for *"Introduces"*, *"Ships"*, *"Delivers"*, or *"Establishes"* where it does not fit | Rationale, a verb that opened the last three summaries |
| Key Changes | One change someone outside the diff notices per bullet, per Choosing the Key Changes below, in active present tense (*"adds", "pins"*), a blank line between bullets, and one sentence of about 20 to 35 words that stops at what changed, where it lives, and what a reader notices | Parenthetical rationale, the imperative form commit messages use, a test, a helper rename, or an instruction-file edit listed apart from the change it supports, and the mechanism the diff already shows, meaning the steps a change runs, each file an exception is written into, and the reason behind each choice |
| Implementation Notes | A point a reviewer has to know before reading the diff and that no bullet absorbs, one `####` subsection in title case per point, each as long as the point needs, and the one note that reliably earns its place here is a data-access constraint a reader has to know before running the commands **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives | A boundary or a visible side effect one bullet carries as a clause, a summary of how the code behaves (*a fetch's file counts, a before-and-after statistic, a note that nothing regressed, a verification report*), a design choice the diff makes obvious, a bullet restated at length, alternatives considered, an accounting for an untouched file, a citation of the spec, the issue, or a numbered requirement, a thing provisioned and then removed within the branch |
| Files to Review | One bullet per changed file under `src/` and for `pyproject.toml`, its path as the text of a link to that file's diff on the pull request's Files tab, so a reviewer reading the package alone reaches each file in one click | A test, an instruction file, a page, a workflow, a task, a lockfile, or a sentence describing any file |
| Every section | What the diff does, the PR's assignee standing for who did it | A teammate's name, which appears only in the files that must name the authors (*`LICENSE.md`, `CITATION.cff`, the README's Attribution section*), and the process that produced the change, per `.claude/rules/writing-style.md` → The Process Stays Out |

### Choosing the Key Changes

A Key Changes bullet names a change someone outside the diff notices, meaning a new task, subcommand, record, or report, a change to what the site, the badge, or a workflow run's summary shows, or a change to how a workflow, a gate, or a command behaves. Whatever exists to make such a change work is named inside the bullet of the change it serves or left out of the body, since the diff carries it for a reviewer who wants it.

| **Stays a Bullet** | **Named Inside Its Change or Left Out** |
|---|---|
| A new task, subcommand, record, or report (*`repo:tally`, `Roles` on `Palette`*) | The tests that pin a change |
| A change to what a reader of the site, the badge, or a workflow run's summary sees | A rename inside a test helper or a fixture |
| A change to how a workflow, a gate, or a command behaves | An entry kept current in `.claude/CLAUDE.md` or `.claude/docs/`, and a page's wording brought in line with the code |
| A dependency added or removed | A configuration read, a template filter, or a palette ramp step one of the key changes needs |

- Two bullets describing two halves of one change merge into one
- A bullet is one sentence that stops at the change and its effect, so the mechanism a reviewer reads in the diff (*the order of the steps a skill runs, every file an exception is written into, the flags and values a command takes, the reason behind each choice*) stays out of it, and a second sentence is the sign the bullet has started explaining how the change works rather than what it is
- A PR whose issue is itself about tests or instruction files keeps those as its key changes
- `drafts:lint` flags a bullet whose every path is a test, an instruction file, or a Markdown page while another bullet names code, per The Lint below

| **Explains the Mechanism** | **Stops at the Change** |
|---|---|
| *"Adds `--no-user` to `/build` in `.claude/skills/build/SKILL.md`, whose Unattended Mode section takes Approve all at every gate and the lead option at each handoff, renders every findings list before applying it, starts only from an existing worktree, and rereads its setting from an ignored JSON file in the worktree's cache at every round, so a summarized context resumes in the same mode"* | *"Adds `--no-user` to `/build`, which takes the lead option at every gate, rereads its mode from an ignored file each round, and logs every choice it makes in the user's place for `/deliver` to set out"* |

### Keeping a Note

A drafted note faces two tests in order, and failing either deletes the note rather than shortening it, however interesting the fact it carries:

1. Does a reviewer have to know the point before reading the diff
2. Does a bullet carry it neatly, wherein an edit folds what the note holds into that bullet and drops the section

The second test runs by writing the note as one clause of the bullet nearest it, and the note survives only when that clause will not fit, because the two shapes a note most often takes both fold:

| **Note** | **Folds As** |
|---|---|
| A boundary around what one change guarantees (*a history read through a cache that can miss the previous deploy's total*) | A *"where"* or *"since"* clause closing that change's bullet (*"…, where a workflow run starting within ten minutes of the last deploy can miss that deploy's total"*) |
| A visible change reaching past the issue's scope (*the site's body text repainting under a coverage issue*) | The values that change, named in the bullet of the change that causes them (*"…, setting the site's light body text in the near black"*) |

What survives is a point no single bullet owns, such as a data-access constraint a reader has to know before running the commands **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives, or a boundary spanning several bullets that none of them states alone, and where nothing survives the section is omitted.

A subsection that enumerates distinct items renders as a prose lead-in ending in a colon followed by a bulleted list with blank lines between bullets, whereas one carrying a single line of reasoning stays prose.

### Plain Sentences Carrying Real Names

A PR body fails on register in two opposite directions, and both are equally disqualifying, so neither rule below is ever satisfied by trading against the other. Every sentence reads the way you would say it aloud to another engineer sitting beside you, which is a register that stays fully technical while sounding like speech.

| **Failure** | **Shape** | **Fix** |
|---|---|---|
| Compressed jargon | A noun phrase stacking three or four modifiers into a name for something the sentence never introduced (*"the pre-matchup datum-offset correction", "the pass-window gauge interpolation"*) | *Unpack it into the clause it stands for* |
| Going vague to escape it | A smooth sentence a reviewer cannot check against the diff (*"improves how the loader handles gaps", "a fix to the datum logic"*) | *Name the function, module, column, product, or task, since `load_station`, `ssha_karin`, `matchup.pair_passes`, and `mise run py:test` are precision rather than jargon* |

The register both rules point at, in one worked sentence:

| **Register** | **Sentence** |
|---|---|
| Jargon | *"the pre-matchup datum-offset correction reads the geoid at the wrong node"* |
| Vague | *"the matchup sometimes uses the wrong datum"* |
| Right | *"`pair_passes` reads the geoid undulation at the gauge's position, and before `to_navd88` runs the SWOT height it pairs against is still above the ellipsoid, so the two readings differ by the undulation"* |

The third names more code than either of the others while reading as a spoken sentence, and it binds Key Changes bullets exactly as it binds Implementation Notes prose.

### Exemplars and Their Omissions

The merged PRs on `main` are the corpus a later draft reads for section order and bullet shape, and the shapes below name the bar each one is held to.

| **Note** | **Shape** | **Verdict** |
|---|---|---|
| One that holds the bar | Draws a boundary around what the code guarantees, in a title written from the behavior rather than from what a ticket omitted, so *"A Gauge Without a Surveyed Elevation Is Skipped, Not Estimated"* states that the matchup leaves such a gauge out of the comparison and reports it by station id, without measuring the choice against anything | *Kept, with its Key Changes bullets carrying the loader, the catalog column, the skip, and the report, and the note mentioning none of them, because a bullet already carried each* |
| One that drifts | Opens correctly on an adjacency change reaching three subpackages, which is the kind of point no single bullet absorbs neatly, then adds a paragraph accounting for which figures re-rendered and another reporting a matchup count of 412 against 398 | *Both added paragraphs describe behavior, and both are deleted before the body is presented* |
| One that folds | Names a real boundary (*"The History Can Trail the Last Deploy by One Total"*), in that the Pages cache can hand a run the history from before the previous deploy, yet the whole point is one clause of the bullet that writes the history | *Folded into that bullet as its closing clause, and with no other note surviving, the section omitted* |

## Overlap With Another Issue

A branch that lands work another issue's spec names records the overlap in two places, so whoever picks that issue up later reads what already landed before starting it.

- The body carries one `####` subsection under Implementation Notes naming each overlapped issue, what of its scope this branch landed, and what it leaves to that issue
- Each overlapped issue still open takes one comment linking the pull request and stating the same, drafted beside the publish recipe and posted only with its approval, once `gh pr create` returns the number the link needs
- A closed issue the branch reaches takes the subsection alone, since nobody picks it up again

## Close Comments

A close comment on an issue or PR is the user's own voice recording a decision they made, so it reaches for first-person agency rather than third-person observation.

- A sentence describing behavior without naming the decider (*"should break", "produces", "ends up"*) is rewritten to name them (*"I want X to break", "I rejected it because"*), and the bullets enumerating reasons carry that agency too
- This governs close comments alone, leaving Key Changes bullets and commit-message bullets third-person, since those describe the diff
- The pseudo-header ban from `.claude/rules/writing-style.md` binds here without relaxation, covering the `**Label.**` inline-bold opener as much as the `**Why:**` form, so a bullet listing one of several reasons names its concept directly as the sentence's subject instead

## Header Conventions

Section sub-headers at every depth (*`##`, `###`, `####`, `#####`*) use title case rather than sentence case, and the rule itself lives at `.claude/rules/writing-style.md` → Headings, so this file only names where it applies.

| **Surface** | **Casing** |
|---|---|
| Every PR body sub-header, every page heading under the repository's `docs/`, every heading in a reference file | Title case |
| An inline code identifier (*`` `ssha_karin` ``, `` `DataFrame` ``*) | Its original source casing |
| An unfiled spec's H1, and the descriptive half of a PR title following its `[N]` bracket | Sentence case |

## The Lint

Before the draft is presented, `mise run drafts:lint` scans it and prints `clean` with a zero exit on a clean draft, or one `path:line: kind (token) -> snippet` line per finding with a nonzero exit otherwise.

| **Check** | **Catches** |
|---|---|
| Local-only path | `~/Projects/`, `~/Documents/`, `~/.claude/`, `/Users/`, and each parent-level tree under `docs/` that `CLAUDE.md` → Hard Rules names |
| Connective | An em-dash, a semicolon joining two clauses |
| Banned word | `footgun`, `namely` |
| Supporting bullet | A Key Changes bullet whose every backticked path is a test, a Markdown file, or a path under `.claude/docs/` or `.claude/skills/`, beside another bullet naming code |

A draft opening on frontmatter reads as an issue spec and takes the further checks `.claude/docs/spec-writing.md` → The Checks a Spec Takes sets out. A path that clears the lint is still confirmed against `git ls-files` from inside the worktree, because a path that looks in-repo yet is untracked must not ship either. The repository's own `docs/` is tracked, so `docs/pages/index.md` is a legitimate citation and the lint leaves it alone.
