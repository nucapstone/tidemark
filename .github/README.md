<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.15+](https://img.shields.io/badge/3.15+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** checks the sea surface heights the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite measures along the Maine coast against the water surface elevations the coast's tide gauges record. The NOAA stations and the USGS gauges are its anchors, since an agency has already established the vertical reference of each. A low-cost gauge in the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate measures only the distance from its sensor down to the water, so its readings become elevations once a survey has set the sensor's own. *Tidemark* estimates that elevation for each low-cost gauge from the passes over it, judges each estimate against the gauge's own survey wherever it has one, and tests whether enough passes settle on an answer inside the **five centimeters** of vertical uncertainty the network's survey protocol is designed to stay under[^baranes2026]. **[Background](https://tidemark.fyi/background/)** sets out the rest.

![Every gauge on the Maine coast, ringed once for each pass whose swath covers it, beneath the satellite flying along the cycle’s days, each pass’s two half swaths unrolled along the track as light over the water alone, over tinted steps of depth and height, a line running from each pass’s pin to each gauge it covers and going on to draw that gauge’s ring](../docs/assets/reel.gif)

---

## 🗺️ The Site

Each page of the [site](https://tidemark.fyi/) answers the question beside it, in the order the site lists them.

| **Page** | **What It Answers** |
|---|---|
| **[Background](https://tidemark.fyi/background/)** | *Why a gauge's reading is unusable until its sensor has been surveyed, and what a satellite could change* |
| **[The Unsurveyed Gauge](https://tidemark.fyi/background/network)** | *How far Maine's flood forecasts reach, how a survey sets a gauge's sensor elevation, and how a height from orbit could stand in for it* |
| **[Data](https://tidemark.fyi/data/)** | *Where each kind of data the comparison reads comes from, how the project fetches and keeps it, and what each column it keeps holds* |
| **[Inside the Station Catalog](https://tidemark.fyi/data/stations)** | *Which gauges the comparison reads, where each sits, which it holds as anchors and which as targets, and how the table is rebuilt* |
| **[The Gauge Series](https://tidemark.fyi/data/series)** | *Which service publishes each gauge's water levels, what a reading's flags say, and how the fetch keeps each series* |
| **[The Satellite Passes](https://tidemark.fyi/data/swot)** | *Which SWOT passes and products the project keeps, how the fetch reaches each, and what the samples table holds* |
| **[The Service Records](https://tidemark.fyi/data/records)** | *Which record each public service answers in, for a reader adding a source* |
| **[Studies](https://tidemark.fyi/studies/)** | *How other teams have measured and worked around each place an error can enter the comparison* |
| **[The Four Error Sources](https://tidemark.fyi/studies/errors)** | *Where an error can enter the comparison, and how the four places add up* |
| **[The Gauge's Reading](https://tidemark.fyi/studies/gauge)** | *What a tide gauge itself gets wrong, how large that error measures, and how other teams work around it* |
| **[The Satellite's Reading](https://tidemark.fyi/studies/satellite)** | *What a SWOT height carries from the spacecraft before it reaches a gauge, how large that error measures, and how other teams work around it* |
| **[The Sensor's Height](https://tidemark.fyi/studies/height)** | *How far the elevation a sensor was installed at can be off, how large that error measures, and how other teams work around it* |
| **[The Moving Water](https://tidemark.fyi/studies/water)** | *How the water moves between the two readings, how large that error measures, and how other teams work around it* |
| **[Methods](https://tidemark.fyi/methods/)** | *What the project computes from the data, the pass schedule included, and why each step is built the way it is* |
| **[Comparing the Two Elevations](https://tidemark.fyi/methods/comparison)** | *How a pass's water surface elevation is set against a gauge's, what the residual between them is made of, and which statistics summarize each gauge's residuals* |
| **[The Analysis Graph](https://tidemark.fyi/methods/graph)** | *How a step is declared, which gauges the first steps hold as anchors and as targets, and how a run is set, recorded, and checked* |
| **[From Samples to One Height](https://tidemark.fyi/methods/heights)** | *Which samples around a gauge count toward a pass, which level of product it reads, and how it reduces to one height on NAVD 88 beside its uncertainty* |
| **[SWOT Against the Gauges](https://tidemark.fyi/methods/residuals)** | *How each pass pairs with a gauge's level, which readings each screen removes, and how far SWOT's heights fall from each gauge's* |
| **[The Pass Schedule](https://tidemark.fyi/methods/schedule)** | *Which passes cover each gauge, how often and how far across the swath, and which of the looks due the fetched passes hold* |
| **[Findings](https://tidemark.fyi/findings/)** | *How far SWOT sits from each gauge on NAVD 88, how widely its errors spread, and where the level a gauge publishes sets its residuals far from zero* |
| **[Offsets and Spreads](https://tidemark.fyi/findings/offsets)** | *Every gauge's offset beside the bias SWOT shows at the anchors, one gauge and one pass traced from the satellite to the residual, and the spread of SWOT's errors under each condition* |
| **[Statistics and Biases](https://tidemark.fyi/findings/statistics)** | *Each gauge's statistics, and the four large target biases traced to each gauge's published level* |
| **[Reproduce](https://tidemark.fyi/reproduce/)** | *How a reader gets from an empty directory to a machine that fetches the data and runs the comparison, and what a change passes before it reaches the main branch* |
| **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** | *How to install the toolchain, check the machine, and save the logins the data needs* |
| **[The Command Line](https://tidemark.fyi/reproduce/commands)** | *What each `tidemark` subcommand does and what each of its options accepts* |
| **[The Tasks](https://tidemark.fyi/reproduce/tasks)** | *What each `mise` task runs, the alias it answers to, and what each group of tasks is for* |
| **[Before a Change Lands](https://tidemark.fyi/reproduce/gates)** | *What a change passes before it reaches the main branch, and which totals each run publishes* |
| **[The Sandbox](https://tidemark.fyi/reproduce/sandbox/)** | *Which visuals on the site read data, what each one reads, and how a release's replay rebuilds and compares them* |
| **[Identity](https://tidemark.fyi/identity/)** | *Which colors, faces, and marks the site and its charts set, and where each one belongs* |
| **[The Kit](https://tidemark.fyi/identity/kit)** | *Which pieces every widget on the site is built from, and when to reach for each* |

[CONTRIBUTING.md](CONTRIBUTING.md) follows a change from setting up through picking up an issue, committing, opening a pull request, and the weekly release.

---

## 🐚 Attribution

*Tidemark* is written by Kaylee Faherty, Emma Morse, and James Parkington as a DS5500 capstone at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), advised by [Professor Bogden](https://www.khoury.northeastern.edu/people/philip-bogden/). The Coastal Dynamics Lab at the Gulf of Maine Research Institute runs the low-cost gauge network with NERACOOS and publishes the water levels its gauges record.

<!-- tidemark-licenses -->

The licenses are MIT, OFL-1.1, [ODbL-1.0](https://opendatacommons.org/licenses/odbl/1-0/), [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/), ISC, BSD-3-Clause, and [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- Gauge water levels come from [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/disclaimers.html), [USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), and [NERACOOS](https://data.neracoos.org/erddap/info/Hohonu_tide_Bath_ME/index.html).
- Satellite heights come from [PO.DAAC](https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy) and [AVISO](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf).
- Datums, survey marks, and GNSS stations come from [NGS Data Explorer](https://www.usa.gov/government-copyright), [GEOID18](https://cdn.proj.org/us_noaa_README.txt), [VDatum](https://www.usa.gov/government-copyright), [HTDP](https://www.usa.gov/government-copyright), and [Nevada Geodetic Laboratory](https://geodesy.unr.edu/).
- Maps and relief come from [U.S. Census Bureau](https://www.usa.gov/government-copyright), [Statistics Canada](https://www.statcan.gc.ca/en/reference/licence), [OpenStreetMap](https://www.openstreetmap.org/copyright), [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), [ETOPO1](https://www.usa.gov/government-copyright), and [GMRT](https://www.gmrt.org/about/terms_of_use.php).

<!-- /tidemark-licenses -->

Each data source's notice stands in full on **[Credits](https://tidemark.fyi/data/#credits)**, and the citation is in `CITATION.cff`.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
