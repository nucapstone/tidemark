<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.14+](https://img.shields.io/badge/3.14+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** tests whether the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (SWOT) mission can set the elevation of a coastal tide gauge without a field survey. A low-cost gauge measures only the distance from its sensor down to the water, so turning that distance into a water surface elevation needs the elevation of the sensor itself, which today comes from surveying each site with high-precision equipment. SWOT measures sea level near the coast from orbit, so every pass over an existing gauge is a second reading of the same water surface.

The comparison runs against the low-cost gauge network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, with the NOAA reference gauges on that same coast as the standard whose datums are already known. The [documentation site](https://tidemark.fyi/) carries the problem, the inputs, and the method in full, and this README keeps to what a reader needs before cloning.

> [!NOTE]
> *Tidemark* is at the start of its first release line. The package, the data access, and the comparison method are landing one issue at a time, and each week's release collects what landed since the last one.

---

## 🛰️ Aims

SWOT sees a given stretch of coast only when the satellite passes overhead, so it cannot replace a gauge for forecasting, but it could replace the survey a new gauge waits on. *Tidemark* asks, in order:

1. Whether a satellite pass and a gauge, read at the same instant and brought onto one vertical datum, agree closely enough for the comparison to be worth making
2. Whether one fit across every gauge and every pass can separate the error a pass carries everywhere it crosses from the height of any single sensor, since the gauges under one pass share most of the error left in it
3. How widely the leftover per-gauge offsets spread against the surveys held back from that fit, which is the accuracy a new gauge would reach without a visit

The survey a gauge waits on is designed to hold its vertical uncertainty under **five centimeters**, which is the target an estimate from orbit has to meet rather than a figure the protocol's own authors report. [The Unsurveyed Gauge](https://tidemark.fyi/background/network) sets out where that number comes from, and nothing here claims an answer to any of the three questions yet.

---

## 🚤 Quickstart

[mise](https://mise.jdx.dev) provisions the Python interpreter and `uv` from `.mise/config.toml`, beside the Bun and Node.js the site under `docs/` builds with, so one install brings the whole toolchain. After installing mise and [activating it in your shell](https://mise.jdx.dev/installing-mise.html):

```bash
git clone https://github.com/nucapstone/tidemark.git
cd tidemark
mise trust
mise install
uv run tidemark
mise doctor project
```

`mise trust` marks the clone's own `.mise/config.toml` as one mise may read, and `uv run` syncs the environment from `uv.lock` before it runs the command, so no separate install step exists. `mise doctor project` then prints a pass or a failure for each thing a clone needs beyond the interpreter and `uv`, naming the command that supplies whatever is missing. On a fresh clone the one check still failing is `earthdata`, which a single free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login supplies through `mise run data:login`.

Each source writes into its own directory under `data/`, which is gitignored, so nothing a fetch writes or the stakeholder shares enters the repository. [From a Fresh Clone](https://tidemark.fyi/reproduce/clone) covers every check, the login, where each fetch writes, and the bare clone with one worktree per branch that the project uses for parallel work.

Once those inputs are on disk, `tidemark run` computes every step of the comparison, reading back whatever an earlier run already cached and taking any analytic setting as a flag. [The Analysis Graph](https://tidemark.fyi/methods/graph) sets out how a step is declared, what a rerun repeats, and where each of those settings is written down.

---

## ⛵ Development

`mise tasks` lists every task, and `mise ci` runs the full local sweep that mirrors GitHub Actions. The ones reached for most often:

| **Command** | **What It Does** |
|---|---|
| `mise test` | *The test suite* |
| `mise check` | *Every rewrite the formatter would make, and every lint finding* |
| `mise coverage` | *The suite under coverage, which fails when the project total falls below 95%* |
| `mise format` | *Rewrites the Python source to the house style* |
| `mise dev` | *The site, with a page reloading as it is edited* |
| `mise build` | *The site rendered exactly as the deployment serves it* |
| `mise audit` | *The drift between what the repository declares in one place and reads in another* |

Each of those is a row in CI, so a pull request fails on the same command that failed on a laptop. The site's own code is held to `mise typecheck`, `mise cruft`, `mise run site:lint`, and `mise run site:coverage`, and the pages the build writes to `mise links` and `mise served`. [CONTRIBUTING.md](CONTRIBUTING.md) describes the path a unit of work takes, from setting up through picking up an issue, committing, opening a pull request, and releasing each week.

---

## 📚 Documentation

The [site](https://tidemark.fyi/) does the explaining this README keeps short, and each section below opens on an overview.

| **Section** | **What It Covers** |
|---|---|
| [Background](https://tidemark.fyi/background/) | *Why a gauge's reading waits on a survey of its sensor, and what a satellite could change* |
| [Sources](https://tidemark.fyi/sources/) | *Which service publishes each input, and what that service leaves unanswered* |
| [Related Work](https://tidemark.fyi/related-work/) | *How other teams measured and worked around each place an error enters the comparison* |
| [Methods](https://tidemark.fyi/methods/) | *How the project computes the comparison, and why each part of it is built that way* |
| [Reference](https://tidemark.fyi/reference/) | *What each service's response carries, field by field* |
| [Reproduce](https://tidemark.fyi/reproduce/) | *The path from an empty directory to a machine ready to fetch the data* |

---

## 🐚 Attribution

*Tidemark* is written by Kaylee Faherty, Emma Morse, and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by Professor Bogden, with a researcher in the Coastal Dynamics Lab at the [Gulf of Maine Research Institute](https://gmri.org/) as the stakeholder.

SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency, and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). Tide gauge records come from the GMRI and NERACOOS coastal flood forecasting network and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). The code is released under the MIT License in `LICENSE.md`, and `CITATION.cff` carries the citation.
