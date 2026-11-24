---
paths:
  - "**/*.md"
  - "**/.claude/hooks/advice.toml"
---

# Writing Style

Claude Code loads this file into a session once it reads, writes, or edits a Markdown file or the hook advisories, and `.claude/CLAUDE.md` → Writing and Comments keeps each prohibition and duty here loaded in every session as one line, so this file holds their examples, tables, and reasons. This canonical writing-style guide governs every piece of Markdown prose the project carries, meaning the instruction files the repository tracks (*`.claude/CLAUDE.md`, every file under `.claude/docs/`, every rules file under `.claude/rules/`, every `.claude/skills/*/SKILL.md`, every agent definition under `.claude/agents/`, the hook advisories in `.claude/hooks/advice.toml`*), the untracked material at the parent level (*every file under the parent-level `docs/`*), and everything that ships to GitHub (*the README, a site page, an issue spec, a PR body, a release note, a commit message*). The rules for `#` comments and Python docstrings live at `code-comments.md`, which diverges from this file where code differs from Markdown.

---

## Two Audiences

The rules differ by audience rather than by topic.

| **Audience** | **Covers** | **Takes** |
|---|---|---|
| Published prose | *The README, a page under the repository's `docs/`, an issue spec, a PR body, a release note, a commit message, a docstring, a skill or agent file, a hook advisory string* | The full conventions in this file, because a teammate, the instructor, and the stakeholder read them |
| Conversation with the user | *A findings list, a round report, a status summary, the answer to a direct question* | The narrower set under Talking to the User, without the ornamental conventions (*italicized parentheticals, bolded metrics, the ban on the sub-eight-word opener, the preference for flowing prose over bullets*) |

These rules bind both audiences, because each is about precision rather than register:

1. The anthropomorphism ban
2. The made-up-verb and compressed-shorthand ban
3. The *"footgun"* ban
4. American spelling
5. The engineer-speech test gating the first three

Never trade one audience's rules for the other's, in that shortening a README because a conversation runs short is the error that produced this split.

---

## Connectives

This rule reaches every file, in that three punctuation marks a default writer reaches for as clause joiners are off-limits, and the connective that names the relationship takes their place.

| **Mark** | **Banned Use** | **Instead** |
|---|---|---|
| `—` em-dash | Any use at all | The connective word, or a comma plus a connective |
| `;` semicolon | Joining two clauses | *"X is true, and Y follows"*, *"X is true, so Y follows"*, or a rephrase |
| `:` colon | Joining two clauses (*"The point is clear: we move forward"*) | *"The point is clear, so we move forward"* |

The repertoire to draw from, varied across paragraphs so no single word becomes a habit:

> *meaning, in that, whereas, because, resulting in, such that, wherein, leaving, forcing, where, since, with, given that, as, so, and, but, while, although, even though, despite, after, before, when, once, until, unless, by, through, via*

### Acceptable Colon Uses

1. Introducing a list (*"the three steps: fetch, match, compare"*)
2. Introducing a label or title (*"Figure 1: Water level at Portland across the pass"*)
3. A mid-heading separator for a numbered step (*"Step 1: Read Context"*)

### Banned Words

| **Word** | **Rule** | **Instead** |
|---|---|---|
| *"footgun"* | Banned outright | *"risk"*, *"hazard"*, *"trap"*, or the specific failure mode |
| *"namely"* | Banned as a connective | *"in that"* or *"meaning"* |

---

## Anthropomorphism and Made-Up Verbs

The single test behind every rule here is whether an engineer would actually say the sentence to another engineer.

