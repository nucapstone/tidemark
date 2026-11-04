---
paths:
  - "**/*.py"
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.vue"
  - "**/.github/**/*.yaml"
  - "**/.github/**/*.yml"
  - "**/.gitignore"
  - "**/.mise/**"
  - "**/pyproject.toml"
---

# Code Comments and Docstrings

Claude Code loads this file into a session once it reads, writes, or edits a source file, a task, a workflow, or a config file whose comments it budgets, and `.claude/CLAUDE.md` → Writing and Comments keeps each prohibition and duty here loaded in every session as one line, so this file holds their examples, tables, and reasons. The rules below apply to comments inside Python source (*`#` and `"""..."""`*) and differ from the Markdown rules at `writing-style.md`. A comment is published prose whatever the register of the conversation that produced it, so the shorter set at `writing-style.md` → Talking to the User never reaches a docstring. A findings list proposing a comment is a message, whereas the comment it proposes is an artifact.

## The Bar for a Reader

The repository is graded on whether a peer can reproduce its results six months from now and read the code that produced them, so the bar is:

- A docstring on every module, function, and class
- A `#` comment only where the logic is genuinely obscure and the code cannot close the gap on its own, meaning a magic number's unit, a library's undocumented behavior, or a workaround for a defect, and never where a well-named binding or a docstring already says it
- Comments that describe the current state of the code, meaning what a function does and what a line decides, with the reason a design was chosen left to the PR body or the site's methods page

## Formatting in Comments

| **Rule** | **Detail** |
|---|---|
| Backticks are the only rich formatting | No italics, no bold, and no Markdown emphasis of any kind, with backticks reserved for identifiers, type names, and file paths |
| The project and the formatter are plain names | Tidemark and Prose capitalized and unitalicized in a comment's own sentences, and `tidemark` or `prose` in backticks only as the literal command |
| No parenthetical italics | A parenthetical aside worth keeping is written plain in parens, and one not worth keeping is dropped |
| A comment reads as a sentence | It opens with a capital letter unless its first token is a backticked identifier whose casing is fixed (*`# radius_m=500 keeps the subset inside the estuary mouth.`*) |

## Docstrings

Every module, function, and class gets a multi-line docstring, even a trivial helper. The frame (*the quote placement, the wrapping, the alignment inside `Args`*) comes out of `mise format`, so the substance is what is written carefully.

1. A one-sentence summary opening on the verb of the operation in the third person (*"Interpolates the gauge `readings` to the pass `instant`"*) rather than on a noun phrase, and never on *"Returns"*, since the value a function returns belongs in the `Returns` section where a reader looks for it
2. A blank line, then any extended description
3. Google-style sections (*`Args`, `Returns`, `Raises`*) when the parameters or the value are worth naming, skipped when the function takes none, when the type hints carry the whole story, or when the section on a one-line helper would only say the summary again, and never restating a type the signature already has
4. For a module, a statement of what it produces and, where a task or a `tidemark` subcommand runs it, which one, in one to four sentences, because a reader opens the module before the site's methods page. The statement names the records the module holds rather than restating what each record's own docstring says, and it never lists the subcommands a cyclopts `App` registers, since such a list drifts with every addition
5. For a function registered through `app.command`, a summary and the help for each parameter, since cyclopts reads the docstring as the help text. A command taking one parameter describes it in an `Args` block, whereas a command taking two or more writes each description inline as `Annotated[..., Parameter(help=...)]`, as `tidemark run` and `tidemark fetch gauges` do, because `mise format` pads the names in an `Args` block to align their colons and docstring_parser keeps that padding in each name, so cyclopts matches no parameter to its entry and renders no help for any of them. Everything a reader of `--help` needs stays in the summary and the extended description, covering each condition that exits 1 and what the command prints, because cyclopts renders no `Returns` section at all and the pages under `docs/` carry what it renders. That section then holds only what a caller reading the function in Python takes from it. The docstring closes on an `Examples` section, which cyclopts leaves out of the help and the command page sets beneath the subcommand's options, each example a sentence ending on a colon above a fenced `bash` block

```python
def interpolate_at(readings: pl.DataFrame, instant: datetime, window: timedelta) -> float | None:
    """
    Interpolates the gauge `readings` to `instant` from the rows inside
    `window` on either side of it.

    Args:
        readings : Water levels beside the UTC instant each was taken at.
        instant  : The time of the satellite pass.
        window   : Half-width of the span the interpolation reads from.

    Returns:
        The interpolated water level in meters, or `None` where fewer than
        two readings fall inside the window.
    """
```

### Naming What Comes Back

