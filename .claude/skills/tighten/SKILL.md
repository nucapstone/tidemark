---
name: tighten
description: Adversarial, exhaustive compaction review of Python source in a tidemark worktree, existing above all to replace hand-rolled code with the primitive the installed stack already provides, presuming missed compactions until a second clean round proves otherwise.
argument-hint: <scope, e.g. "src/tidemark/matchup/" or "everything uncommitted on 12/gauge-catalog">
---

You are performing an adversarial, exhaustive compaction review on `tidemark` Python source. The scope is the non-flag portion of: **$ARGUMENTS**

Open the review presuming the code in scope was written at speed, so that it hand-rolls something polars, numpy, xarray, earthaccess, or erddapy already provides, misses the tighter idiom, and repeats a shape across modules. That presumption holds regardless of when the code landed, including the lines this same session just wrote, since `/build` invokes this skill against freshly written work. The job is to find the missed primitives and the missed compactions rather than to confirm the code is already tidy, so read every file hunting for the change that should be made rather than scanning for whatever stands out. A sweep that returns zero findings is a claim about the search rather than a fact about the code, so re-run it once with sharper cross-file scrutiny before reporting empty, and treat the scope as converged only when that second scrupulous round also comes back bare. Sharper scrutiny means re-reading every file in full, never lowering Step 3's bar for what counts as a recommendable change.

Above everything else, this review exists to catch reinvention, reading like a graybeard who has seen each of these wheels built many times before. Assume the author wrote their bespoke block unaware that a single idiomatic line collapses it, and unaware that a library already installed in this worktree provides the exact behavior.

Any prose this skill produces (*finding descriptions, category labels, summary count*) follows `.claude/docs/writing-style.md` → Talking to the User.

Run every step this skill names, in sequence, exactly as written. Never abridge, reorder, or improvise on the procedure, and never treat a single broad search as a substitute for the staged rounds.

## Step 1: Identify Files

Interpret the scope to determine which files to review:

- *"everything uncommitted on <branch>"* means `cd` into the worktree and run `git diff --name-only main` plus `git diff --name-only` and `git diff --cached --name-only`, then read each `.py` in full
- *"src/tidemark/<module>/"* means read every `.py` in that directory
- *"last N commits"* means using `git log --name-only -N` to find touched files

For files larger than the Read tool's window, page through with offset and limit rather than truncating analysis.

## Step 2: Read and Analyze

Read every file identified in Step 1, and for each one hunt every compaction opportunity below, presuming several are present and hiding.

### Primary Lens, Installed Primitives

This is the highest-value class of finding and the first thing to look for in every file, meaning hand-rolled logic that polars, numpy, xarray, earthaccess, erddapy, matplotlib, or more-itertools already provides. The course asks for DRY, self-documenting code, and reimplementing what a library already exposes is the most common and most fixable kind of bloat.

The places this hunt most often turns something up:

- Manual `for` loops over DataFrame rows when a polars expression (*`.with_columns`, `.over`, broadcast arithmetic, `.group_by().agg()`, `.pivot`, `.group_by_dynamic`, `.interpolate`*) handles it in one line, and a loop over time steps or pixels when `xarray` selection (*`.sel`, `.interp`, `.where`, `.groupby`*) does the same over a labeled array
- `numpy` arrays manually iterated where vectorized arithmetic, masking, `np.where`, or `np.select` lands the same result
- A hand-rolled nearest-neighbor or radius search when `xarray.Dataset.sel(method="nearest")` carries it
- A hand-rolled datum or coordinate conversion when a `pyproj.Transformer` built from the named CRS pair would do it, geoid grids included, where the finding proposes `pyproj` as a new dependency and names its reason
- A hand-rolled time interpolation of a gauge series onto a pass instant when a polars `join_asof` followed by `interpolate`, or `xarray.interp`, does it
- Custom robust statistics, a hand-built bias or RMSE, or a hand-rolled quantile when polars expressions (*`.quantile`, `.std`, `.rolling_mean`*) and `numpy.percentile` have them
- A hand-rolled granule search, download loop, or credential prompt when `earthaccess.search_data`, `earthaccess.download`, and `earthaccess.login` already do it, and a hand-built ERDDAP URL when `erddapy.ERDDAP` builds it
- A hand-rolled CSV or NetCDF reader, a manual path join, or a hand-parsed argument where `polars`, `xarray`, `pathlib`, and a `cyclopts` command's typed signature already do the job

For each candidate, work the following, in order:

1. Identify the exact library call (*module path, function or method name, signature*)
2. Verify the call exists in the installed environment rather than recalling it, since a plausible-looking API the locked version does not carry is worse than the hand-rolled block it would replace. `mise x -- uv run --locked python -c "import inspect, polars; print(inspect.signature(polars.DataFrame.join_asof))"` prints the real signature in one line and raises `AttributeError` on a name that does not exist, so run it before the finding goes on the list. When the signature alone does not settle the behavior, read the installed source in the directory `mise x -- uv run --locked python -c "import sysconfig; print(sysconfig.get_paths()['purelib'])"` prints
3. Confirm the substitution preserves behavior, and prefer a primitive the module already imports. A finding may propose a maintained package outside the locked stack where its primitive replaces hand-rolled code, naming the package, its version, the signature it verified installed in a scratch environment, and why it beats the hand-rolled block, and it then takes the round's gate, or the build's `decisions` under `--no-user`, per `CLAUDE.md` → Upstream Primitives First

