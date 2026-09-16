<div align="center">
<img src="docs/assets/title.svg" alt="tidemark" width="640">

[![Python](docs/assets/badges/python.svg)![3.14+](https://img.shields.io/badge/3.14+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://nucapstone.github.io/tidemark/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://nucapstone.github.io/tidemark/)

</div>

---

## 🌊 About

***Tidemark*** tests whether the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) mission can set the elevation of a coastal tide gauge without a field survey. A low-cost gauge measures the distance from its sensor down to the water, and turning that distance into a water surface elevation needs the exact elevation of the sensor, which today comes from surveying each site with high-precision equipment. SWOT measures sea level near the coast from orbit, so where a satellite pass crosses a gauge, the two readings of the same water surface can be compared, and enough passes could establish the sensor's elevation to the accuracy a flood forecast needs.

The comparison runs against the network of low-cost tide gauges the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, with the NOAA reference gauges at Portland, Bar Harbor, Eastport, and Wells as the standard whose datums are already known.

> [!NOTE]
> *Tidemark* is at the start of its first release line. The package, the data access, and the comparison method are landing one issue at a time, and each week's release is presented in the DS 5500 capstone at the Roux Institute.

---

## 🛰️ The Question

SWOT observes a given stretch of coast only when the satellite passes overhead, so it cannot replace a gauge for forecasting, but it could replace the survey a new gauge waits on. The project asks three things of the data:

| Question | What answers it |
|---|---|
| How closely a SWOT water surface height agrees with a gauge's reading at the instant of the pass | Both readings expressed on one vertical reference, then compared pass by pass |
| How many passes it takes before the estimate of the sensor's elevation stops moving | The estimate refit as passes accumulate, against the surveyed elevation |
| Whether the answer holds across the network | The same comparison from the open coast to the heads of the estuaries where the gauges sit |

| Source | What it provides | Access |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | Water surface heights along each pass over the Gulf of Maine | Free Earthdata account |
| GMRI and NERACOOS gauge network | Water level records from Maine's low-cost tide gauges | Public [ERDDAP](https://data.neracoos.org/erddap/), with each sensor's surveyed elevation provided by the stakeholder |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | Water levels with established datums at Portland, Bar Harbor, Eastport, and Wells | Public API |

---

## 🚤 Quickstart

[mise](https://mise.jdx.dev) provisions the Python interpreter and `uv` from `.mise/config.toml`, so one install brings the whole toolchain. After installing mise and [activating it in your shell](https://mise.jdx.dev/installing-mise.html), a clone installs the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
cd tidemark
mise install
uv run tidemark
```

`uv run` syncs the environment from `uv.lock` on its way to the command, so no separate install step exists. SWOT products download through [`earthaccess`](https://earthaccess.readthedocs.io/), which reads a NASA Earthdata login from `~/.netrc` or prompts for one once and can persist it there, so create a free account at [urs.earthdata.nasa.gov](https://urs.earthdata.nasa.gov/) before the first fetch. Nothing under `data/` is committed.

---

## 🪸 Layout

```
tidemark/
├── .github/            Workflows, the label and ruleset registries, and the release-notes categories
├── .mise/              Tool pins and the task tree mise runs
├── data/               Fetched and stakeholder-provided inputs, gitignored
├── docs/               The public-facing site, written to be served by GitHub Pages
│   └── figures/        Committed figures the site and the report embed
├── src/tidemark/       The package, a namespace package gaining one subpackage per
│                       pipeline stage as each lands: swot, gauges, geodesy, matchup, figures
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

`CONTRIBUTING.md` describes each workstream in order, from setting up through picking up an issue, committing, opening a pull request, and releasing every week.

---

## 🐚 Attribution

*Tidemark* is written by Emma Morse and James Parkington as a DS 5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by Philip Bogden, with Dr. Hannah Baranes of the Coastal Dynamics Lab at the Gulf of Maine Research Institute as the stakeholder. SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). Tide gauge records come from the GMRI and NERACOOS coastal flood forecasting network and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). The code is released under the MIT License in `LICENSE.md`, and `CITATION.cff` carries the citation.