- Never anthropomorphize code, tools, or findings. Code does not *"want"*, *"ask for"*, *"care"*, *"know"*, or *"carry"* an attitude, a tool holds no opinion, and a result does not *"defend"* a gap or *"suggest"* something on its own, so name the mechanical fact (*the function reads the key, the check fails on drift, the default is `true`, the measurement shows*)
- Keep the fixed idioms every engineer says without thinking (*a function "expects" two arguments, the interpreter "complains"*), and cut attributed desire, intent, or belief
- No casual software jargon or startup-deck metaphor for code behavior (*a surface "painting from" a source, a change "riding" a refactor, a PR that "takes the opening to" act, a transform that "works in" a gap, a model that "buys" accuracy*), and reach for the literal verb (*reads, removes, moves, includes, is declared, addresses, yields*)
- Plain location idioms stay (*a value "lives in" a file, a default "baked into" the config*), gated by the same test
- No made-up verb or compressed shorthand no engineer would say out loud (*a value "open-coded" into a function, several call sites sharing "a config read"*), so say it plain with the real terms and symbol names kept (*"each step reads `config.radius` directly", "the three loaders duplicated this fetch"*)
- A verb that doubles as the literal operation stays (*a task "fetches" the granules, a helper is "threaded through" three steps*)

Precision in measurement stays, whereas compression in language goes, and four compressions recur:

| **Compression** | **Example** | **Replacement** |
|---|---|---|
| Invented codenames | *"the champion", "the golden pass"* | *The thing itself, so the median-of-passes estimator, the pass on 2026-08-14* |
| Anthropomorphized findings | An advantage *"lives"* somewhere, a residual *"suggests"* something | *Who measured what and what the number shows* |
| Table-geometry shorthand | *"the estuary rows sit inside the open-coast spread"* | *The estuary gauges differ from their surveys by less than the open-coast gauges differ from each other* |
| Parallel constructions turned for their own sake | *"more passes buy precision but never buy accuracy"* | *One plain statement of the finding* |

Vocabulary the document has already taught is not compression, so a term introduced in an earlier section and a term the mission's own documentation uses (*a swath, a pass, a granule, a datum*) both stay.

---

## The Voice

A sentence in this voice opens on its subject and the literal verb of the operation, carries one connective, and ends on the effect.

| **Misses From One Side** | **Misses From the Other** | **The Voice** |
|---|---|---|
| *"It returns the frame. It also returns one notice per station it did not recognize."* | *"a remeasured half width rewraps the offset it was taken against"* | *"It returns the frame beside one notice per station it did not recognize"* |
| *"the loop walks each pass and grows a window"* | | *"the loop reads each pass and extends a window"* |
| *"answers `None` where it declines"* | | *"returns `None` where it declines"* |
| *"Cross-Datum Matchup Residual Distribution"* | | *"How the Residuals Spread Once Both Heights Share a Datum"* |

- Terse means fewer sentences rather than shorter ones, so a paragraph takes full sentences with the connective between the mechanism and its effect
- A chain of three clauses hung on one subject splits at its second connective, and a chain of four or more splits at its natural seam into two flowing sentences, both halves keeping their evidence
- Each figurative verb gives way to the literal one, and a title reads as a spoken sentence rather than as a stack of modifiers
- A sub-eight-word sentence opening a paragraph or a section folds into the next clause with a connective, which governs published prose alone, since a four-word answer to a direct question is the right length in conversation
- Prose that revises earlier work says *refine*, *expand*, or *set aside* rather than *fix* or *correct*, so nothing implies the earlier work was wrong, which holds for a commit bullet and a pull request body as much as for a page, while the conventional `fix` type still marks a commit that repairs a defect

---

## Commas

The comma discipline leans heavy, so a comma lands wherever a careful reader would pause and the grammar allows one, and the bullets below name where a comma lands and where it is skipped.

- Always take the serial comma, the Oxford comma, before the last item of a list of three or more, whether the items are words, phrases, or clauses (*"the satellite, the gauge network, and the NOAA stations"*)
- Always set off an introductory adverbial phrase or clause (*"Before fixing a radius, we looked...", "On the Portland series, the residual..."*)
- Take the optional comma at a genuine pause, including after a short transitional opener (*"So, the fetch runs first"*), before a coordinating conjunction joining two independent clauses, around a mild parenthetical, and after a transitional adverb
- Skip the mid-sentence comma-pair interruption, so *"the answer, to me, is..."* becomes *"the answer to me is..."* or *"I think the answer is..."*
- A comma plus a connective word replaces the em-dash or semicolon, never a bare comma joining two independent clauses

---

## American Spelling

