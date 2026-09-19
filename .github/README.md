<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.14+](https://img.shields.io/badge/3.14+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://nucapstone.github.io/tidemark/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://nucapstone.github.io/tidemark/)

</div>

---

## 🌊 About

***Tidemark*** tests whether the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) mission can set the elevation of a coastal tide gauge without a field survey. A low-cost gauge measures the distance from its sensor down to the water, and turning that distance into a water surface elevation needs the exact elevation of the sensor, which today comes from surveying each site with high-precision equipment. SWOT measures sea level near the coast from orbit, so where a satellite pass crosses a gauge, the two readings of the same water surface can be compared, and enough passes could establish the sensor's elevation to the accuracy a flood forecast needs.

The comparison runs against the network of low-cost tide gauges the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, with the NOAA reference gauges along the same coast as the standard whose datums are already known.

> [!NOTE]
> *Tidemark* is at the start of its first release line. The package, the data access, and the comparison method are landing one issue at a time, and each week's release is presented in the DS5500 capstone at the Roux Institute.

---

## 🛰️ Aims

SWOT observes a given stretch of coast only when the satellite passes overhead, so it cannot replace a gauge for forecasting, but it could replace the survey a new gauge waits on. *Tidemark* asks, in order:

1. How closely a SWOT water surface height agrees with a gauge's reading at the instant of the pass, with both readings on one vertical reference
2. How many passes it takes before the estimate of the sensor's elevation, refit as passes accumulate, settles against the surveyed elevation
3. Whether the answer holds across the network, from the open coast to the heads of the estuaries where the gauges sit

---

## 🚤 Quickstart

