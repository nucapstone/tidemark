<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.15+](https://img.shields.io/badge/3.15+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** tests whether the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) mission can set the elevation of a coastal tide gauge without a field survey. A low-cost gauge measures only the distance from its sensor down to the water, so turning that distance into a water surface elevation needs the elevation of the sensor itself, which today comes from surveying each site with high-precision equipment. SWOT measures sea level near the coast from orbit, so every pass over an existing gauge is a second reading of the same water surface.

*Tidemark* compares the two readings at the low-cost gauges the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast. It holds the NOAA stations on the open coast and the USGS gauges in its estuaries as the standard, since an agency has already established the vertical reference of each. The [documentation site](https://tidemark.fyi/) explains the problem, the data, and how the analysis is computed.

> [!NOTE]
> Each week's release gathers every change merged since the one before it, beside the data each source held when it was cut, which a fresh clone's first fetch starts from, and the site its build deployed, which `mise run site:replay -- <tag>` rebuilds from the release's own code and data and compares file by file.

---

## 🛰️ Aims

SWOT measures a given stretch of coast only when the satellite passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. Where a pass crosses a gauge, the satellite's height for that water and the gauge's distance down to it add up to the sensor's elevation, once the two readings are matched in time and place. A pass that also crosses an anchor, meaning a NOAA station or a USGS gauge whose elevation an agency has already established, shows how far that pass's own height is off. *Tidemark* asks, in order:

1. Whether the water height a satellite pass reports beside an anchor matches the water surface elevation that anchor records at the same instant, closely enough for the comparison to be worth making, once both are brought onto one vertical datum
2. Whether the elevations the passes give a low-cost gauge's sensor settle on one answer as they accumulate, once each pass is checked against the anchors it crosses, since a single pass is noisy
3. How far that answer falls from the sensor's surveyed elevation, which is the accuracy a new gauge could expect without a survey crew's visit

The survey protocol the network follows is designed to hold a sensor's vertical uncertainty under **five centimeters**, and since the network's published account[^baranes2026] does not report the uncertainty its surveys reached, that design goal is the figure an estimate from orbit has to meet. **[The Unsurveyed Gauge](https://tidemark.fyi/background/network)** sets out where the number comes from.

---

## 🚤 Quickstart

[mise](https://mise.jdx.dev) reads `.mise/config.toml` and installs every tool that file pins, meaning the Python interpreter, `uv`, the Bun and Node.js the site under `docs/` builds with, and the `gh`, lychee, and zizmor the GitHub tasks, the link check, and the workflow audit run, each at its pinned version, so one `mise install` sets up every tool. *Tidemark* runs on macOS 15 or later and Linux, including the Linux that WSL 2 runs on Windows, which **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone#on-windows)** walks through setting up. [mise's installer](https://mise.jdx.dev/installing-mise.html) for each shell installs mise and appends the line activating it to that shell's startup file, and activation is what puts the clone's commands on the path. On macOS, whose default shell is zsh, run:

```bash
curl -fsSL https://mise.run/zsh | sh
```

On Linux, WSL included, whose default shell is bash, run:

```bash
curl -fsSL https://mise.run/bash | sh
```

Where mise is already installed, such as through Homebrew, append the activation alone instead, each line reaching only the shell whose startup file it names:

```bash
echo 'eval "$(mise activate zsh)"' >> ~/.zshrc
echo 'eval "$(mise activate bash)"' >> ~/.bashrc
```

Then open a new terminal, since activation reaches only a shell started after the line is written, and run:

```bash
git clone https://github.com/nucapstone/tidemark.git
mise trust tidemark
mise -C tidemark install
cd tidemark
tidemark
mise doctor project
```

`mise trust tidemark` marks the clone's own `.mise/config.toml` as a file mise may read, and `mise -C tidemark install` installs the tools it pins, before the shell enters the clone, so mise puts every tool's folder and the `tidemark` script under `.mise/bin` on the path as soon as `cd` runs, even when the block is pasted whole. The script runs the command through `uv run --exact --locked`, which builds `.venv` from `uv.lock` first, so the package needs no install step of its own. `mise doctor project` then prints a success or a failure for each thing a clone needs beyond the tools, naming the command that supplies whatever is missing or the status page to read when a service is down. On a machine that has not saved a login yet, the one check still failing is `earthdata`, which passes once `mise run data:login:earthdata` saves a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login. The [AVISO+](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html) login for the SWOT Level 3 products, which `mise run data:login:aviso` saves, is optional, since only `mise run data:fetch:swot l3` reads it.

**[Data](https://tidemark.fyi/data/)** names where each kind of data lands, and **[The Data Directory](https://tidemark.fyi/data/#the-data-directory)** on that page sets out what a clone keeps under `data/`. A fetch of every SWOT pass from nothing downloads about 9 GB and holds about 9 GB under `data/` once its samples table is filled, and `mise run data:fetch:swot` asks before a fetch that large and refuses to write into a folder iCloud Drive syncs, as **[The Local Machine](https://tidemark.fyi/data/swot#the-local-machine)** sets out. A seed also keeps each release file it downloads under `.cache/releases/`, about 3.5 GB across the tars a seed reads, and removing that folder clears them, so the next seed downloads what it reads again. **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** lists every check and how to save the logins.

`tidemark run` computes every step of the analysis, reading back each result an earlier run computed from the same code, data, and settings. A flag changes one setting for that run. Each run records its settings and the revision of the code that computed it, and saves each table derived from another, under `data/runs/`, which `mise run data:browse` opens. **[The Analysis Graph](https://tidemark.fyi/methods/graph)** sets out how a step is declared, what each result is kept under, where each setting is written down, and what each run records. Among those steps, `heights` reduces each pass at each gauge to one height on NAVD 88 beside its uncertainty, and `selection` reports what the choice of samples behind those heights keeps, as **[From Samples to One Height](https://tidemark.fyi/methods/heights)** sets out.

---

## ⛵ Development

`mise tasks` lists every task a reader runs, and `mise verify` runs on your machine every check GitHub Actions runs on a pull request. The table below names the tasks used most often.

| **Command** | **What It Does** |
|---|---|
| `mise test` | *Runs the test suite across the machine's cores* |
| `mise lint` | *Reports every rewrite the formatter would make and every lint finding* |
| `mise cover` | *Runs the suite under coverage, fails when the project total falls below **95%**, and writes the HTML report to `.cache/coverage/py/`* |
| `mise format` | *Rewrites the Python source to the house style* |
| `mise serve` | *Serves the site, reloading a page as it is edited* |
| `mise build` | *Builds the site exactly as the deployment serves it* |
| `mise present -- 1.0` | *Plays the 1.0 talk in the browser, slide by slide and beat by beat with each speaker in the corner, building it first wherever a file it reads has changed* |
| `mise audit` | *Reports every place two files state one value differently, and every install a task or a script under `.mise/bin` runs without its lockfile* |

`mise lint`, `mise cover`, `mise build`, and `mise audit` are also checks GitHub Actions runs on a pull request, so a pull request fails on the same command that fails locally. **[The Tasks](https://tidemark.fyi/reproduce/tasks)** names every task beside the aliases above, and **[The Command Line](https://tidemark.fyi/reproduce/commands)** names each `tidemark` subcommand and what its options accept. [CONTRIBUTING.md](CONTRIBUTING.md) follows a change from setting up through picking up an issue, committing, opening a pull request, and the weekly release, and it lists every check a pull request runs.


---

## 📚 Documentation

Each section of the [site](https://tidemark.fyi/) answers the question beside it.

| **Section** | **What It Covers** |
|---|---|
| **[Background](https://tidemark.fyi/background/)** | *Why a gauge's reading is unusable until its sensor has been surveyed, and what a satellite could change* |
| **[Data](https://tidemark.fyi/data/)** | *Where each kind of data the comparison reads comes from, how the project fetches and keeps it, and what each column it keeps holds* |
| **[Studies](https://tidemark.fyi/studies/)** | *How other teams have measured and worked around each place an error can enter the comparison* |
| **[Methods](https://tidemark.fyi/methods/)** | *What the project computes from the data, the pass schedule included, and why each step is built the way it is* |
| **[Reproduce](https://tidemark.fyi/reproduce/)** | *How a reader gets from an empty directory to a machine that fetches the data and runs the comparison, and what a change passes before it reaches the main branch* |
| **[Identity](https://tidemark.fyi/identity/)** | *Which colors, faces, and marks the site and its charts set, and where each one belongs* |

---

## 🧭 Results

**[Passes per Cycle](https://tidemark.fyi/methods/schedule#passes-per-cycle)** counts how often a SWOT swath covers each gauge, from 0.9 to 3.8 times a 21-day cycle outside the Kennebec, whereas the seven gauges up the Kennebec sit in the gap beneath the satellite, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** sets out.

---

## 🐚 Attribution

*Tidemark* is written by Kaylee Faherty, Emma Morse, and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by [Professor Bogden](https://www.khoury.northeastern.edu/people/philip-bogden/). The [Gulf of Maine Research Institute](https://gmri.org/) runs the low-cost gauge network with NERACOOS, and its Coastal Dynamics Lab, where [Dr. Baranes](https://www.researchgate.net/profile/Hannah-Baranes) is the project's stakeholder, holds the surveyed sensor elevations and shares them.

SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency, and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). The SWOT Level 3 Unsmoothed product (*[doi:10.24400/527896/A01-2024.003](https://doi.org/10.24400/527896/A01-2024.003)*) is produced by AVISO and licensed by CNES under the [AVISO License](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf), and the subsets each weekly release carries, like the figures and statistics *Tidemark* computes from it, modify it, each tar crediting it as the license asks, with no endorsement by CNES or AVISO implied. Tide gauge series come from the GMRI and NERACOOS coastal flood forecasting network and the Brown University gauges the NERACOOS ERDDAP also serves, from the U.S. Geological Survey's [Water Data API](https://api.waterdata.usgs.gov/), and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). Geoid heights come from the National Geodetic Survey's [GEOID18](https://geodesy.noaa.gov/GEOID/GEOID18/) model as PROJ serves it, and each gauge's land motion from the GNSS station velocities the [Nevada Geodetic Laboratory](https://geodesy.unr.edu/) publishes (*Blewitt, Hammond, and Kreemer 2018, [doi:10.1029/2018EO104623](https://doi.org/10.1029/2018EO104623)*). The coastline every map on the site draws comes from the U.S. Census Bureau's and Statistics Canada's cartographic boundary files, and the land beyond the Gulf of Maine on the card each visual's own address unfurls as from [Natural Earth](https://www.naturalearthdata.com/), which is in the public domain, and the gulf's depth contours on one of them from NOAA's ETOPO1 global relief model (*Amante and Eakins 2009, NOAA Technical Memorandum NESDIS NGDC-24, [doi:10.7289/V5C8276M](https://doi.org/10.7289/V5C8276M)*). The coastline each sample's distance to the coast is measured from is © OpenStreetMap contributors, derived by osmdata.openstreetmap.de and available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The cut of it each release carries and the distance to the coast each sample of the example pass holds, which the package and the site ship, are offered under that same license rather than under the MIT License, as its share-alike terms set out, and a table a run derives from the coastline takes the same terms wherever it is shared, the samples table for its `coastline_distance` column and the `coasts` table whole, every value of which is computed from those distances. We read the distances as a derivative database in the license's terms, because each one is measured against the whole cut, which holds far more than the **100** coastline features the OpenStreetMap Foundation's [Substantial Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Substantial_-_Guideline) counts as insubstantial. Each is kept as data to extract rather than as a map or an image, which the Foundation's [Produced Work Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) sets apart as a produced work. The SWOT values beside them hold no OpenStreetMap data, so under the Foundation's [Collective Database Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline) the table is a collective database and the share-alike terms reach the distances alone. The code is released under the MIT License in `LICENSE.md`, the faces the site's preview cards and the title are set in ship under the SIL Open Font License each one carries beside it in `src/tidemark/identity/fonts/`, the Open Database License's text ships beside the example pass in `src/tidemark/swot/ODbL.txt`, and `CITATION.cff` carries the citation.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