Every artifact the project carries spells in American English, covering published prose and conversation alike. The gauges sit on the Maine coast, the stakeholder is at the Gulf of Maine Research Institute, the class is at Northeastern, and every product and datum the analysis rests on is published by NASA, NOAA, or the National Geodetic Survey, so American spelling is what the sources already use and what a reader here meets everywhere else. The rule reaches an identifier and a file name as well as a sentence, so a local holding a station catalog is `catalog` rather than `catalogue`.

| **Instead Of** | **Write** |
|---|---|
| colour, behaviour, favour, labour, neighbour | color, behavior, favor, labor, neighbor |
| centre, metre, fibre, calibre | center, meter, fiber, caliber |
| organise, normalise, prioritise, analyse | organize, normalize, prioritize, analyze |
| modelling, labelled, travelling, signalling | modeling, labeled, traveling, signaling |
| defence, licence as a noun, practise as a verb | defense, license, practice |
| grey, catalogue, programme, artefact, judgement | gray, catalog, program, artifact, judgment |
| whilst, amongst | while, among |

- A proper noun keeps whatever spelling its owner uses (*the National Oceanography Centre*), and so does a quotation, since changing either misnames the thing being named
- The SI unit is written meter and liter, matching NOAA's and NASA's own publications, whereas the symbols `m` and `L` are unaffected
- A library keeps the spelling of its own interface, so a call passes whatever the API declares while the prose around it stays American (*`concurrent.futures` names `Future.cancelled()`, and the project writes canceled*)

---

## Pseudo-Headers

A pseudo-header is a bolded label that opens a paragraph and acts like a sub-heading without being one (*`**Why:** Because of X.`, `**Result:** The residual halves.`, `**Note:** Run this first.`*), and it is forbidden.

- Section structure goes through the heading hierarchy (*`##`, `###`, `####`*), and everything else is prose
- A paragraph that would benefit from a label promotes the label to a real heading, rephrases so the framing sits in the sentence, or drops the label
- A bolded opening sentence is fine when it is a substantive complete sentence that would still pull its weight unbolded (*`**Comments state logic rather than motivation.** The reason a design was chosen...`*), whereas `**Stay simple.**` or `**Note.**` fails that test

---

## Parenthetical Asides

Italicize parenthetical clauses in Markdown prose as `(*like this*)`, the asterisks sitting immediately inside the parentheses.

```markdown
The network (*about twenty gauges along the Maine coast*) reports every six minutes.
```

- Use an aside for a concrete example, a count or dimension that anchors the prose, or a brief tangent, never for required information
- The convention is Markdown-only, because parenthetical italics are forbidden inside a docstring or a `#` comment per `code-comments.md`

---

## Quoted Phrases

Italicize quoted phrases in Markdown prose as `*"phrase"*`, the quote marks inside the italic span, for a literal quotation of the class guidance or the stakeholder's brief, a named concept in quotes, and a paraphrased catchphrase.

- An inline code span (*`"8418150"` inside a Python string literal*) is not a quotation and stays in backticks
- A mono token inside an italicized quoted span is bolded instead, since `*"read by **earthaccess**"*` parses where nested italics do not

---

## No Hardcoded Counts

| **Stale** | **Stays** |
|---|---|
| A count of a project-internal thing (*"the five subpackages", "the **three** tasks under `.mise/tasks/py/`", "the **seven** docs files under `.claude/docs/`"*) | A standards version (*Python 3.14, PEP 723*) |
| | The mission's own figures (*a 21-day repeat orbit, a 120 km swath*) |
| | The network's size as the stakeholder states it (*about twenty gauges*) |
| | The class's own figures (*50 words, 75 max*) |

An internal count goes stale every time the project adds, removes, or reorganizes the thing being counted, so structure speaks for itself.

---

## No Process Dates

A sentence states what holds now, so it never pins itself to the day a choice was made, a pick settled, or a figure was measured (*"settled by the user on `<date>`", "measured on `<date>`", "the entry saved on `<date>`"*), since such a date turns a reference into a changelog and goes stale the moment the choice is revisited. A date stays where it belongs to the domain's own history, such as the day NOAA removed a station, the date of a satellite pass, or a study's year, and where a test fixture needs a literal timestamp.

