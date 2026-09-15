# Contributing

***Tidemark*** compares satellite sea level against tide gauge records, and every unit of work on it is an issue, then a branch, then a pull request, then a line in that week's release notes. This page is organized by the workstreams a teammate performs, each with its steps in order and its conventions in a table, whereas `README.md` holds the project's aims and the layout of the tree.

---

## 🌊 How Work Flows

| Stage | Where it lives | What it produces |
|---|---|---|
| Issue | GitHub Issues, labeled, in the one open milestone | The scope, and the labels the release notes sort by |
| Branch | `N/two-or-three-terms`, cut from `main` | The commits |
| Pull request | `[N] Title`, mirroring the issue's labels, assignee, and milestone | The review, gated by `🌊 CI` |
| Squash merge | `main` | One commit per pull request |
| Release | `release/<version>`, once a week | The drafted notes, the tag, and the class presentation |

---

## 🎒 Setting Up

The Quickstart in `README.md` installs mise, the pinned interpreter and `uv`, and the environment, and names the free NASA Earthdata account the first fetch needs, so a teammate follows it once and then keeps the conventions below.

| Convention | Rule |
|---|---|
| Caches | Every tool writes under `.cache/<tool>/`, which is gitignored, so `.cache/pytest`, `.cache/coverage`, `.cache/prose`, and `.cache/pycache` are the only cache directories in the tree |
| Environment | `uv run` resolves `.venv` from `uv.lock` with the interpreter mise pinned, so no activation step exists |
| Data | Nothing under `data/` is committed, and no credential enters the repository |
| Tasks | `mise tasks` lists every task, and `mise ci` runs the full local sweep |

---

## 🛰️ Picking Up an Issue

1. Take an issue from the open milestone and assign yourself. One milestone is open at a time, named for the minor line the week's release opens (*`0.2` for the `0.2.0` release and any patch on it*).
2. Confirm the issue carries at least one label from the registry below, since the release notes sort by them.
3. Cut a branch from an up-to-date `main` named `N/two-or-three-terms` (*`12/gauge-catalog`, `31/swot-pass-finder`*).
4. Build and commit on that branch, and open the pull request when `mise ci` is green.

| Label | Covers |
|---|---|
| `🛰️ swot` | SWOT product access, pass geometry, and pixel selection |
| `🛟 gauges` | Tide gauge records, station catalog, and quality control |
| `🧭 model` | The elevation estimator, its uncertainty, and the fit against the gauge record |
| `🌗 analysis` | Matchup, the error budget, and the figures that show them |
| `🌐 geodesy` | Vertical datums, geoid models, and the tide and atmospheric corrections |
| `⛴️ pipeline` | Run order, caching, and the subcommands that expose the stages |
| `🐚 docs` | README, docstrings, methods writeups, and the research report |
| `🏝️ site` | Docs-site infrastructure and theming |
| `⛵ tooling` | Packaging, dependencies, CI, and release plumbing |
| `🐟 classroom` | Proposals, presentations, and the video the course asks for |
| `🦞 bug` | Wrong output or a broken run, in any domain |

Labels live in `.github/labels.toml`, which `mise run gha:labels` syncs to the repository, so a label is added or renamed there rather than in the settings page. An issue that is not finished by release day moves to the next milestone rather than delaying the release.

---

## 🧶 Committing

Every commit takes the conventional shape:

```
type(scope): concise description

- First thematic change
- Second thematic change
```

| Part | Rule |
|---|---|
| Type | `feat`, `fix`, `refactor`, `chore`, `docs`, or `test` |
| Scope | `cli`, `docs`, `build`, `tests`, or the subpackage the change lives in (*`swot`, `gauges`, `geodesy`, `matchup`, `figures`*) |
| Title | Lowercase after the prefix, encompassing and descriptive |
| Body | One hyphen bullet per thematic change, opening on a capitalized imperative verb, near fifteen words, never hand-wrapped |
| One bullet | Folds into a stronger title instead of standing alone |
| Attribution | No co-author line |

Pass the message through a single-quoted HEREDOC, because a bare `-m "..."` reads a backtick as command substitution:

```bash
git commit -m "$(cat <<'EOF'
feat(gauges): load the NERACOOS water level series into a tidy frame

- Add `load_station` reading one station's ERDDAP series into a `DataFrame`
- Cache each download under `data/gauges/` keyed by station and date range
EOF
)"
```

---

## 🪢 Opening a Pull Request

| Field | Value |
|---|---|
| Title | `[N]` followed by the issue's title verbatim, `N` being the issue number and the backticks arriving with the title wherever the issue backticks a code token (*`[12] Build the station catalog for Maine's low-cost gauge network`*) |
| Labels | The issue's labels |
| Assignee | The author |
| Milestone | The issue's milestone |
| Merge | Squash, so `main` reads as one commit per pull request, with the branch deleted on merge |

The body runs through these sections separated by `---` dividers:

```markdown
### 🌊 Quick Summary

Two or three sentences naming what the pull request delivers.

---

### 🗺️ Key Changes

- Adds the first thematic change, naming the function, file, or task it touches

