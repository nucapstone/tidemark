# Plan

This plan covers how we reach the goal in [`proposal.md`](proposal.md), including the approach, who leads what, the weekly [releases](https://github.com/nucapstone/tidemark/releases), the risks, how the stakeholder is involved, and the website.

## Approach

Each time a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the satellite measures the height of the water *h* and the gauge measures its distance down to the water *d*. Once the two readings are matched in time and place and put on the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), they add up to the sensor's elevation *z*. A single pass is noisy, because every gauge on it shares the satellite's error, and that error has a known shape across the swath, with a tilt that dominates before correction and an offset next[^dibarboure2022][^ubelmann2024], as **[The Satellite’s Reading](https://tidemark.fyi/related-work/satellite)** describes. So we fit every gauge and every pass together as one linear model, *h* + *d* = *z* + *a* + *b* *x* + noise, in which:

- ***z*** is the gauge's sensor elevation, one for each gauge, and the number we are after
- ***a*** is the pass's offset, one for each pass
- ***b*** is the pass's tilt across the swath, one for each pass
- ***x*** is the gauge's distance across the swath, which the pass schedule already measures
- **The noise** is the rest of the swath error, 6 cm or less per part before correction, whose varying part averages down over the 51 to 213 passes each covered gauge has seen so far

Three things hold the fit together:

- **Anchors**: The NOAA stations and the USGS gauges, whose elevations an agency has already established, fix the overall level and pin down the offset and tilt of each pass they cross.
- **Shared gauges**: A gauge that two passes both cross carries those ties on to a pass no anchor crosses.
- **Constant errors**: An error that stays fixed at one gauge, such as one in its datum conversion, ends up in that gauge's elevation, as **[Taking the Sources Together](https://tidemark.fyi/related-work/errors#taking-the-sources-together)** explains.

We check the result in two steps, the second of which measures the accuracy a new gauge could expect:

1. **Against the anchors**: We compare SWOT's height with each anchor's water surface elevation at the time of each pass, to see whether the two agree well enough for the method to be worth pursuing, as published comparisons did along the US East and Gulf coasts and in the Severn Estuary[^fan2026][^lichtman2025].
2. **Against held-out surveys**: We hold out each surveyed gauge in turn, estimate its elevation from its own passes and every other gauge without using its survey, and compare the two. The spread of those differences is the accuracy a new gauge could expect, set against the **five centimeters** the survey protocol is designed to hold[^baranes2026].

Around those two steps:

- **Published levels first**: Where a gauge's published water level was computed from its surveyed elevation, SWOT's height minus that level equals the estimate minus the survey, so the second step can start before the distance readings arrive.
- **Alternatives**: The same held-out gauges test a per-gauge fit that down-weights outlying passes and a gradient-boosted model trained on each pass's conditions (*wave height, distance from the coast, and position across the swath*).
- **Uncertainty**: Every estimate comes with an uncertainty, which we check against the held-out surveys because a fit's own error bars can come out too narrow[^padmanabhan2008][^piecuch2017].
- **Reproducibility**: Every step runs from a fresh clone through one recorded analysis graph, as **[The Analysis Graph](https://tidemark.fyi/methods/graph)** describes.

## Prior Work

Solving for everything at once is an established idea. The Sloan Digital Sky Survey calibrated its camera by solving for every star and every night together from overlapping scans, then set the overall level with stars of known brightness[^padmanabhan2008]. With gauges in place of stars and passes in place of nights, it is the same problem. A model of 36 tide gauges along the northeast coast of North America, including Portland, Bar Harbor, and Eastport, also treats each gauge's datum offset as an unknown[^piecuch2017]. Closer to our data, a comparison of SWOT with NOAA gauges on NAVD 88 found each station off by an average amount of its own, from −37 to +25 cm[^fan2026], which is the per-gauge term our fit estimates. Altimetry has been used to catch jumps in the reference levels of established gauges[^ray2023], and we use it to set the level of a gauge that has none.

## Roles

Emma Morse is the team lead. Each of us leads the area our background suits best, with our full bios in [`bios.md`](bios.md), and we will revisit the split when we plan the second half.

### Emma Morse, Methods and Literature

- **Leads**: The literature review, with Kaylee, the estimation method, and reading the results
- **Work so far**: Led the literature review on [#1](https://github.com/nucapstone/tidemark/issues/1), adding the Lake Léman study of what an outlier filter is worth, and is bringing the Severn Estuary findings to **[Related Work](https://tidemark.fyi/related-work/)** in [#64](https://github.com/nucapstone/tidemark/issues/64) and a shared guide to SWOT's Level 3 corrections and quality flags in [#65](https://github.com/nucapstone/tidemark/issues/65)
- **Background**: Training in physics and computer science and years of professional data engineering, which suit the statistical modeling, the geodesy, and the data quality the estimate depends on

### James Parkington, Pipeline and Site

- **Leads**: The data pipeline, the analysis graph, the site, and the checks and weekly release in [`CONTRIBUTING.md`](../../.github/CONTRIBUTING.md)
- **Work so far**: Proposed the joint fit on [#1](https://github.com/nucapstone/tidemark/issues/1) and built the data fetches ([#49](https://github.com/nucapstone/tidemark/issues/49), [#50](https://github.com/nucapstone/tidemark/issues/50), [#81](https://github.com/nucapstone/tidemark/issues/81)), the station catalog ([#5](https://github.com/nucapstone/tidemark/issues/5)), the analysis graph and its run records ([#6](https://github.com/nucapstone/tidemark/issues/6), [#48](https://github.com/nucapstone/tidemark/issues/48)), the pass schedule and the network map ([#70](https://github.com/nucapstone/tidemark/issues/70), [#71](https://github.com/nucapstone/tidemark/issues/71)), and the site ([#3](https://github.com/nucapstone/tidemark/issues/3))
- **Background**: Years leading data platforms and machine learning in industry, which suit the infrastructure, the reproducibility, and the scale the project grows into as each cycle adds passes

### Kaylee Faherty, Reproducibility, Modeling, and Documents

- **Leads**: Reproducibility on every platform the project supports, and the team's documents
- **Contributes**: The literature review alongside Emma, and the estimation algorithm as it develops
- **Work so far**: Found the Windows problems in [#40](https://github.com/nucapstone/tidemark/issues/40) and [#42](https://github.com/nucapstone/tidemark/issues/42) that led to the **[On Windows](https://tidemark.fyi/reproduce/clone#on-windows)** setup guide, found the missing `jq` on a fresh WSL clone in [#96](https://github.com/nucapstone/tidemark/issues/96), and added the team's bios and project summary in [#97](https://github.com/nucapstone/tidemark/issues/97)
- **Background**: Training in chemical engineering and industrial R&D, alongside a master's in data science, which suit the measurement side of the comparison, the care a reproducible result takes, and the modeling

## Milestones

Each milestone ships as a release before the Thursday class, and its issues carry the [milestone](https://github.com/nucapstone/tidemark/milestones) of the same name.

| **Release** | **Date** | **Scope** | **Leads** | **Issues** |
|---|---|---|---|---|
| [0.1](https://github.com/nucapstone/tidemark/releases/tag/0.1.0) | Sep 24 | *The repository and its checks, the station catalog, the analysis graph and its run records, the literature review, and the site* | James, with Emma | [#1](https://github.com/nucapstone/tidemark/issues/1), [#3](https://github.com/nucapstone/tidemark/issues/3), [#5](https://github.com/nucapstone/tidemark/issues/5), [#6](https://github.com/nucapstone/tidemark/issues/6), [#48](https://github.com/nucapstone/tidemark/issues/48) |
| [0.2](https://github.com/nucapstone/tidemark/milestone/2) | Oct 1 | *Every gauge's full water level series, the SWOT passes near the gauges, the pass schedule, the network map, and the team's bios and project summary* | James, with Kaylee | [#49](https://github.com/nucapstone/tidemark/issues/49), [#50](https://github.com/nucapstone/tidemark/issues/50), [#70](https://github.com/nucapstone/tidemark/issues/70), [#71](https://github.com/nucapstone/tidemark/issues/71), [#81](https://github.com/nucapstone/tidemark/issues/81), [#97](https://github.com/nucapstone/tidemark/issues/97) |
| 0.3 | Oct 8 | *NOAA and USGS records for the anchors, one height per pass at each gauge, the SWOT product choice, the first matchup figure, the sources of each gauge's distance and survey, the literature review's findings, a SWOT data guide, and the proposal, plan, and EDA* | All three | [#64](https://github.com/nucapstone/tidemark/issues/64), [#65](https://github.com/nucapstone/tidemark/issues/65), [#69](https://github.com/nucapstone/tidemark/issues/69), [#72](https://github.com/nucapstone/tidemark/issues/72), [#74](https://github.com/nucapstone/tidemark/issues/74), [#95](https://github.com/nucapstone/tidemark/issues/95), [#96](https://github.com/nucapstone/tidemark/issues/96), [#108](https://github.com/nucapstone/tidemark/issues/108) |
| 0.4 | Oct 15 | *Both readings on NAVD 88 through GEOID18, a tide fitted to each gauge's own record, and the SWOT corrections we keep* | Emma, with James | Filed when the milestone opens |
| 0.5 | Oct 22 | *Each pass paired with the gauge reading at the same moment, and the first elevation estimates checked against the surveys beside the gradient-boosted alternative* | Emma, with James and Kaylee | Filed when the milestone opens |
| 0.6 | Oct 29 | *How much of the remaining difference comes from the satellite, the gauge, the survey, and the water moving between the two readings* | Emma, with Kaylee | Filed when the milestone opens |

## Timeline

Releases continue weekly through the semester, and the course dates line up with them as follows.

| **Date** | **Due** | **Release** |
|---|---|---|
| Oct 8 | *The first proposal, made up of the proposal, this plan, the EDA, and the literature review* | 0.3 |
| Oct 15 | *The repository's first version* | 0.4 |
| Oct 22 | *The first version's video presentation* | 0.5 |
| Oct 29 | *The second proposal, planning the second half from the first estimates, and peer review* | 0.6 |
| Nov 5 | *Our response to peer review* | That week's release |
| Nov 19 | *A check that the repository reproduces from a fresh clone* | That week's release |
| Nov 26 | *No class and no release* | None |
| Dec 10 | *The final presentation, the final report, and the reproducible repository and site* | The final release |

In the second half, we update the estimates each week as new passes come in and as the stakeholder's records arrive.

## Risks

| **Risk** | **Plan** |
|---|---|
| The gauges publish water levels, not the distance *d* | *Recover d for each Hohonu gauge from the elevation in use that its dashboard thresholds give, and ask the lab in [#74](https://github.com/nucapstone/tidemark/issues/74) for the raw readings and for the Greenstream gauges* |
| A sensor's elevation in use changed partway through its record | *Split the record at each change. Both Machias sensors changed after October 2024, when their elevations in use sat 12.5 cm above and 5.2 cm below today's, the kind of jump altimetry has found at established gauges[^ray2023]* |
| Few anchors can set the overall level | *NOAA removed Wells before SWOT's 21-day orbit began, Bar Harbor has no NAVD 88 tie, and no pass covers the three Kennebec USGS gauges. That leaves Eastport, Cutler, Portland, Seavey Island, and Camp Ellis, each with an uncertainty of its own* |
| The surveys arrive late | *Run the anchor check first, since the anchors' datums are public, and run the held-out test once the surveys arrive* |
| The seven Kennebec gauges sit in the gap beneath the satellite | *Only Fort Popham and Back River Bridge, near the river's mouth, have SWOT heights within the default 5 km `radius-m`, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** shows. Camp Ellis on the Saco is the only USGS anchor a pass covers* |
| The midcoast targets sit on the half of passes 313 and 548 that no anchor shares | *Boothbay Harbor, the Damariscotta River, Port Clyde, and the Apprenticeshop get each pass's level from across the gap beneath the satellite, so any difference in offset between the two halves stays in their estimates. The held-out test measures it wherever one of them is surveyed* |
| A gauge's own passes cannot pin down their offset and tilt | *Each pass's offset and tilt rest on the anchors it crosses, or on gauges it shares with passes that cross one. Gauges covered by a single pass number, listed in **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)**, have the fewest such ties* |
| Few good SWOT samples lie near a gauge | *Choose the SWOT product by its usable samples near each gauge in [#69](https://github.com/nucapstone/tidemark/issues/69), and revisit the 5 km radius in the pass reduction. Within 5 km, the product flags almost no `ssh_karin` height as good at any anchor, and quality flags removed most samples near the coast in the Severn Estuary[^lichtman2025]* |
| A gauge reads its dry bed at low tide | *Drop those readings from the tide fit and the pairs, as at Fore River, whose [dashboard page](https://dashboard.hohonu.io/station/hohonu-191) notes the sensor has no water beneath it at a spring low tide* |

## Stakeholder Involvement

- Dr. Baranes reviews and approves `proposal.md`, and we record her review on [#72](https://github.com/nucapstone/tidemark/issues/72).
- We are asking the Coastal Dynamics Lab in [#74](https://github.com/nucapstone/tidemark/issues/74) for what the public sources leave out: the gauges' distance readings, each sensor's elevation in use and when it changed, and the survey records.
- We set up each meeting, invite Professor Bogden to the first, and note in each check-in what changed in response to her feedback.
- She approves the site at [tidemark.fyi](https://tidemark.fyi/) as it stands, and any page reporting results from her network waits for her approval before it merges, since every merge to `main` publishes the site.

## Site Plans

- The site at [tidemark.fyi](https://tidemark.fyi/) is built from the repository's `docs/` folder with [VitePress](https://vitepress.dev/) and deployed through [GitHub Pages](https://docs.github.com/en/pages) on every merge to `main` that passes the checks in **[Before a Change Lands](https://tidemark.fyi/reproduce/gates)**. A Pages site is public even when the repository is private.
- **[Background](https://tidemark.fyi/background/)**, **[Sources](https://tidemark.fyi/sources/)**, **[Related Work](https://tidemark.fyi/related-work/)**, **[Methods](https://tidemark.fyi/methods/)**, **[Reference](https://tidemark.fyi/reference/)**, and **[Reproduce](https://tidemark.fyi/reproduce/)** each open with a summary page, and each analysis stage adds a findings page when its release lands.
- The front page will lead with the network map and, from 0.3, the first matchup figure. Every figure on the site is redrawn by a task from a fresh clone.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