Treat every hand-rolled block as presumptively redundant until the hunt clears it, asking of each one whether someone upstream already built this and whether it is already installed here. The hunt genuinely clears a block when no primitive fits, since bending a function around an almost-right call reads worse than the explicit form. A primitive no tutorial would point a student toward is not an improvement over four readable polars lines that answer the question in its own vocabulary, given that the user has to explain every line to the instructor and the stakeholder.

### Compaction Checklist

Hunt every transform below, presuming several apply:

- **Inline single-use bindings** when a name is referenced exactly once and inlining preserves clarity, leaving a binding whose name is the teaching
- **Walrus operators** to replace assign-then-test patterns where it reduces lines without hurting readability
- **Drop keyword arguments** when positional arguments are self-documenting for well-known APIs (*`df.head(5)` not `df.head(n=5)`*)
- **Collapse multi-line statements** to a single expression when the result is clear and fits within the budget
- **Comprehensions over loops** when a `for` loop builds a list, dict, or set
- **Method chaining** for polars and xarray pipelines when the chain stays readable, broken onto multiple lines with leading dots as it grows
- **Functional patterns** with `map`, `filter`, `itertools`, and `functools` when they read more cleanly than the procedural equivalent
- **Dead or redundant logic** including unreachable branches, unused imports, tautological conditions, no-op assignments, and redundant type conversions, where an import used only in a type annotation is not dead
- **DRY repeated shapes** by extracting into the subpackage whose docstring names the concern when two or more modules carry the same load, transform, or plot scaffold, per `.claude/docs/python-style.md`
- **Efficiency bottlenecks** including quadratic patterns replaceable with sets, dicts, or a polars join, redundant recomputation cacheable with `functools.cache`, unnecessary `.copy()` calls, a NetCDF opened twice where one `xarray.open_dataset` serves both readers, and repeated downloads across modules that one fetch task and one loader would serve

### Cross-Module Compaction

Beyond the per-line transforms, look across the modules in scope:

- **Two modules loading the same product or station** with their own read call collapse to one function in `src/tidemark/swot` or `src/tidemark/gauges`
- **The same figure scaffold in several builders** (*a map with the coastline and the gauge markers, a residual panel with the reference line*) collapses to a helper in `src/tidemark/figures`
- **A value repeated inline across modules** (*a seed, a search radius, a station list, a vertical reference*) moves to one definition, with a field of `PipelineConfig` ahead of a bare constant, per `.claude/docs/python-style.md` → Naming Conventions
- **A task that duplicates another's fetch** collapses to one task both depend on through `depends` in its frontmatter

### Test Coverage

Review the tests under `tests/` presuming gaps hide in the branches the author considered obvious. Propose new cases that cover untested branches without overlapping existing ones, focusing on behavior that would silently produce a wrong figure, a wrong matchup, or a wrong height if broken, and reach for `pytest.mark.parametrize` over a loop inside a test so a failure names the case that broke.

### Style Guide Adherence

Cross-check against `.claude/docs/python-style.md`, presuming at least one of the compaction transforms above introduces a style violation. Doc-comment and docstring rules live at `.claude/docs/code-comments.md`.

## Step 3: Output

Only list suggestions you are actually recommending, meaning anything you evaluated and decided needs no change is omitted entirely. Do not include *"no change recommended"* items, *"flagging for awareness"* items, or *"your call"* items. Every numbered suggestion must be a concrete change you believe should be made.

Present findings as a single numbered list across all files. Each suggestion gets a sequential number so the user can reference them by number. Format each suggestion as:

```
#### N. `path/to/file.py`, Category (line M)

Brief description of the change.

<change block, format depends on change size>
```

### Change Block Format

- **Small line-level changes (≲ 8 changed lines)** use a single fenced ```diff``` block with `+` / `-` markers
- **Large structural rewrites (> ~8 changed lines)** use a native ```python fenced block showing the After state, with a short prose lead naming what was removed or replaced

For new test proposals, the After block alone is sufficient.

### Categories

Category is one of **Installed primitive**, **Inline**, **Walrus**, **Drop keyword**, **Collapse**, **Comprehension**, **Method chain**, **Functional**, **Dead code**, **DRY**, **Efficiency**, **Test coverage**, or **Style**.

Order the findings so that every **Installed primitive** suggestion comes before any other category, regardless of file, because these are the highest-leverage changes and deserve top billing.

End with a summary count of *"N suggestions across M files"*.

## Step 4: Hand Off the List

Rendering the list is not the end of the session, and this skill never applies a finding on its own reasoning, so Step 4 names where the verdict comes from. Which of the two paths below applies depends on who invoked the skill, and the session continues into that path in the same turn rather than stopping at the rendered list.

When another skill invoked this one (*`/build` → Step 8 being the common case*), the findings return to that caller and the caller's gate decides the apply-set. Do not apply anything, do not dispatch a reviewer, and above all do not treat the rendered list as a handoff to the user that ends the turn, because the invoking skill owns the next sub-step and is waiting on the list to run it.

When the user invoked this skill directly, present the list as the turn's final text and raise the approval modal per `/build` → The Approval Modal, leading with **Approve all** and carrying **Apply none**, with a partial selection (*"All but #3"*) arriving through the modal's *"Other"* option, per `/build` → Critical Rule 3 on presenting findings before applying them. A prior approval on an earlier round never carries forward to this one. When the selection returns, apply the selected changes, run `mise format` over the touched files and `mise test`, then offer to run another round if post-change patterns (*newly visible DRY, freshly redundant intermediates*) would surface more findings.
