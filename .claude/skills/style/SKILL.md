---
name: style
description: Style round on Python source in a tidemark worktree, running the formatter for mechanical form, resolving every finding it reports, and reviewing only what the formatter cannot decide, applying fixes as it reads
argument-hint: <scope, e.g. "src/tidemark/sources/gauges/" or "everything uncommitted on 12/gauge-catalog">
---

You are performing a style round on `tidemark` Python source. The scope is: **$ARGUMENTS**

`mise format` owns mechanical form, so this round never hand-checks alignment, blank lines, import grouping, call or signature layout, collection shape, docstring framing, line length, or alphabetization. It runs the formatter, resolves each finding `mise lint` reports, and then reads for the short list of things the tool cannot decide. Any prose this skill produces follows `.claude/rules/writing-style.md` → Talking to the User.

Run every step in sequence, exactly as written.

## Step 1: Identify Files

Interpret the scope as the `.py` files it names: `git diff --name-only main` plus `git diff --name-only` and `git diff --cached --name-only` inside the worktree for *"everything uncommitted on <branch>"*, every `.py` under a named directory, or the single file named. A `.md` file in scope belongs to `/build` → Writing-Style Cross-Check rather than here, and a `.ipynb` in scope is a finding in itself, since no notebook enters the repository.

## Step 2: Run the Formatter

```bash
mise format -- --diff
mise format
```

Show the user the raw output and the exact command that produced it, capturing the real exit code without a pipe in front of it. Build to the formatter's defaults, and set any key the [configuration reference](https://prose.fyi/reference/configuration) documents with its reason beside its row in `.claude/docs/python-style.md` → Configured Divergences.

## Step 3: Resolve the Findings

```bash
mise lint
```

What remains after formatting is a lint finding, since a lint rule never rewrites a line, and the `🪻 Prose` row of `🌊 CI` fails the pull request on any of them. Each one is cleared by giving the source a shape that needs no `# prose:` directive, and where no shape clears it, a spec filed on `prose` covers the case while the narrowest directive stands with that issue's URL beside it until the fix ships. A positional-only `/`, a rule facet, and a `[[tool.prose.overrides]]` entry are no suppression, whereas a change of syntax made only to get past the rule is one, per `.claude/docs/python-style.md` → Clearing a Finding:

- `inlinable-bindings` is taken when the binding is scratch, whereas a binding naming the quantity a reader maps back to the method (*the `residual` before the threshold*) stays, since a single-use binding is no defect, and a stand-in bound only to read what it recorded gives way to the record its fixture registered
- `signature-annotations` is taken on every function, because a shared module carries type hints on its signature per `.claude/docs/python-style.md` and every function under `src/tidemark/` is a shared module
- `unsorted-positionals` reports a positional run out of alphabetical order and leaves the sort to the author, since sorting rebinds every positional call site, so the sort is applied where every caller binds by keyword, whereas a callback an outside API calls folds the parameters its body never reads into `*_`, ends its run with a positional-only `/`, or reads a value from the object that carries it
- `step-narration` and `restated-types` are taken, since `.claude/rules/code-comments.md` already forbids both shapes
- `miscased-constants` and `reassigned-constants` are questions about whether the binding should exist, so the constant is removed or folded into a field of `PipelineConfig` rather than renamed
- `bare-imports` is taken by naming the symbols the module uses in a `from` import
- `line-overflow` on a line no reshape brings within budget is fixed in the line's content, usually a string or a URL moved to a variable

## Step 4: Review the Judgment Calls

Read each file in full once and fix, as you read, the things `.claude/docs/python-style.md` and `.claude/rules/code-comments.md` leave to judgment:

- A module docstring naming what the module provides and the task or subcommand that runs it, a docstring on every function opening on the verb of the operation, and a `#` comment only where a line makes a non-default choice
- Names that say what they hold, `df` alone when one frame is in scope, a noun such as `swath` for an `xarray.Dataset` rather than `ds`, and no `SCREAMING_CASE` instance
- Polars expressions and vectorized numpy and xarray operations over row iteration, `default_rng` over global seeding, and a seed passed explicitly
- Nothing read that a fetch task or the pipeline did not produce and nothing written outside `data/`, `docs/pages/figures/`, and the paths **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** names

## Step 5: Summary

List what the formatter rewrote and what you changed by judgment, per file, naming the shape each lint finding was restructured into. A clean file is reported in one line. This skill applies its fixes as it reads, so it holds no approval gate, and when `/build` invoked it the build continues into its next round in the same turn.
