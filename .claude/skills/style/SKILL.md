---
name: style
description: Style pass on Python source in a tidemark worktree, running the formatter for mechanical form, resolving every finding it reports, and reviewing only what the formatter cannot decide, applying fixes as it reads
argument-hint: <scope, e.g. "src/tidemark/gauges/" or "everything uncommitted on 12/gauge-catalog">
---

You are performing a style pass on `tidemark` Python source. The scope is: **$ARGUMENTS**

`mise format` owns mechanical form, so this pass never hand-checks alignment, blank lines, import grouping, call or signature layout, collection shape, docstring framing, line length, or alphabetization. It runs the formatter, resolves each finding `mise check` reports, and then reads for the short list of things the tool cannot decide. Any prose this skill produces follows `.claude/docs/writing-style.md` → Talking to the User.

Run every step in sequence, exactly as written.

## Step 1: Identify Files

Interpret the scope as the `.py` files it names: `git diff --name-only main` plus `git diff --name-only` and `git diff --cached --name-only` inside the worktree for *"everything uncommitted on <branch>"*, every `.py` under a named directory, or the single file named. A `.md` file in scope belongs to `/build` → Writing-Style Cross-Check rather than here, and a `.ipynb` in scope is a finding in itself, since no notebook enters the repository.

## Step 2: Run the Formatter

```bash
mise format -- --diff
mise format
```

Show the user the raw output and the exact command that produced it, capturing the real exit code without a pipe in front of it. Build to the formatter's defaults, and propose a `[tool.prose]` override in `pyproject.toml` only with a diff proving the default is measurably worse on this repository's own files.

## Step 3: Resolve the Findings

```bash
mise check
```

What remains after formatting is a lint finding, since a lint rule never rewrites a line, and the `🪻 Prose` row of `🌊 CI` fails the pull request on any of them, so each one is resolved in the source or held out with a scoped directive rather than left standing:

- **`inlinable-bindings`** is taken when the binding is scratch, and no marker reaches it, so a binding naming the quantity a reader maps back to the method (*the `residual` before the threshold*) is kept by restructuring until nothing reads a value exactly once
- **`signature-annotations`** is taken on every function, because a shared module carries type hints on its signature per `.claude/docs/python-style.md` and every function under `src/tidemark/` is a shared module
- **`unsorted-positionals`** reorders positional call sites, so it is applied only where every caller binds by keyword, and held out otherwise
- **`step-narration`** and **`restated-types`** are taken, since `.claude/docs/code-comments.md` already forbids both shapes
- **`miscased-constants`** and **`reassigned-constants`** are questions about whether the binding should exist, so the constant is removed or folded into a `Config` dataclass rather than renamed
- **`bare-imports`** is taken by naming the symbols the module uses in a `from` import
- **`line-overflow`** on a line no reshape brings within budget is fixed in the line's content, usually a string or a URL moved to a variable

When ordering carries meaning the tool cannot see, mark the construct with a `# prose: skip` trailing its opening line rather than loosening the rule globally.

## Step 4: Review What the Formatter Cannot Decide

Read each file in full once and fix, as you read, the things `.claude/docs/python-style.md`, `.claude/docs/code-comments.md`, and `.claude/docs/plotting.md` leave to judgment:

- A module docstring naming what the module provides and the task or subcommand that runs it, a docstring on every function opening on the verb of the operation, and a `#` comment only where a line makes a non-default choice
- Names that say what they hold, `df` alone when one frame is in scope, a noun such as `swath` for an `xarray.Dataset` rather than `ds`, and no `SCREAMING_CASE` instance
- Vectorized pandas, numpy, and xarray over row iteration, `.loc` for assignment, `default_rng` over global seeding, and a seed passed explicitly
- Nothing read that a fetch task or the pipeline did not produce and nothing written outside `data/`, `docs/figures/`, and the paths the README names
- The chart theme imported from `src/tidemark/figures`, the shared helpers on every figure, and never `sns.set_style` or `sns.set_theme`

## Step 5: Summary

List what the formatter rewrote and what you changed by judgment, per file, and name any finding you held out with a directive and why. A clean file is reported in one line. This skill applies its fixes as it reads, so it holds no approval gate, and when `/build` invoked it the build continues into its next pass in the same turn.
