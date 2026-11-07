<div align="center">
<img src="../docs/assets/title.svg" alt="tidemark" width="640">

[![Python](../docs/assets/badges/python.svg)![3.15+](https://img.shields.io/badge/3.15+-5069ad?style=for-the-badge)](https://www.python.org/)
[![Coverage](../docs/assets/badges/coverage.svg)![percent](https://img.shields.io/badge/dynamic/json?url=https://tidemark.fyi/coverage.json&query=%24&suffix=%25&style=for-the-badge&label=&color=5069ad)](https://github.com/nucapstone/tidemark/actions/workflows/pages.yml?query=branch%3Amain)
[![Docs](../docs/assets/badges/docs.svg)![Docs](https://img.shields.io/badge/Docs-5069ad?style=for-the-badge)](https://tidemark.fyi/)

</div>

---

## 🌊 About

***Tidemark*** checks the sea surface heights the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite measures along the Maine coast against the water surface elevations the coast's tide gauges record. The NOAA stations and the USGS gauges are its anchors, since an agency has already established the vertical reference of each. A low-cost gauge in the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate measures only the distance from its sensor down to the water, so its readings become elevations once a survey has set the sensor's own. *Tidemark* estimates that elevation for each low-cost gauge from the passes over it, judges each estimate against the gauge's own survey wherever it has one, and tests whether enough passes settle on an answer inside the **five centimeters** of vertical uncertainty the network's survey protocol is designed to stay under[^baranes2026]. **[Background](https://tidemark.fyi/background/)** sets out the rest.

![Every gauge on the Maine coast, ringed once for each pass whose swath covers it, beneath the satellite flying along the cycle’s days, each pass’s two half swaths unrolled along the track as light over the water alone, over tinted steps of depth and height, each gauge taking its ring as the pass covers it](../docs/assets/reel.gif)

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
| **[The Analysis Graph](https://tidemark.fyi/methods/graph)** | *How a step is declared, which gauges the first steps hold as anchors and as targets, and how a run is set, recorded, and checked* |
| **[From Samples to One Height](https://tidemark.fyi/methods/heights)** | *Which samples around a gauge count toward a pass, which level of product it reads, and how it reduces to one height on NAVD 88 beside its uncertainty* |
| **[The Pass Schedule](https://tidemark.fyi/methods/schedule)** | *Which passes cover each gauge, how often and how far across the swath, and which of the looks due the fetched passes hold* |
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

SWOT data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency, and distributed through the [Physical Oceanography Distributed Active Archive Center](https://podaac.jpl.nasa.gov/). The SWOT Level 3 Unsmoothed product (*[doi:10.24400/527896/A01-2024.003](https://doi.org/10.24400/527896/A01-2024.003)*) is produced by AVISO and licensed by CNES under the [AVISO License](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf), and the subsets each weekly release carries, like the figures and statistics *Tidemark* computes from it, modify it, each tar crediting it as the license asks, with no endorsement by CNES or AVISO implied. Tide gauge series come from the GMRI and NERACOOS coastal flood forecasting network and the Brown University gauges the NERACOOS ERDDAP also serves, from the U.S. Geological Survey's [Water Data API](https://api.waterdata.usgs.gov/), and from NOAA's [Center for Operational Oceanographic Products and Services](https://tidesandcurrents.noaa.gov/). Geoid heights come from the National Geodetic Survey's [GEOID18](https://geodesy.noaa.gov/GEOID/GEOID18/) model as PROJ serves it, and each gauge's land motion from the GNSS station velocities the [Nevada Geodetic Laboratory](https://geodesy.unr.edu/) publishes (*Blewitt, Hammond, and Kreemer 2018, [doi:10.1029/2018EO104623](https://doi.org/10.1029/2018EO104623)*). The coastline every map on the site draws comes from the U.S. Census Bureau's and Statistics Canada's cartographic boundary files, and the land beyond the Gulf of Maine on the card each visual's own address unfurls as from [Natural Earth](https://www.naturalearthdata.com/), which is in the public domain, and the gulf's depth contours on one of them from NOAA's ETOPO1 global relief model (*Amante and Eakins 2009, NOAA Technical Memorandum NESDIS NGDC-24, [doi:10.7289/V5C8276M](https://doi.org/10.7289/V5C8276M)*). The coastline each sample's distance to the coast is measured from is © OpenStreetMap contributors, derived by osmdata.openstreetmap.de and available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The cut of it each release carries, the distance to the coast each sample of the example pass holds, which the package and the site ship, and the distance to the coast each Level 3 part a release carries holds are offered under that same license rather than under the MIT License, as its share-alike terms set out, and a table a run derives from the coastline takes the same terms wherever it is shared, the samples table for its `coastline_distance` column and the `coasts` table whole, every value of which is computed from those distances. We read the distances as a derivative database in the license's terms, because each one is measured against the whole cut, which holds far more than the **100** coastline features the OpenStreetMap Foundation's [Substantial Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Substantial_-_Guideline) counts as insubstantial. Each is kept as data to extract rather than as a map or an image, which the Foundation's [Produced Work Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) sets apart as a produced work. The SWOT values beside them hold no OpenStreetMap data, so under the Foundation's [Collective Database Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline) the table is a collective database and the share-alike terms reach the distances alone. The steps of depth and height beneath the network's drawing are traced from the [Global Multi-Resolution Topography Synthesis](https://www.gmrt.org/) (*Ryan et al. 2009, [doi:10.1029/2008GC002332](https://doi.org/10.1029/2008GC002332)*), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), which *Tidemark* modified by tracing those steps as lines. The code is released under the MIT License in `LICENSE.md`, the faces the site's preview cards and the title are set in ship under the SIL Open Font License each one carries beside it in `src/tidemark/identity/fonts/`, the Open Database License's text ships beside the example pass in `src/tidemark/swot/ODbL.txt`, and `CITATION.cff` carries the citation.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