---

## What the Code Does

A docstring, a comment, and a site page describe the machinery the package runs, meaning what the code does and why it does it that way, and leave out what it does not do, an option no step takes, a case no input reaches, and what a later change would need, since each such sentence spends a reader's attention on nothing they can run. An exclusion the code itself makes stays, because stating it describes the code (*`series` leaving out `station`, which the series takes from the station catalog*).

---

## The Process Stays Out

Text that reaches GitHub, meaning an issue, a pull request's title and body, a comment, a review, a release's notes, and a milestone's description, describes the change and never the process that produced it. No sentence credits a choice to a build, its log, a review round, a reviewer, or an agent, so each choice reads as the change's own (*"Under `/build --no-user` the build kept the hand-written reader" becomes "The reader stays hand-written, since the parser adds a dependency"*). An issue or a pull request whose subject is that tooling still names it, since the tooling is then the change itself.

---

## Backtick Punctuation Tokens

When prose names a punctuation token as a thing-the-code-uses rather than a thing-the-sentence-uses, render it in backticks so the mono face signals the syntactic role, so *"Align `:`, `=`, and `as` vertically across grouped items"* rather than the bare marks. The same applies to operator tokens (*`` `:=` ``, `` `->` ``*) and to short syntactic phrases referenced as code shapes (*`` `from … import …` ``*).

---

## Bold

- A specific number on first usage (*the **88-character** line limit*)
- A concept label on first introduction of a term the reader will encounter again
- The title of a page on the site or of one of its sections, written as a link to its address per Site References below
- Never emphasis in flowing prose, because italics handle that and even italics stay rare

---

## Inline Code

Backticks wrap file paths, module and package names, function and method names, type names, variable and identifier names, commands and CLI invocations, and configuration keys, and they are never a substitute for italics or bold.

In text that reaches GitHub, meaning an issue, a pull request, a commit message, and a release's notes, a library or a command-line tool is named by the name it installs or runs under, in backticks (*`zstd`, `pydantic`, `polars`, `pandera`, `stylelint`, `mise`, `uv`*), never written out (*Zstandard, Pydantic, Polars*). A framework named as the product a reader knows keeps its written name (*VitePress, Tailwind, Hamilton*), as do a language, a service, a file format, and a standard (*Python, GitHub, Parquet, RFC 5681*).

### Name Styling

| **Thing** | **Form** | **Example** |
|---|---|---|
| The project in body prose | Italic and capitalized, bold as well on its first mention in a README or a site page | *Tidemark*, `***Tidemark***` |
| The package, the command, the repository | Code | `tidemark`, `tidemark --version`, `nucapstone/tidemark` |
| A task or a config key | Code | `mise verify`, `[tool.prose]`, `[project].version` |
| The class | Unspaced and capitalized, never with a space | DS5500 |
| An HTML attribute naming the project | Lowercase | `alt="tidemark"` |
| The formatter as a tool | Italic | *Prose* |
| The formatter's commands and package | Code | `prose format`, `prose check`, `prose-formatter` |
| A library or a command-line tool, in text that reaches GitHub | Code, under the name it installs or runs under | `zstd`, `pydantic`, `stylelint`, `uv` |
| A framework named as its product | Its written name | VitePress, Tailwind, Hamilton |
| The mission and the organizations | As the bodies write them, the mission's full name spelled out once per page on first mention | Surface Water and Ocean Topography (SWOT), NASA, GMRI, NERACOOS, NOAA CO-OPS |

---

## Math Notation

A genuinely mathematical expression renders as inline math (*`$...$`*) rather than inline code, covering equations, dimension products, and intervals, with display math (*`$$` on lines of its own*) reserved for an equation a section is actually about. GitHub sets both with its own math support, and the site sets them with KaTeX, as `docs-site.md` → Marking a Page's Own Words describes. A dollar amount writes its sign as `\$` (*`\$75,000`*), so neither reads it as the start of a formula. A code-shaped token such as `radius_m=500` stays in backticks even when it carries a number. A length a sentence names on its own, such as the water's height *h*, is an italic letter (*`*h*`*), which GitHub shows plainly and the site sets as `docs-site.md` → Marking a Page's Own Words describes.

