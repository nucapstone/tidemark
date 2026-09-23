<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.14+](https://img.shields.io/badge/3.14+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** tests whether the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (SWOT) mission can set the elevation of a coastal tide gauge without a field survey. A low-cost gauge measures the distance from its sensor down to the water, and turning that distance into a water surface elevation needs the exact elevation of the sensor, which today comes from surveying each site with high-precision equipment. SWOT measures sea level near the coast from orbit, so where a satellite pass crosses a gauge, the two readings of the same water surface can be compared, and enough passes could establish the sensor's elevation as closely as the survey it stands in for.

The comparison runs against the network of low-cost tide gauges the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, with the NOAA reference gauges along the same coast as the standard whose datums are already known.

> [!NOTE]
> *Tidemark* is at the start of its first release line. The package, the data access, and the comparison method are landing one issue at a time, and each week's release collects what landed since the last one.

---

## 🛰️ Aims

SWOT observes a given stretch of coast only when the satellite passes overhead, so it cannot replace a gauge for forecasting, but it could replace the survey a new gauge waits on. *Tidemark* asks, in order:

1. How closely a SWOT water surface height agrees with a gauge's reading at the instant of the pass, with both readings on one vertical reference
2. How many passes it takes before the estimate of the sensor's elevation, refit as passes accumulate, settles against the surveyed elevation
3. Whether the answer holds across the network, from the open coast to the heads of the estuaries where the gauges sit

---

## 🚤 Quickstart

[mise](https://mise.jdx.dev) provisions the Python interpreter and `uv` from `.mise/config.toml`, beside the Bun and Node.js the site under `docs/` builds with, so one install brings the whole toolchain. After installing mise and [activating it in your shell](https://mise.jdx.dev/installing-mise.html), clone the repository and install the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
cd tidemark
mise trust
mise install
uv run tidemark
mise doctor project
```

`mise trust` marks the clone's own `.mise/config.toml` as one mise may read, which a default install does without asking and a paranoid-mode install requires. `uv run` then syncs the environment from `uv.lock` before it runs the command, so no separate install step exists. Fetching the data needs a free NASA Earthdata account and one login, both covered under Data below.

`mise doctor project` runs one check for each thing a clone needs beyond the interpreter and `uv`, and prints a pass or a failure for each one, naming the command that supplies what is missing. It runs after `uv run` has built `.venv`, so the one check still failing on a fresh clone is `earthdata`, which the login under Data supplies. [From a Fresh Clone](../docs/pages/reproduce/clone.md) lists every check and what each one confirms.

The layout above keeps one branch checked out at a time. A second arrangement keeps every branch checked out at once, with the history in a bare clone at `.bare/` and one working copy per branch under `worktrees/`. An agent session reads its settings, its hooks, and its skills only from the directory it starts in. The last command below links this checkout's own copies of them into the directory holding the worktrees, so a session started there runs the project's own commands under its own hooks:

```bash
git clone --bare https://github.com/nucapstone/tidemark.git tidemark/.bare
git -C tidemark/.bare config remote.origin.fetch "+refs/heads/*:refs/remotes/origin/*"
git -C tidemark/.bare fetch origin
git -C tidemark/.bare worktree add ../worktrees/main main
cd tidemark/worktrees/main
mise trust
mise install
mise run workspace:link
```

`git clone --bare` leaves `remote.origin.fetch` unset, so the second line is what lets a later `git fetch` update the remote-tracking branches each new worktree is created from. `uv run tidemark` and `mise doctor project` then run from that worktree exactly as they do in a plain clone. `mise run workspace:link` runs again from whichever worktree the level above should link into, and the `workspace` check in `mise doctor project` reports when nothing is linked there or when the worktree it linked into has since been removed. The task links no `CLAUDE.md`, because Claude Code loads an ancestor one into every session below it and that would put one branch's instructions over the branch each of those sessions edits. A session started above the worktrees therefore carries no project instructions of its own.

---

## ⛴️ Data

Each source's files sit in their own directory under `data/`, which is gitignored, so nothing a fetch writes or the stakeholder shares enters the repository.

| **Source** | **What It Provides** | **Access** | **Directory** |
|---|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | *Water surface heights along each pass over the Gulf of Maine* | Free Earthdata account | `data/swot/` |
| [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | *Water level records from Maine's low-cost tide gauges* | Public [ERDDAP](https://data.neracoos.org/erddap/) | `data/gauges/` |
| The station catalog | *Where each gauge sits, which kind of sensor measures the water there, and which of them have a surveyed elevation* | Shipped in the package | `src/tidemark/gauges/stations.parquet` |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | *Water levels with established datums at every Maine station NOAA still operates, plus Wells, which it removed in 2022* | Public API | `data/coops/` |
| The stakeholder | *Each sensor's surveyed elevation, and any series from before a gauge joined the ERDDAP* | Shared by hand | `data/provided/` |

Fetching SWOT passes needs a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account and one login, saved by `mise run data:login`. Each fetch records the request that filled its directory, so a rerun of the same request skips the files already on disk, and `mise run data:clean` empties `data/` apart from what the stakeholder provided. [From a Fresh Clone](../docs/pages/reproduce/clone.md) covers the login, where each fetch writes, and how a provided file arrives.

The station catalog is the one input the package ships rather than fetches, since every later stage looks a gauge up by the one key the table indexes it under. `mise run data:catalog` rebuilds it from the services that publish the gauge metadata, and `-- --check` reports how far their live answer has drifted without writing. [Inside the Station Catalog](../docs/pages/sources/stations.md) names the service behind each column.

The steps that turn the fetched files into results run together through `tidemark run`, and [The Analysis Graph](../docs/pages/methods/graph.md) sets out how a step is declared, what the cache under `.cache/hamilton/` repeats between runs, and where every analytic choice is written down. `tidemark cache` names the file holding each result a later run reads back, beside the steps the most recent run computed, and every step in place today reads a file the graph did not write, so each one runs again on every run and the report names none of them yet.

[The Task Reference](../docs/pages/reference/tasks.md) names each `data:` task above beside every other task the repository carries, and [The Command Line](../docs/pages/reference/commands.md) describes the subcommand each one runs.

Every setting the analysis depends on is written once in `src/tidemark/pipeline/config.py`, with a default and a note on where that default comes from. To try a different value for a single run, pass it to `tidemark run` as a flag, such as `--config.radius-m 50000` for a distance of 50 km, and to change it for every run, set it in a `[tool.tidemark]` table in `pyproject.toml`. [The Moving Water](../docs/pages/related-work/water.md) reports the distances other teams found the smallest differences at, and the one this project settles on is the one its own sweep picks out.

`tidemark run` computes every step the graph declares, and naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

---

## 🪸 Layout

```
tidemark/
├── .claude/            The project instructions, the agent references and skills, the
│                       hooks that check each editing tool call, and the draft lint
├── .github/            This README, the contributing guide, the issue and pull request
│                       templates, the code owners, the workflows and the composite action
│                       they install through, the step-summary templates, the label and
│                       ruleset registries, and the release-notes categories
├── .mise/              Tool pins, the doctor checks, and the task tree mise runs
├── data/               Fetched and stakeholder-provided inputs, gitignored
├── docs/               The public-facing site, built with VitePress and served by GitHub Pages
│   ├── .vitepress/     The site's configuration, its theme, its tests, and its tools' settings
│   ├── pages/          Every page, the front page beside one directory per section, with the
│   │                   drawings they embed as files under figures/
│   ├── assets/         The wordmark, the logo, and the badges this README reaches back for
│   └── public/         Files copied verbatim to the root of the deployment
├── src/tidemark/       The package, holding nothing at its root and one subpackage per
│                       subject as each lands: cli, gauges, identity, pipeline, storage,
│                       and in time swot, geodesy, matchup, and figures
└── tests/              The test suite, its shared helpers, and its fixtures
```

A bare clone wraps that same tree in one more level, where the worktrees sit side by side and the directory above them carries the links `mise run workspace:link` creates:

```
tidemark/
├── .bare/              The history every worktree reads and writes through
├── .claude/            hooks, settings.json, and skills, each a link into the worktree
│                       mise run workspace:link last ran in
└── worktrees/
    ├── main/           A working copy on main, laid out exactly as above
    └── <branch>/       One working copy per branch
```

---

## ⛵ Development

`mise tasks` lists every task a reader runs, and `mise ci` runs the full local sweep that mirrors GitHub Actions. The aliases used most often:

| **Alias** | **What It Does** |
|---|---|
| `mise audit` | Checks the pins, the citation and the license against the manifest, the label registry, the workflow gates and their required checks, the action manifests, the task tree, the flags that hold every install to its lockfile, and the blocks the pages render from the package's own declarations |
| `mise check` | Reports every rewrite the formatter would make and every lint finding |
| `mise ci` | The full local sweep every pull request must pass |
| `mise coverage` | The suite under coverage, failing when the project total falls below 95% |
| `mise format` | Rewrites the Python source to the house style |
| `mise lockfile` | Verifies `uv.lock`, `.mise/mise.lock`, and `docs/bun.lock` still match their manifests, which the `🪝 Lockfile` row checks on every pull request |
| `mise relock` | Re-resolves `uv.lock`, `.mise/mise.lock`, and `docs/bun.lock` after a manifest edit |
| `mise test` | The test suite |
| `mise total` | The last coverage run's project total, the whole number the badge above shows |

`mise build` renders `docs/` into `docs/.vitepress/dist` with the same task the `🌊 Pages` workflow runs, so the published pages can be read locally before they ship, and `mise dev` serves them with a page reloading as it is edited. The site's own code is held to `mise typecheck`, `mise cruft`, `mise run site:lint`, and `mise run site:coverage`, and the built pages to `mise links`, each of which `mise ci` runs beside the package's checks. `.github/CONTRIBUTING.md` describes each workstream in order, from setting up through picking up an issue, committing, opening a pull request, and releasing every week.

[The Task Reference](../docs/pages/reference/tasks.md) names every task beside the aliases above, with what each group is for and the usage, alias, and dependencies of each one, rendered from the task tree itself.

---

## 📚 Further Reading

The [site](https://tidemark.fyi/) does the explaining this README keeps short, and each section below opens on an overview.

| **Section** | **What It Covers** |
|---|---|
| [Background](../docs/pages/background/index.md) | *Why a gauge’s reading waits on a survey of its sensor, and what a satellite could change* |
| [Sources](../docs/pages/sources/index.md) | *Which service publishes each input, and what that service leaves unanswered* |
| [Related Work](../docs/pages/related-work/index.md) | *How other teams measured and worked around each place an error enters the comparison* |
| [Methods](../docs/pages/methods/index.md) | *How the project computes the comparison, and why each part of it is built that way* |
| [Reference](../docs/pages/reference/index.md) | *Every subcommand, every task, and what each service’s response carries* |
| [Reproduce](../docs/pages/reproduce/index.md) | *The path from an empty directory to a machine ready to fetch the data* |

---

## 🐚 Attribution

*Tidemark* is written by Kaylee Faherty, Emma Morse, and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by Professor Bogden, with a researcher in the Coastal Dynamics Lab at the Gulf of Maine Research Institute as the stakeholder. SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). Tide gauge records come from the GMRI and NERACOOS coastal flood forecasting network and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). The code is released under the MIT License in `LICENSE.md`, and `CITATION.cff` carries the citation.