- Wires the second thematic change

---

### 🔭 Implementation Notes

Optional and usually absent, kept only for a point no Key Changes bullet can absorb.

---

### 🪢 Related Issues

- Closes #12
```

| Section | What it holds |
|---|---|
| 🌊 Quick Summary | Two or three sentences naming what the pull request delivers |
| 🗺️ Key Changes | One concrete change per bullet in the present tense, with a blank line between bullets |
| 🔭 Implementation Notes | Optional and usually absent, kept for a point no bullet can absorb, such as a data-access constraint the reviewer has to know |
| 🪢 Related Issues | `Closes #N` lines and nothing else |

The release notes read a pull request's labels in the order `.github/release.yml` lists its categories, so a pull request carrying two labels files under the earlier category, and one carrying none files under *Other*.

---

## 📚 Citing a Study

When a sentence in an issue, a pull request, a comment, the README, or a page under `docs/` rests on a published study, it gets a footnote named after that study's key in `docs/references.bib`. GitHub numbers footnotes in the order they appear on a page, so readers never see the key itself, and two branches that add citations to the same page never give one label to two different studies. The footnote marker goes right after the claim, and its definition, written once per page, is the full citation:

```markdown
The per-pass difference near a coastal gauge is measured in decimeters[^lichtman2025].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
```

The citation takes each part from the study's BibTeX entry:

| Part | Form |
|---|---|
| Authors | `Surname` for one author, `Surname & Surname` for two, or `Surname et al.` for three or more |
| Year | The year, followed by a period |
| Title | Title case inside double quotes, followed by a period unless the title ends in its own question mark or exclamation mark |
| Journal | Italics, with `Volume(Issue): Pages` or the article number, leaving out `(Issue)` where the entry has no `number` and writing a page range with an en dash (*`393–402`* for the entry's `393--402`), because GitHub shows two hyphens as they are |
| Link | The DOI inside angle brackets, `<https://doi.org/…>`, the one form that both GitHub and the kramdown renderer behind GitHub Pages turn into a link |

A study is added to `docs/references.bib` only after someone on the team has read it in full and found that it can guide the method:

1. Request the study's BibTeX from Crossref with `curl -sL -H "Accept: application/x-bibtex" https://doi.org/<doi>`.
2. Save the entry in its alphabetical place under the key `<surname><year>`, built from the first author's surname in lowercase letters with accents, spaces, and punctuation removed (*`gomezenri2026` for Gómez-Enri*).
3. Keep only the `author`, `title`, `journal`, `year`, `volume`, `number`, `pages`, and `doi` fields, written the way the entries already there write them.
4. Wrap the title in a second pair of braces so BibTeX keeps its capitals, and take the page range or article number from the paper itself, since Crossref leaves `pages` out for some journals and gives the article's page count instead of its number for others.
5. Add an `annote` explaining what the study did, how similar it is to *Tidemark*, and how much it can guide our method.
6. Add a `priority` marking how strongly the study should shape the method, using the three values the JabRef reference manager defines for that field, `prio1` for high, `prio2` for medium, and `prio3` for low.

---

## ⛵ Checks Every Pull Request Runs

`mise ci` runs locally the same checks `🌊 CI` runs on every pull request, one row apiece, and the `⚓ All Clear` gate that the branch ruleset requires passes only when every row does.

| Row | Local alias | What it checks |
|---|---|---|
| `🪝 Lockfile` | `mise lockfile` | `uv.lock` and `.mise/mise.lock` match their manifests |
| `🦈 Audit` | `mise audit` | The Python badge matches `requires-python`, the build backend is pinned, the citation's version and authors match the manifest's, repeated action pins agree, the label registry and `.github/release.yml` agree both ways with every hex distinct, the label table above mirrors the registry, the required check names a gate job, no action manifest carries a YAML anchor, and every task validates |
| `🪻 Prose` | `mise check` | The formatter reports no rewrite and no lint finding, each one an annotation on the pull request |
| `🤿 Suite` | `mise coverage` | The test suite passes under coverage, with the report uploaded to Codecov from the workflow |
| `⚓ All Clear` | | The gate, rendering the run summary and failing when any row failed |

After editing `pyproject.toml` or `.mise/config.toml`, run `mise relock` so the matching lockfile lands in the same change, because the `🪝 Lockfile` row fails the pull request otherwise. A dependency lands in `pyproject.toml` as a bare name in its alphabetical position, since `uv.lock` carries the resolved version.

---

## 🌕 Releasing Every Week

A release ships once a week ahead of the Thursday class and carries whatever merged since the last one. The version lives in `pyproject.toml` alone, and a week's release takes the next minor (*`0.1.0`, then `0.2.0`*) whereas a fix shipped mid-week takes a patch.

1. Cut `release/<version>` from an up-to-date `main`, with no `v` prefix (*`release/0.2.0`*).
2. Bump `[project].version` in `pyproject.toml` to `<version>`.
3. Run `mise relock`, so `uv.lock` records the new version, and then `mise ci`.
4. Commit the bump as `chore(build): bump version to <version>` and open `[N] Finalize <version> release` with the `⛵ tooling` label, `N` being the issue that tracks the release.
5. Squash-merge the pull request. The merge to `main` fires the `🌊 Draft` workflow, which reads the version change and cuts a draft release at that commit with the week's pull requests already grouped by the categories in `.github/release.yml`.
6. Open the draft, write two or three sentences of context above the generated list naming what the week delivered, and publish it. Publishing lands the bare-semver tag (*`0.2.0`*), which the tag ruleset then keeps from moving or being deleted.
7. Close the milestone and open the next one, named for the next minor line, with a description that opens on one line saying what the release is and then carries a `### 🌊 Tidings` header over one sentence per issue it holds, each opening on the deliverable and ending on what the rest of the project gets from it.
8. Present the release in class from its notes.

| Item | Convention |
|---|---|
| Branch | `release/<version>` |
| Version | Bare semver in `[project].version`, with no `v` prefix and no pre-release suffix |
| Pull request | `[N] Finalize <version> release`, labeled `⛵ tooling` |
| Tag | Landed by publishing the draft, never pushed by hand |
| Milestone | Named for the minor line (*`0.2`*), one open at a time |

---

## 🤿 Testing

Tests live under `tests/` and run through `mise test`, with the suite under coverage through `mise coverage`. The kinds of test the repository runs, and where each lives:

| Kind | Tool | Where it lives |
|---|---|---|
| Unit | `pytest`, with `pytest.mark.parametrize` in place of a loop inside a test so a failure names the case that broke | `tests/<module>.py`, one module per stage as the stage gains functions, and `tests/audit.py` and `tests/summarize.py` for the repository audit and the step summary |
| Property-based | Hypothesis, under `@given`, with the `dev` profile locally and the `ci` profile under GitHub Actions | The same modules, for a contract that holds over every input rather than a chosen few |
| Snapshot | syrupy, reviewed as a diff when the output changes | `tests/fixtures/<module>/`, holding the CLI help text today as a plain file and the matchup tables as they land |
| Integration | `pytest` over small fixtures committed beside the tests | The stage modules, once a stage reads real granules and records |
| Network | `pytest` against NASA Earthdata, the NERACOOS ERDDAP, and the NOAA CO-OPS API | Marked `network`, run alone with `uv run pytest -m network` before a release and skipped with `-m "not network"` otherwise |
| End-to-end | The pipeline tasks from a fresh clone | The tasks the README names, run before a release |
| Regression | The committed numbers and the figures under `docs/figures/` | The snapshot files and the figures, compared once the first figure lands |

| Piece | Purpose |
|---|---|
| `run_cli` fixture | Returns the `invoke` runner from `tests/common/cli.py`, which runs `tidemark` with the given tokens through a console that writes to one buffer |
| `network` mark | A test that reaches a live service |
| `slow` mark | A test that runs longer than a few seconds, so a fast local run deselects it |
| Hypothesis profiles | `ci` runs two hundred examples with no deadline under GitHub Actions, and `dev` runs twenty-five locally |
| Coverage | `pytest-cov`, uploaded to Codecov from the `🤿 Suite` row and gated by `.github/codecov.yml` at **95% on the project total and 95% on each pull request's patch** |

A change carries its tests in the same pull request as the code, and a figure a change produces is committed under `docs/figures/`, where both the repository view and the Pages site render it.

---

## 🪻 Code Style

- `mise format` rewrites the Python source to the house style, and `mise check` reports every rewrite the formatter would make and every lint finding, so a finding is either fixed in the source or held out with a scoped `# prose: skip[<rule>]` where the shape carries meaning the tool cannot see.
- Every module and function opens with a multi-line docstring whose first sentence opens on the verb of the operation, and a `#` comment lands only where a line makes a non-default choice.
- No `__init__.py` exists anywhere, because `src/tidemark` is a namespace package, so a directory becomes a package the moment its first module lands.
- A function takes type hints on its signature, with built-in generics (*`list[int]`, `dict[str, float]`*) over the `typing` equivalents.
- pandas and numpy are vectorized rather than iterated, assignment goes through `.loc`, and randomness takes an explicit seed through `numpy.random.default_rng`.
- A hand-rolled loop, transform, or metric is checked against what pandas, numpy, xarray, and pyproj already expose before it lands.
- No notebook enters the repository, so prototyping happens in a scratch file that is never committed and the answer lands as a function under `src/tidemark/`.
- Nothing under `data/` and no credential enters the repository.

---

## ⛴️ The Command Line

`tidemark` is a [cyclopts](https://cyclopts.readthedocs.io/) app in `src/tidemark/cli.py`, and every pipeline stage lands as a subcommand on it:

| Rule | Shape |
|---|---|
| Registration | A typed function decorated with `@app.command`, whose docstring is its help text |
| Name | One verb, then a noun (*`tidemark fetch swot`, `tidemark match passes`*) |
| Parameters | Typed, with defaults, so the help lists each one with its type and the tokens it accepts |
| Help | `--help` on the app and on every subcommand, and `--version` from the package metadata |