---

## Headings

- The title is `#`, used once per document, then `##`, `###`, and `####` in order
- Every heading uses title case, capitalizing each significant word, the first and last word, and every word of four or more letters whatever its part of speech (*With, From, Past, Into, Over, After, Between*), and lowercasing only the articles (*a, an, the*), the coordinating conjunctions (*and, but, or, nor*), and prepositions of three letters or fewer (*of, to, in, on, by, for, per*)
- An inline code identifier keeps its source casing
- Two or three clear words in the common case and never more than five, since a longer heading is a sign the framing belongs in the opening paragraph
- A heading names its subject rather than asking about it, so none opens on *Why*, *Where*, *What*, *Which*, *How*, *When*, or *Whether*, and a question the section answers belongs in its opening sentence (*"Where the Data Comes From" becomes "Inside the Station Catalog"*)
- No trailing punctuation, where a mid-heading colon for a numbered step (*`## Step 1: Read Context`*) stays acceptable
- A README section opens on a project mark (*🌊, 🗺️, 🔭, ⚓, 🪢*) or a domain emoji, whereas a page under the repository's `docs/`, a file under `.claude/docs/`, and a skill or agent file all take plain headings, because the deployed site relies on its prose rather than on a glyph to make a section legible

---

## Lists

- A numbered list carries sequential steps, and a bullet list carries an unordered collection
- Each bullet starts with a capital letter, takes no trailing period when it holds a fragment or a label, takes one when it holds a complete sentence, and stays parallel with its siblings
- A single line of reasoning reads more cleanly as prose than as fragmentary bullets, so bullets carry genuine enumerations of three or more independent items
- A nested list is encouraged wherever the structure is genuinely nested, so a numbered requirement enumerating the paths it branches into carries them as bullets beneath its lead-in rather than as prose
- The lead-in ends in `:`, with a blank line between it and the first child
- Each child sits at a **three-space** indent under the parent's text, with no blank line between siblings

---

## Tables

- A table carries genuinely tabular content, meaning two or more columns of related attributes per row, since one-column data is a list
- Align the columns in the source when feasible so the raw Markdown reads in a plain editor, and fall back to compact pipes when one cell is dramatically wider than its siblings
- Every column header is bolded and in title case, so the header row reads apart from the rows beneath it wherever the table renders
- Where two or more columns carry long prose, set one of them off differently, usually the descriptive column in italics beside the identifying column left plain, so a reader's eye separates the two without counting pipes, unless every prose column already carries an aside or a quoted phrase, since italics do not nest
- A two-row pairing reads as two bullets rather than as a table, the identifying phrase bolded and the descriptive half italicized, since a header row earns its place only once three or more rows read as a lookup
- A table on a page under the repository's `docs/` spans the column it sits in, per `docs-site.md` → The Rules a Page Keeps, so no column is sized to its own content and two tables on one page line up with each other

---

## Line Wrapping

No hard line wraps in Markdown prose, because hard-wrapped Markdown produces awkward diffs and renders inconsistently across viewers. The line-length budget applies to Python code only.

---

## Choppy Sentences and Verbed Enumerations

| **Shape to Avoid** | **Replacement** |
|---|---|
| A run of clipped sentences carrying one line of reasoning (*"The network has twenty gauges. They report every six minutes. The readings are in meters."*) | *"The network's twenty gauges report every six minutes, with each reading a water level in meters above the sensor's own datum."* |
| Verbless noun phrases hung off a framing clause (*"We work the matchup in two steps, first one pass over Portland, then the gauge interpolation"*) | Each action with its own verb (*"We start by reading one pass over Portland, then interpolate the gauge to the pass instant"*) |
| A stacked premodifier pile (*"a 500-meter radius pixel subset"*) | A plain of-phrase (*"the pixels within 500 meters of the gauge"*) |

A short sentence for emphasis is fine, and the point is to avoid choppy runs when the content carries a single line of reasoning.

---

## Show, Don't Tell