[mise](https://mise.jdx.dev) provisions the Python interpreter and `uv` from `.mise/config.toml`, so one install brings the whole toolchain. After installing mise and [activating it in your shell](https://mise.jdx.dev/installing-mise.html), clone the repository and install the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
cd tidemark
mise install
mise doctor project
uv run tidemark
```

`uv run` syncs the environment from `uv.lock` before it runs the command, so no separate install step exists. Fetching the data needs a free NASA Earthdata account and one login, both covered under Data below.

`mise doctor project` runs one check for each thing a clone needs beyond the interpreter and `uv`, and prints a pass or a failure for each one. It confirms that `.venv` was built on the interpreter mise pins rather than on a copy of Python that `uv` downloaded for itself, that `uv.lock` still resolves what `pyproject.toml` declares, and that the clone carries its full history rather than a shallow copy of it. It also confirms that a NASA Earthdata login is available and has not expired, and that each of the services a fetch reaches is answering. When a check fails, the report names the command that supplies what is missing, or the status page to read when a service is down. The checks only look at the machine and never install or change anything, so on a fresh clone the `venv` check fails until `uv run` builds `.venv`, and the Earthdata check fails until the login described under Data is saved.

---

## ⛴️ Data

Each source's files sit in their own directory under `data/`, which is gitignored, so nothing a fetch writes or the stakeholder shares enters the repository.

| Source | What it provides | Access | Directory |
|---|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | Water surface heights along each pass over the Gulf of Maine | Free Earthdata account | `data/swot/` |
| [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | Water level records from Maine's low-cost tide gauges | Public [ERDDAP](https://data.neracoos.org/erddap/) | `data/gauges/` |
| The station catalog | Where each gauge sits, which kind of sensor measures the water there, and which of them have a surveyed elevation | Shipped in the package | `src/tidemark/gauges/stations.parquet` |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | Water levels with established datums at every Maine station NOAA operates, plus Wells, which it removed in 2022 | Public API | `data/coops/` |
| The stakeholder | Each sensor's surveyed elevation, and any series from before a gauge joined the ERDDAP | Shared by hand | `data/provided/` |

Fetching SWOT passes needs a NASA Earthdata login, which [`earthaccess`](https://earthaccess.readthedocs.io/) reads from the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in `~/.netrc`. After creating a free account at [urs.earthdata.nasa.gov](https://urs.earthdata.nasa.gov/), log in once:

```bash
mise run data:login
```

The task prompts for the username and password only when none of those is set or Earthdata rejects the one it found, and saves what is typed to `~/.netrc` (*`earthaccess` also creates `~/.urs_cookies` and `~/.dodsrc` when they are missing*), so every later fetch authenticates without a prompt. It then prints the account it logged in as. A token in `EARTHDATA_TOKEN` lasts 60 days from when [Earthdata Login](https://urs.earthdata.nasa.gov/documentation/for_users/user_token) issues it, so for a token the task prints the date it expires and exits with an error once that date has passed. A username and password never expire this way, because each login gets a fresh token.

Each fetch records the request that filled its directory in a `manifest.json` there, so a rerun of the same request skips the files already on disk, whereas changing the request empties the directory before the fetch writes. `mise run data:clean` removes everything under `data/` except `data/provided/`, after a confirmation prompt.

The station catalog is the one input the package ships rather than fetches, since every later stage looks a gauge up by the one key the table indexes it under. It is written as Parquet, the format every table this project produces takes, so each column carries its own type and a station id keeps its leading digits without the reader naming them. `mise run data:catalog` rebuilds it from the services that publish the gauge metadata. `mise run data:catalog -- --check` reads those same services and reports how far the live answer has drifted from the committed table without writing anything, which is what to run before a release. [Where the Data Comes From](../docs/data.md) names the service behind each column, the rules that keep a gauge in the table, and what it leaves open.

A provided file comes from the stakeholder rather than a public service, so a peer reproducing the work requests it from the authors and places it in `data/provided/`, which `mkdir -p data/provided` creates in a fresh clone. No task reads a provided file yet, and the loader that reads the first one will name the file it expects here.

The steps that turn the fetched files into results run together through `tidemark run`. Each step is a Python function whose arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Hamilton also keeps a copy of every result under `.cache/hamilton/`, so a rerun repeats only a step whose code or inputs changed and reuses every other result as it stands. `tidemark cache` lists the file under `.cache/hamilton/` that holds each result, along with the steps the most recent run repeated.

Every setting the analysis depends on is written once in `src/tidemark/pipeline/config.py`, with a default and a note on where that default comes from. The settings include the box around the Maine coast that the SWOT search covers and the distance from a gauge within which a SWOT measurement is compared against that gauge. To try a different value for a single run, pass it as a flag, such as `--config.radius-m 2000` for a distance of 2 km, and to change it for every run, set it in a `[tool.tidemark]` table in `pyproject.toml`.

The steps the graph declares today read the station catalog and separate the two kinds of gauge the comparison treats differently, which [Where the Data Comes From](../docs/data.md) explains. `tidemark run` computes all of them, and naming one on the command line computes that one alone:

```bash
tidemark run targets
```

`mise run figures:pipeline` draws the steps and the order among them as `docs/figures/pipeline.png`, which the [front page](../docs/index.md) carries, so the drawing is redrawn whenever a step is added.

---

## 🪸 Layout

```
tidemark/
├── .github/            This README, the contributing guide, the workflows, the label and
│                       ruleset registries, and the release-notes categories
├── .mise/              Tool pins, the doctor checks, and the task tree mise runs
├── data/               Fetched and stakeholder-provided inputs, gitignored
├── docs/               The public-facing site, written to be served by GitHub Pages
│   └── figures/        Committed figures the site and the report embed
├── src/tidemark/       The package, holding nothing at its root and one subpackage per
│                       subject as each lands: cli, gauges, pipeline, storage, and in
│                       time swot, geodesy, matchup, and figures
└── tests/              The test suite, its shared helpers, and its fixtures
```

---

## ⛵ Development

`mise tasks` lists every task, and `mise ci` runs the full local sweep that mirrors GitHub Actions. The aliases used most often:

| Alias | What it does |
|---|---|
| `mise ci` | The full local sweep every pull request must pass |
| `mise test` | The test suite |
| `mise coverage` | The suite under coverage, failing when the project total falls below 95% |
| `mise total` | The last coverage run's project total, the whole number the badge above shows |
| `mise format` | Rewrites the Python source to the house style |
| `mise check` | Reports every rewrite the formatter would make and every lint finding |
| `mise relock` | Re-resolves `uv.lock` and `.mise/mise.lock` after a manifest edit |
| `mise audit` | Checks the pins, the citation and the license against the manifest, the label registry, the action manifests, and the task tree for drift |

`.github/CONTRIBUTING.md` describes each workstream in order, from setting up through picking up an issue, committing, opening a pull request, and releasing every week.

---

## 🐚 Attribution

*Tidemark* is written by Emma Morse and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by Philip Bogden, with Dr. Hannah Baranes of the Coastal Dynamics Lab at the Gulf of Maine Research Institute as the stakeholder. SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). Tide gauge records come from the GMRI and NERACOOS coastal flood forecasting network and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). The code is released under the MIT License in `LICENSE.md`, and `CITATION.cff` carries the citation.
