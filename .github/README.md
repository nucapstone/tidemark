<div align="center">
<img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/nameplate.svg" alt="Tidemark. Satellite heights, checked against Maine’s tide gauges" width="900">

[![Python](https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/badges/python.svg)![3.15+](https://img.shields.io/badge/3.15+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** checks the sea surface heights the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite measures along the Maine coast against the water surface elevations the coast's tide gauges record. The NOAA stations and the USGS gauges are its anchors, since an agency has already established the vertical reference of each. A low-cost gauge in the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate measures only the distance from its sensor down to the water, so its readings become elevations once a survey has set the sensor's own. *Tidemark* estimates that elevation for each low-cost gauge from the passes over it, judges each estimate against the gauge's own survey wherever it has one, and tests whether enough passes settle on an answer inside the **five centimeters** of vertical uncertainty the network's survey protocol is designed to stay under[^baranes2026]. **[Background](https://tidemark.fyi/background/)** sets out the rest.

<img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/reel.gif" alt="Every gauge on the Maine coast, ringed once for each pass whose swath covers it, beneath the satellite flying along the cycle’s days, each pass’s two half swaths unrolled along the track as light over the water alone, over tinted steps of depth and height, a line running from each pass’s pin to each gauge it covers and going on to draw that gauge’s ring, each pin hollow until the satellite reaches its pass" width="100%">

---

## 🗺️ Where to Start

On macOS or Linux, one line installs `mise`, logs in to GitHub, and clones the repository with its tools, whereas a Windows machine first sets up Ubuntu under WSL 2, as **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone#on-windows)** sets out, and runs the line there:

```bash
curl -fsSL https://tidemark.fyi/start | sh
```

<div align="center">
<a href="https://tidemark.fyi/background/network"><img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/start/understand.svg" alt="Understand" width="260"></a>
<a href="https://tidemark.fyi/data/"><img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/start/check.svg" alt="Check" width="260"></a>
<a href="https://tidemark.fyi/reproduce/clone"><img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/start/run.svg" alt="Run" width="260"></a>
</div>

- **[The Unsurveyed Gauge](https://tidemark.fyi/background/network)** shows how far Maine's flood forecasts reach, how a survey sets a gauge's sensor elevation, and how a height from orbit could stand in for it.
- **[Data](https://tidemark.fyi/data/)** traces each kind of data the comparison reads to its source, with how the project fetches and keeps it and what each column it keeps holds.
- **[Findings](https://tidemark.fyi/findings/)** sets out which passes cover each gauge on **[Passes Over the Network](https://tidemark.fyi/findings/coverage)** and how far SWOT sits from each gauge once both read on NAVD 88, **[Offsets and Spreads](https://tidemark.fyi/findings/offsets)** follows one gauge and one pass to the residual and shows how widely SWOT's errors spread near the coast, **[Statistics and Biases](https://tidemark.fyi/findings/statistics)** traces each large target bias to the gauge's own published level, or at Lindsey Brook to a gauge that reads the brook rather than the harbor, **[Jumps at Known Changes](https://tidemark.fyi/findings/jumps)** measures how far SWOT less the gauge moves across each switch in SWOT's processing and each sensor change, and **[The Tide at Each Gauge](https://tidemark.fyi/findings/tides)** checks the tide fit at the NOAA stations against the constants NOAA publishes and reads each gauge across a gap from its tide.
- **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** takes a reader from an empty directory through installing the toolchain, checking the machine, and saving the logins the data needs, and **[The Command Line](https://tidemark.fyi/reproduce/commands)** and **[The Tasks](https://tidemark.fyi/reproduce/tasks)** hold every subcommand and task.

[CONTRIBUTING.md](CONTRIBUTING.md) follows a change from setting up through picking up an issue, committing, opening a pull request, and publishing a release.

---

## 🐚 Attribution

*Tidemark* is written by Kaylee Faherty, Emma Morse, and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by [Professor Bogden](https://www.khoury.northeastern.edu/people/philip-bogden/). The Coastal Dynamics Lab at the Gulf of Maine Research Institute runs the low-cost gauge network with NERACOOS and publishes the water levels its gauges record.

<!-- tidemark-licenses -->

The licenses are MIT, OFL-1.1, [ODbL-1.0](https://opendatacommons.org/licenses/odbl/1-0/), [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/), ISC, BSD-3-Clause, and [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- Gauge water levels come from [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/disclaimers.html), [USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), [NERACOOS](https://data.neracoos.org/erddap/info/Hohonu_tide_Bath_ME/index.html), and [EC2015](https://adcirc.org/products/adcirc-tidal-databases/).
- Satellite heights come from [PO.DAAC](https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy) and [AVISO](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf).
- Datums, survey marks, and GNSS stations come from [NGS Data Explorer](https://www.usa.gov/government-copyright), [GEOID18](https://cdn.proj.org/us_noaa_README.txt), [VDatum](https://www.usa.gov/government-copyright), [HTDP](https://www.usa.gov/government-copyright), and [Nevada Geodetic Laboratory](https://geodesy.unr.edu/).
- Maps and relief come from [U.S. Census Bureau](https://www.usa.gov/government-copyright), [Statistics Canada](https://www.statcan.gc.ca/en/reference/licence), [OpenStreetMap](https://www.openstreetmap.org/copyright), [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), [ETOPO1](https://www.usa.gov/government-copyright), and [GMRT](https://www.gmrt.org/about/terms_of_use.php).

<!-- /tidemark-licenses -->

<div align="center">
<a href="https://tidemark.fyi/data/#credits"><picture>
<source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/seals/dark.svg">
<img src="https://raw.githubusercontent.com/nucapstone/tidemark/main/docs/assets/seals/light.svg" alt="The seals crediting AVISO, OpenStreetMap, GMRT, and Statistics Canada, each naming its creators and year over the top and its license along the bottom" width="608">
</picture></a>
</div>

Each data source's notice stands in full on **[Credits](https://tidemark.fyi/data/#credits)**, and the citation is in `CITATION.cff`.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