| **Avoid** | **Prefer** |
|---|---|
| *"honest", "importantly", "critically", "key", "essential"* as adjectives | The concrete content that makes the point |
| *"interestingly", "notably", "obviously"* as sentence openers | The finding stated directly |
| *"this is significant because..."* framing | The significance itself |
| *"fascinatingly", "remarkably", "strikingly"* and *"made me wonder", "I was surprised by"* | *noticed, expected, checked, suspected, looked for, found, plan to* |

The register carries sufficient curiosity and is never obsequious.

---

## Structure

The local documentation (*`CLAUDE.md`, every file under `.claude/docs/` and `.claude/rules/`, every skill and agent definition*) exists to facilitate agent work, whereas a teammate opening one of these files needs the idea without reading a treatise, so structure carries the idea and prose carries the rule.

- A file opens with two or three sentences on what it holds and who reads it
- A lookup is a table, with one row per thing and one column per attribute a reader compares
- A procedure is a numbered list, one step per line, with the command inside the step where one exists
- A rule is a short bullet under a heading that names the rule, so a reader scanning headings finds it
- A checklist is a task list a reader can tick
- A paragraph carries a single line of reasoning that a table or a list would break, and nothing else
- Every rule, example, and exception survives a restructuring, since the structure replaces the paragraph rather than the content

---

## Results Prose

A findings page under the repository's `docs/` presents what the data show, with the README linking to it, and the stakeholder, the instructor, and a peer read it as the deliverable.

| **Shape** | **Rule** | **Example** |
|---|---|---|
| An instruction | Imperative and reproducible, naming the task or command a reader pastes | *"Rebuild the schedule with `mise run data:fetch:swot` followed by `mise run data:schedule`"* |
| A result or interpretation | First person plural, since the team signs the work together, within what the data and the figure show, naming the limitation worth flagging | *"We noticed the residual at Bar Harbor grows with the tidal range and checked the interpolation window before reading it as a datum error"* |
| Length | Three to four sentences per figure is the cap rather than the aim | |
| Vocabulary | The mission documentation's and the stakeholder's terms (*water surface elevation, water surface height, vertical datum, sensor elevation*), introduced once in plain words on a general-audience page and then used | |

A trap sits on each side of the vocabulary, in that straying outward reaches for denser synonyms that add friction, whereas simplifying back to lay terms loses precision.

---

## Talking to the User

A message to the user answers them rather than demonstrating thoroughness, so it runs shorter and plainer than anything that ships.

- Lead with the answer, meaning what is broken, what is fixed, what the number is, with supporting detail after it or left out
- Cut the compressed noun phrase that needs unpacking before a reader can act on it (*"the pre-interpolation pass-window residual"*)
- Keep every real name, since a station id, a file path, a function name, a task name, a figure, and a measured number are precision rather than length
- Report the finding rather than the route that reached it, leaving the search narration out
- Never anthropomorphize, exactly as in published prose
- No decision-deferral framing (*"take your time", "no rush", "whenever you're ready"*), because the user sets their own pace
- No opener validating what the user just said (*"Great catch", "You're right"*), keeping only a confirmation that carries content of its own
- State a local path and what sits there, with no instruction on how to open or navigate it
- A modal opens alone in the turn after the message it decides on, because a turn raising `AskUserQuestion` drops its text
- A claim carrying a number carries the scope it was measured at, because a figure without its scope turns a partial check into a false all-clear
- A pull request or issue the message names carries its link, per Linking Pull Requests and Issues below

---

## Linking Pull Requests and Issues

GitHub turns a bare `#N` into a link only in the prose it renders, so text read anywhere else carries the full link beside each pull request or issue it names, since a reader there cannot open a bare number.

| **Where the Text Sits** | **How the Number Reads** |
|---|---|
| A message to the user or to another session, the decisions queue, `merge-order.md`, a handoff file, and a report a skill writes outside GitHub | *`#360` beside `https://github.com/nucapstone/tidemark/issues/360`, or beside the `/pull/N` address for a pull request* |
| A PR or issue body, a comment, a commit message, and a release note | *A bare `#N`, which GitHub links on its own* |
| A pull request or issue in another repository, wherever the text sits | *`owner/repo#N`, beside its link where the text sits outside GitHub* |