A docstring names the value once, in its `Returns` section, and the three faults below each name it twice or lose it entirely. All three come from splitting a summary that used to open on *"Returns the ..."* into a summary and a section without rereading the original sentence beside the pair that replaced it.

| **Fault** | **Shape** | **Fix** |
|---|---|---|
| Naming it twice | A summary reading *"Returns the console the app writes errors through"* above a `Returns` section naming that same console | *Open on the operation and leave the value to the section* |
| One fact in both places | A summary naming the subset a property narrows to, and a section naming the same subset in other words | *The summary carries the operation, the section carries the value, and neither says the other* |
| A fact lost in the split | A clause the single sentence carried that neither the new summary nor the new section picked up | *Read the sentence being replaced beside both halves before moving on* |

The first has a grep, which reaches zero when a sweep is finished:

```bash
grep -rn -A1 --include='*.py' '"""$' .claude src tests .mise/tasks | grep -E '^\S+[-:][0-9]+[-:]\s+Returns '
```

A docstring states logic rather than motivation, and the cues that motivation is creeping in are:

| **Cue** | **Example** |
|---|---|
| A *"so X"* or *"since Y"* clause explaining a tradeoff | *"cached so the rerun is fast"* |
| A *"rather than"* comparison against the alternative | *"reads the flag rather than the mask"* |
| A *"for parity with"* cross-reference | *"for parity with the gauge loader"* |
| A parenthetical giving the reason for a decision | *"(the estuary needs it)"* |

A workaround for a library or data-product defect earns a comment naming the defect and what the code does about it, and a quality flag a product documents earns a comment naming the flag and the reading the code takes of it, both being statements of logic.

## Inline Comments

| **A `#` Comment Lands On** | **Example** |
|---|---|
| A non-obvious line | A regex, a comprehension that filters and transforms at once, a reshape whose result shape is not evident |
| A non-default parameter | `window=timedelta(minutes=30)` because the gauge reports every six minutes |
| The shape of a non-trivial array | `# (n_pixels, n_passes)` |
| A physical constant or a reference surface named inline | An EPSG code, a geoid model, a tolerance in meters, because the number alone says nothing to a reader six months on |

An inline comment caps at one line, with anything longer moving into the docstring above it. The test to apply before writing one is whether a reader who understands Python would stop at that line, since a comment restating what the code already shows is the most common thing to cut in review.

## Comment Anti-Patterns

| **Anti-Pattern** | **Example** | **Why It Goes** |
|---|---|---|
| Restating the code | `# loop through each station` above `for station in catalog:` | *Noise* |
| Narrating the steps | `# Step 1: Load the data` | *Belongs on the site's methods page, and the formatter's `step-narration` rule reports it* |
| Describing history | *"was using scipy but switched to numpy"*, *"added for X"*, *"replaces Y"*, *"previously named Z"* | *The current state is what matters, and history lives in the commit log* |
| Citing a ticket | A GitHub issue or PR number | *The machinery is named functionally rather than by the ticket that introduced it* |
| Repeating the docstring | A body comment restating the function's purpose | *The docstring already names it* |
| Complimenting the code | `# Clever trick:` | *Framing rather than logic* |

## Connective and Register Rules Apply

- No em-dash, semicolon, or clause-joining colon between two clauses, with the colon reserved for a list, label, or header
- No anthropomorphism, so code described in a comment does not *"want"* or *"care about"* anything
- No made-up verb, so a comment says what the code does the way an engineer would say it out loud, with the real technical terms and symbol names kept
- The vocabulary stays close to what the mission documentation and the stakeholder already use

## Config Files Carry Zero Comments

| **File** | **Comment Budget** |
|---|---|
| `pyproject.toml`, `.mise/config.toml`, `.gitignore` | *None, except the reason beside each advisory ID `[tool.uv.audit]` ignores in `pyproject.toml`, per `ci.md`* |
| A bash task under `.mise/tasks/` | *None beyond its `#MISE` frontmatter, except the reason beside each advisory ID an `--ignore` names in `lock:check`, per `ci.md`* |
| `.github/**`, covering the workflows, the action manifest, the rulesets, the label registry, and the release-notes categories | *None, except the reason beside each finding `.github/zizmor.yml` ignores, per `ci.md`* |
| A Python task script under `.mise/tasks/`, carrying a `.py` suffix that mise strips from the task name | *Source rather than config, so beneath its shebang and `# MISE` frontmatter it opens on a module docstring and takes the docstring rules above* |

**[The Tasks](https://tidemark.fyi/reproduce/tasks)** documents what each task does, so the task file itself stays bare, and the reason a design was chosen goes in the PR body.
