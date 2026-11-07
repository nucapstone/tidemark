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

`licenses.toml` at the repository's root declares each license and each source's terms, and `CITATION.cff` carries the citation.

<!-- tidemark-licenses -->

- The **MIT License** covers the code, the site, the tables the package computes, and the code and the icons the site's bundle carries from each package `licenses.toml` lists under it, each under its own copyright line, its terms in `LICENSE.md`
- The **SIL Open Font License 1.1** covers the faces the package draws the site's preview cards and its title from, the web fonts the site bundles from each family's Fontsource package, and the math faces the site bundles from `katex`, its terms in `src/tidemark/identity/fonts/*/OFL.txt`
- The **Open Database License 1.0** covers the cut of the OpenStreetMap coastline each release carries and each sample's distance to the coast in the example pass, its terms in `src/tidemark/swot/ODbL.txt` and <https://opendatacommons.org/licenses/odbl/1-0/>
- The **Creative Commons Attribution 4.0 International** covers the steps of depth and height traced from GMRT beneath the front page's network, its terms in <https://creativecommons.org/licenses/by/4.0/>
- The **ISC License** covers the code and the icons the site's bundle carries from each package `licenses.toml` lists under it, its terms in `docs/public/licenses/isc.txt`
- The **BSD 3-Clause License** covers the code the site's bundle carries from each package `licenses.toml` lists under it, its terms in `docs/public/licenses/bsd-3-clause.txt`
- The **Creative Commons Zero 1.0 Universal** covers the glyphs the front page draws from the package `licenses.toml` lists under it, its terms in <https://creativecommons.org/publicdomain/zero/1.0/>
- **SWOT Level 3 at AVISO**: The product is produced by AVISO/DUACS and licensed by CNES under the AVISO License, and nothing here implies that CNES or AVISO endorses Tidemark. "The SWOT L3_LR_SSH product, derived from the L2 SWOT KaRIn low rate ocean data products (NASA/JPL and CNES), is produced and made freely available by AVISO and DUACS teams as part of the DESMOS Science Team project." CNES licenses the product under the AVISO License, <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf>, and Tidemark modified it, keeping only the lines and the pixels of each pass within reach of a gauge and the variables its tables read. Terms: <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf>.
- **Nevada Geodetic Laboratory**: The table is produced by the Nevada Geodetic Laboratory (NGL) at the University of Nevada, Reno, from the GNSS stations whose data it processes. Terms: <https://geodesy.unr.edu/>.
- **U.S. Census Bureau's cartographic boundary files**: The U.S. Census Bureau publishes the states' boundaries, simplified for display at 1:500,000 and clipped to the shoreline. Terms: <https://www.usa.gov/government-copyright>.
- **NOAA CO-OPS**: The data are NOAA's, produced by the National Ocean Service's Center for Operational Oceanographic Products and Services (CO-OPS). Terms: <https://tidesandcurrents.noaa.gov/disclaimers.html>.
- **NERACOOS ERDDAP**: Each dataset names the Gulf of Maine Research Institute (GMRI) or Brown University as its institution and declares the license quoted below on its own page, as the Bath gauge's dataset does, and NERACOOS serves them through its ERDDAP. These research findings were informed in part by data provided by the Northeastern Regional Association of Coastal Ocean Observing Systems (NERACOOS) and accessed through NERACOOS's ERDDAP. NERACOOS is a component of the U.S. Integrated Ocean Observing System. Terms: <https://data.neracoos.org/erddap/info/Hohonu_tide_Bath_ME/index.html>.
- **Hohonu dashboard**: Hohonu's dashboard names whether each gauge measures by ultrasound or by radar, and gives each gauge's flood thresholds.
- **Natural Earth**: Natural Earth publishes the land, the minor islands, and the lakes the site's cards draw beyond the Gulf of Maine. Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com. In the public domain. Terms: <https://www.naturalearthdata.com/about/terms-of-use/>.
- **NOAA's ETOPO1**: NOAA's National Geophysical Data Center produced the model, which its National Centers for Environmental Information publish. Amante, C. and B.W. Eakins, 2009. ETOPO1 1 Arc-Minute Global Relief Model: Procedures, Data Sources and Analysis. NOAA Technical Memorandum NESDIS NGDC-24. National Geophysical Data Center, NOAA. doi:10.7289/V5C8276M. Terms: <https://www.usa.gov/government-copyright>.
- **GEOID18 at PROJ's CDN**: GEOID18 is produced by NOAA's National Geodetic Survey (NGS), which publishes it at <https://geodesy.noaa.gov/GEOID/GEOID18/>, and the PROJ project serves it converted to GeoTIFF. Terms: <https://cdn.proj.org/us_noaa_README.txt>.
- **NGS's HTDP**: NOAA's National Geodetic Survey publishes the tool and the velocity model it moves a position through, which the heights page compares against without shipping any of its output. Terms: <https://www.usa.gov/government-copyright>.
- **NGS Data Explorer**: NOAA's National Geodetic Survey serves each survey mark's datasheet through its Data Explorer API. Terms: <https://www.usa.gov/government-copyright>.
- **VDatum**: NOAA's National Ocean Service publishes VDatum, whose web service gives each conversion beside its uncertainty. The conversions between vertical datums obtained through the use of original VDatum originate with NOAA/NOS. Terms: <https://www.usa.gov/government-copyright>.
- **OpenStreetMap coastline**: The coastline is derived by osmdata.openstreetmap.de, through osmcoastline, from the ways OpenStreetMap's contributors tag `natural=coastline`. © OpenStreetMap contributors, available under the Open Database License (ODbL), <https://opendatacommons.org/licenses/odbl/1-0/>. The cut of the coastline each release carries and the distance to the coast each sample of the example pass holds, which the package and the site ship, are derived from it, so Tidemark offers them under the same license, as its share-alike terms set out, and a table a run derives from the coastline takes the same terms wherever it is shared, the samples table for its coastline_distance column and the coasts table whole, every value of which is computed from those distances. `mise run data:fetch:coast` makes the cut. Terms: <https://www.openstreetmap.org/copyright>.
- **GMRT**: The Global Multi-Resolution Topography Synthesis is hosted at the Lamont-Doherty Earth Observatory of Columbia University. Depths and heights from the Global Multi-Resolution Topography Synthesis (GMRT), <https://www.gmrt.org/>, described by Ryan et al. in Geochemistry, Geophysics, Geosystems 10(3), Q03014, and licensed under CC BY 4.0, <https://creativecommons.org/licenses/by/4.0/>. Tidemark modified them, tracing closed steps of depth and height from the grid as lines. Terms: <https://www.gmrt.org/about/terms_of_use.php>.
- **Statistics Canada's cartographic boundary file**: Statistics Canada publishes the provinces' boundaries as of the census's geographic reference date. Adapted from Statistics Canada, Provinces/Territories, Cartographic Boundary File, 2021 Census, January 1, 2021. This does not constitute an endorsement by Statistics Canada of this product. Terms: <https://www.statcan.gc.ca/en/reference/licence>.
- **SWOT Level 2 at PO.DAAC**: SWOT's data are produced by NASA, CNES, the Canadian Space Agency, and the UK Space Agency, and distributed through NASA's Physical Oceanography Distributed Active Archive Center (PO.DAAC). Terms: <https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy>.
- **USGS Water Data API**: The data are produced by the U.S. Geological Survey (USGS), whose provisional data statement at <https://waterdata.usgs.gov/provisional-data-statement/> opens: "This information is preliminary or provisional and is subject to revision." Credit: U.S. Geological Survey. Terms: <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits>.

<!-- /tidemark-licenses -->

We read the distances as a derivative database in the license's terms, because each one is measured against the whole cut, which holds far more than the **100** coastline features the OpenStreetMap Foundation's [Substantial Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Substantial_-_Guideline) counts as insubstantial. Each is kept as data to extract rather than as a map or an image, which the Foundation's [Produced Work Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) sets apart as a produced work. The SWOT values beside them hold no OpenStreetMap data, so under the Foundation's [Collective Database Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline) the table is a collective database and the share-alike terms reach the distances alone.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