The `files` and `bash` hooks add the `links` advisory when a write to a Markdown file in the workspace's `.cache/decisions/` or in the handoff folder carries a `#N` with no `/pull/N` or `/issues/N` address on its line, naming each such number.

---

## Site References

Prose that reaches GitHub from outside the site's own pages links the site wherever it names one of those pages or sections, so a reader reaches the documentation from wherever the project mentions it. That covers the README, `CONTRIBUTING.md`, a PR body, an issue spec, a milestone's tidings, and the instruction files.

- A page's title or a section's heading is written as a bold link to its address on `tidemark.fyi` (*`**[The Gauge Series](https://tidemark.fyi/data/series)**`, `**[On Windows](https://tidemark.fyi/reproduce/clone#on-windows)**`*), and a section of the site links its folder (*`**[Methods](https://tidemark.fyi/methods/)**`*)
- A PR body or an issue describing a change to a page or a section names it this way rather than through its file path alone, and a page the change adds is linked at the address it takes once the change merges
- A file path stays in backticks beside the link rather than inside it
- A page on the site links another page with a plain relative link, since the site's own pages are the documentation

---

## Citing a Study

Every claim resting on published research cites the study with a footnote named for its key in `src/tidemark/site/citations/tables/references.bib`, the definition rendering the full citation and its DOI, whether the claim sits on a page under the repository's `docs/`, in the README, in an issue spec, in a PR body, or in a comment. A study enters that file only once someone on the team has read it in full and found that it can guide the method, and a table, a drawing, or a chart showing a data product's numbers cites that product's `@dataset` entry the same way. `.github/CONTRIBUTING.md` → Citing a Study sets out each citation's form and the fields each kind of entry carries, whereas `docs-site.md` → Citing a Study holds the rules an agent adds.

---

## Cross-References and Repetition

A reference to another file takes a Markdown link with the relative path, or an inline backticked path when the mention is in passing, and each concept appears once in the documentation, the other files linking to its owner. A bare name in the table sits under `.claude/docs/`.

| **Concern** | **Owner** |
|---|---|
| Markdown prose conventions | `.claude/rules/writing-style.md`, this file |
| In-code `#` and docstring rules | `.claude/rules/code-comments.md` |
| Python conventions beyond what the formatter settles | `python-style.md` |
| TypeScript conventions for the site under `docs/` | `typescript-style.md` |
| The test suite's kinds, layout, and tooling | `testing.md` |
| What the repository carries, data access, caches, and the six-month rule | `reproducibility.md` |
| The SWOT variables, corrections, and quality flags, drawn from the DUACS Level 3 handbook | `swot-data.md` |
| The bare clone, worktrees, branching, pushing, and cleaning up | `git-workflow.md` |
| Reading a filed issue, a PR, a release, or a milestone back | `gh-retrieval.md` |
| The structure of a PR body | `pr-template.md` |
| What an unfiled spec carries and how it reads | `spec-writing.md` |
| Wiring a spec's `depends` frontmatter into GitHub | `issue-deps.md` |
| The release from version bump to published tag | `release.md` |
| The workflows, the rows, the gate, and the decisions behind them | `ci.md` |
| The shape of a file under `.mise/tasks/` | `bash-style.md` |
| Labels, module names, config keys, and CLI subcommands | `taxonomy.md` |
| The palette, the typography, the project marks, and the tagline | `visual-identity.md` |
| What the repository's `docs/` carries and how a page reads | `docs-site.md` |
| The shapes a review round reports that are not defects | `false-positives.md` |
| Standing `.claude/` up in another project | `adopting.md` |
| The paths Claude Code reads under `.claude/` and the pieces of the hooks package | `.claude/rules/claude-code.md` |
| Reusing the design kit's pieces in a widget | `.claude/rules/kit.md` |

---

## Quick-Reference Checklist

Before publishing any Markdown file at the parent level or in the repository, scan for:

- [ ] No em-dashes anywhere
- [ ] No semicolons or colons used as clause connectives (*lists, labels, and headers are still fine*)
- [ ] No pseudo-headers (*`**Why:**`, `**Result:**`, `**Note:**`*)
- [ ] No *"footgun"*, no *"namely"* as a connective
- [ ] American spellings throughout, with a proper noun keeping its owner's
- [ ] No anthropomorphized code, tool, or finding, and no made-up verb an engineer would not say aloud
- [ ] No decision-deferral framing in messages to the user
- [ ] Parenthetical asides use `(*italic*)` form and quoted phrases use `*"italic"*` form in Markdown prose
- [ ] Bold reserved for specific numbers and concept labels on first usage
- [ ] Backticks used for code-shaped tokens and punctuation tokens referenced as syntactic elements
- [ ] No hardcoded counts of project-internal cardinalities
- [ ] No date on when a choice was made or a figure measured, only dates in the domain's own history
- [ ] No sentence on what the code does not do, an option it never takes, or a case no input reaches
- [ ] No sentence in text that reaches GitHub crediting a choice to a build, its log, a review round, a reviewer, or an agent
- [ ] Revisions of earlier work read as refine, expand, or set aside rather than fix or correct
- [ ] Headings in title case, two to five words, no trailing punctuation
- [ ] Bullets parallel in shape, no hard line wraps in prose
- [ ] Connective vocabulary varies across paragraphs
- [ ] Show-don't-tell discipline, no shortcut verbs, no coined codenames or table-geometry shorthand
- [ ] A lookup is a table, a procedure is a numbered list, a rule is a bullet under a heading
- [ ] Cross-references via links rather than restated content
- [ ] A site page or section named outside the site is a bold link to its address on `tidemark.fyi`

The grep recipes that catch the mechanical violations, run from inside a worktree so one sweep reaches the instruction files and the pages that ship beside them:

```bash
grep -rn --exclude-dir=.cache '—' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rnE --exclude-dir=.cache '[a-z]; [a-z]' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rnE --exclude-dir=.cache '\*\*[A-Z][a-zA-Z ]+:\*\*[[:space:]]' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rniE --exclude-dir=.cache 'footgun|\bnamely\b' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rniE --exclude-dir=.cache '\b(colour|behaviour|centre|metre|organise|analyse|modelling|labelled|defence|licence|grey|catalogue|programme|whilst|amongst|artefact|judgement)\b' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rniE --exclude-dir=.cache '(take your time|no rush|whenever you|when you are ready)' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rnE --exclude-dir=.cache '\b(wants|asks for|cares about|knows about|rides|riding|paints from|open-coded|works in|knob)\b' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rnE --exclude-dir=.cache '[a-z,] \([a-z]' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
grep -rniE --exclude-dir=.cache '^#+ (why|where|what|which|how|when|whether)\b' .claude/ .github/README.md .github/CONTRIBUTING.md docs/
```

Every recipe flags candidates rather than violations, so read each hit in context, since the allowed location idioms and the noun senses of some stems share the same surface shape. The untracked material at the parent level takes the same sweep with `../../docs` as the one path, covering the unfiled specs and the class files, which never reach a pull request and still read as published prose.

---

## Auditing the Instruction Files

The instruction files are the one place these rules cannot lapse, because a document that states a rule and then breaks it teaches that the rule is optional. Audit `CLAUDE.md`, every file under `.claude/docs/`, every rules file under `.claude/rules/`, every `SKILL.md`, every agent definition under `.claude/agents/`, and the hook advisories in `.claude/hooks/advice.toml` whenever they change, and periodically regardless.

1. Run the grep recipes above, which catch only what a regex can match
2. Dispatch one agent to read the instruction files in full against these rules and return a `file:line`, rule, and fix list, naming the sanctioned formats below in its brief so it does not report them, since an author goes blind to their own tics and a stem such as *"ride"* slips past a literal *"rides"* grep every time
3. When a hook changed, run `mise test`, which runs the cases pinning each hook's verdict and fails on any advisory carrying an em-dash, a semicolon, or a path or flag outside backticks, and `mise lint`, which lints the package against the house style

The sanctioned formats are the ` — ` separating a title from its hook in a `MEMORY.md` index, the semicolon joining clauses inside a `MEMORY.md` hook line, an em-dash separating cells in a Markdown table, and an em-dash named as the literal character a rule discusses.
