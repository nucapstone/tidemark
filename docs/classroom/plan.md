# Plan

This plan covers how we reach the goal in [`proposal.md`](proposal.md), including the approach, who leads what, the weekly [releases](https://github.com/nucapstone/tidemark/releases), the risks, how the stakeholder is involved, and the website.

## Approach

Each time a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the satellite measures the height of the water, *h*, and the gauge measures its distance down to the water, *d*. Once the two readings are matched in time and place, and put on the same vertical datum, the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), they add up to the sensor's elevation, *z*. A single pass is noisy, though, because every gauge on that pass shares the satellite's error. That error follows a known pattern across the swath, the strip of water the satellite measures on each pass, and it is mostly a tilt and an offset[^dibarboure2022][^ubelmann2024], as **[The Satellite’s Reading](https://tidemark.fyi/related-work/satellite)** describes. So, rather than estimate each gauge on its own, we fit every gauge and every pass together in one linear model:

$$
h + d = z + a + b\,x + \varepsilon
$$

- $z$ is the gauge's sensor elevation, one for each gauge, and the number we are after
- $a$ and $b$ are the offset and the tilt of each pass
- $x$ is how far across the swath the gauge sits
- $\varepsilon$ is everything else, including the smaller parts of the satellite's error, each 6 cm or less before correction, and the part of it that changes from pass to pass averages down over the 51 to 213 passes each covered gauge has seen so far

The NOAA stations and the USGS gauges, whose elevations an agency has already established, act as anchors. They fix the overall level and pin down the offset and the tilt of every pass that crosses one, and a gauge that two passes both cross carries that information on to a pass that misses every anchor. An error that stays fixed at a single gauge, such as a mistake in converting its readings to NAVD 88, ends up in that gauge's elevation, as **[Taking the Sources Together](https://tidemark.fyi/related-work/errors#taking-the-sources-together)** explains.

We then check the result in two steps:

1. **Against the anchors**: We compare SWOT's height with each anchor's water surface elevation at the time of each pass, to see whether the two agree well enough for the method to be worth pursuing, as published comparisons did along the US East and Gulf coasts and in the Severn Estuary[^fan2026][^lichtman2025].
2. **Against surveys we set aside**: We set aside each surveyed gauge in turn, estimate its elevation from its own passes and every other gauge without using its survey, and compare the two. The spread of those differences is the accuracy a new gauge could expect, which we compare with the **five centimeters** the survey protocol is designed to hold[^baranes2026].

The second step can start early. Wherever a gauge's published water level was computed from its surveyed elevation, SWOT's height minus that level equals the estimate minus the survey, so we can run the step on published levels before the distance readings arrive. On the same gauges, we also test two alternatives, a fit of each gauge on its own that gives outlying passes less weight, and a gradient-boosted model, a common machine-learning method, trained on each pass's conditions (*wave height, distance from the coast, and position across the swath*). Every estimate comes with an uncertainty, which we check against the surveys we set aside, because a model's own error bars can come out too narrow[^padmanabhan2008][^piecuch2017]. Every step runs from a fresh clone through one recorded analysis graph, as **[The Analysis Graph](https://tidemark.fyi/methods/graph)** describes.

## Prior Work

The Sloan Digital Sky Survey faced the same problem with its camera. It solved for every star and every night together from overlapping scans, then set the overall level with stars of known brightness[^padmanabhan2008], which is our problem with gauges in place of stars and passes in place of nights. A model of 36 tide gauges along the northeast coast of North America, including Portland, Bar Harbor, and Eastport, also treats the offset of each gauge's reference level as an unknown[^piecuch2017]. Closer to our data, a comparison of SWOT with NOAA gauges on NAVD 88 found each station off by an average amount of its own, from −37 to +25 cm[^fan2026], which is the per-gauge term our model estimates. Satellite altimetry has also caught jumps in the reference levels of established gauges[^ray2023], and we use it to set the level of a gauge that has none.

## Roles

Emma Morse is the team lead. Each of us leads the area our background suits best, with our full bios in [`bios.md`](bios.md), and we will revisit the split when we plan the second half.

### Emma Morse, Methods and Literature

- **Leads**: The estimation method, the literature review, which she shares with Kaylee, and reading the results
- **Work so far**: Led the literature review on [#1](https://github.com/nucapstone/tidemark/issues/1), adding the Lake Léman study of what an outlier filter is worth, and is bringing the Severn Estuary findings to **[Related Work](https://tidemark.fyi/related-work/)** in [#64](https://github.com/nucapstone/tidemark/issues/64) and a shared guide to SWOT's Level 3 corrections and quality flags in [#65](https://github.com/nucapstone/tidemark/issues/65)
- **Background**: Training in physics and computer science, and years of professional data engineering, which suit the statistical modeling, the vertical datums, and the data quality the estimate depends on

### James Parkington, Pipeline and Site

- **Leads**: The data pipeline, the analysis graph, the site, and the checks and weekly release in [`CONTRIBUTING.md`](../../.github/CONTRIBUTING.md)
- **Work so far**: Proposed the joint model on [#1](https://github.com/nucapstone/tidemark/issues/1) and built the data fetches ([#49](https://github.com/nucapstone/tidemark/issues/49), [#50](https://github.com/nucapstone/tidemark/issues/50), [#81](https://github.com/nucapstone/tidemark/issues/81), [#95](https://github.com/nucapstone/tidemark/issues/95)), the station catalog ([#5](https://github.com/nucapstone/tidemark/issues/5)), the analysis graph and its run records ([#6](https://github.com/nucapstone/tidemark/issues/6), [#48](https://github.com/nucapstone/tidemark/issues/48)), the pass schedule and the network map ([#70](https://github.com/nucapstone/tidemark/issues/70), [#71](https://github.com/nucapstone/tidemark/issues/71)), and the site ([#3](https://github.com/nucapstone/tidemark/issues/3))
- **Background**: Years leading data platforms and machine learning in industry, which suit the infrastructure, the reproducibility, and the scale the project grows into as each cycle adds passes

### Kaylee Faherty, Reproducibility, Modeling, and Documents

- **Leads**: Making sure every release runs from a fresh clone on every platform we support, and the team's documents
- **Contributes**: The literature review alongside Emma, and the estimation algorithm as it develops
- **Work so far**: Found the Windows problems in [#40](https://github.com/nucapstone/tidemark/issues/40) and [#42](https://github.com/nucapstone/tidemark/issues/42) that led to the **[On Windows](https://tidemark.fyi/reproduce/clone#on-windows)** setup guide, found the missing `jq` on a fresh WSL clone in [#96](https://github.com/nucapstone/tidemark/issues/96), and added the team's bios and project summary in [#97](https://github.com/nucapstone/tidemark/issues/97)
- **Background**: Training in chemical engineering and industrial R&D, alongside a master's in data science, which suit the measurement side of the comparison, the care a reproducible result takes, and the modeling

## Milestones

Each milestone ships as a release before the Thursday class, and every open issue sits in the one open [milestone](https://github.com/nucapstone/tidemark/milestones), moving to the next on each release day until a release ships it.

| **Release** | **Date** | **Scope** | **Leads** | **Issues** |
|---|---|---|---|---|
| [0.1](https://github.com/nucapstone/tidemark/releases/tag/0.1.0) | Sep 24 | *The repository and its checks, the station catalog, the analysis graph and its run records, the literature review, and the site* | James, with Emma | [Milestone 0.1](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.1) |
| [0.2](https://github.com/nucapstone/tidemark/releases/tag/0.2.0) | Oct 1 | *Every gauge's full water level series, the SWOT passes near the gauges, the pass schedule, the network map, and the team's bios and project summary* | James, with Kaylee | [Milestone 0.2](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.2) |
| [0.3](https://github.com/nucapstone/tidemark/releases/tag/0.3.0) | Oct 8 | *NOAA and USGS records for the anchors, one height per pass at each gauge, the SWOT product choice, the first figure comparing SWOT with the gauges, the sources of each gauge's distance and survey, the literature review's findings, a SWOT data guide, and the proposal, plan, and EDA* | All three | [Milestone 0.3](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.3) |
| [0.4](https://github.com/nucapstone/tidemark/releases/tag/0.4.0) | Oct 15 | *Both readings on NAVD 88, through NOAA's GEOID18 model, a tide fitted to each gauge's own record, and the SWOT corrections we keep* | Emma, with James | [Milestone 0.4](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.4) |
| [0.5](https://github.com/nucapstone/tidemark/releases/tag/0.5.0) | Oct 22 | *Each pass paired with the gauge reading at the same moment, and the first elevation estimates checked against the surveys, alongside the gradient-boosted alternative* | Emma, with James and Kaylee | [Milestone 0.5](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.5) |
| [0.6](https://github.com/nucapstone/tidemark/releases/tag/0.6.0) | Oct 29 | *How much of the remaining difference comes from the satellite, the gauge, the survey, and the water moving between the two readings* | Emma, with Kaylee | [Milestone 0.6](https://github.com/nucapstone/tidemark/issues?q=milestone%3A0.6) |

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
| The gauges publish water levels, not the distance *d* | *Compare SWOT's height with each gauge's published level, which needs no d, since $h - (z - d) = (h + d) - z$ is the estimate less the survey, as the lab's answers recorded on [#74](https://github.com/nucapstone/tidemark/issues/74) settle* |
| The sensor elevation the network uses changed partway through a record | *Read each record whole, since the lab's answers recorded on [#74](https://github.com/nucapstone/tidemark/issues/74) say re-levelings, moves, and replacements "have all been accounted for" in the levels the NERACOOS ERDDAP, NOAA, and USGS publish, and match any jump in the difference between SWOT's height and a gauge's published level to the dates its sensor elevation changed. At Machias, both sensors were raised about a meter between 2024-09-27 and 2024-10-02, the ultrasonic's elevation rising from 13.52 ft (4.121 m) to 16.93 ft (5.160 m) above NAVD 88, where it has stayed, and the radar's from 13.82 ft (4.212 m) to 17.26 ft (5.261 m), with a replacement sensor at 16.69 ft (5.087 m) since 2025-10-20. The published levels show no step at either change, shifting less than 2 cm against Cutler (8411060) over the 14 days either side of the first and less than 1 cm between the two sensors across the second, but more than 3,000 readings from each sensor carry a good flag from 2024-09-27 to 2024-10-01, while neither sensor was over the water, so the analysis screens that window. Replacing a sensor is the kind of equipment change behind the jumps satellite altimetry has found in the reference levels of established gauges[^ray2023]. The elevations and their dates come from the installation history the [Hohonu dashboard](https://dashboard.hohonu.io/)'s own backend serves, rather than the [API](https://hohonu.readme.io/reference/viewwaterlevel) Hohonu documents* |
| Few anchors can set the overall level | *NOAA removed Wells before SWOT's 21-day orbit began, Bar Harbor has no NAVD 88 tie, and no pass covers the three USGS gauges on the Kennebec. That leaves Eastport, Cutler, Portland, Seavey Island, and Camp Ellis, each with an uncertainty of its own* |
| The surveys arrive late | *Run the anchor check first, since the anchors' datums are public, and run the survey check once the surveys arrive* |
| The seven Kennebec gauges sit in the gap beneath the satellite | *Only Fort Popham and Back River Bridge, near the river's mouth, have SWOT heights within the default 5 km search radius, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** shows, and Camp Ellis, on the Saco, is the only USGS anchor a pass covers* |
| The midcoast gauges sit on the half of passes 313 and 548 that no anchor shares | *Boothbay Harbor, the Damariscotta River, Port Clyde, and the Apprenticeshop take each pass's level from the other half of the swath, so any difference in offset between the two halves stays in their estimates, and the survey check measures it wherever one of them is surveyed* |
| A gauge's own passes cannot pin down their offset and tilt | *Each pass's offset and tilt rest on the anchors it crosses, or on gauges it shares with passes that cross one, so the gauges a single pass number covers, listed in **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)**, have the fewest such ties* |
| Few good SWOT samples lie near a gauge | *Choose the SWOT product by how many usable samples it has near each gauge, in [#69](https://github.com/nucapstone/tidemark/issues/69), and revisit the 5 km radius when each pass is reduced to one height. Within 5 km, almost none of the product's standard heights are flagged good at any anchor, and in the Severn Estuary, quality flags removed most samples near the coast[^lichtman2025]* |
| A gauge reads its dry bed at low tide | *Drop those readings from the tide fit and from the pairs, as at Fore River, whose [dashboard page](https://dashboard.hohonu.io/station/hohonu-191) notes the sensor has no water beneath it at a spring low tide* |

## Stakeholder Involvement

- Dr. Baranes reviews and approves `proposal.md`, and we record her review on [#72](https://github.com/nucapstone/tidemark/issues/72).
- The Coastal Dynamics Lab answered the questions in [#74](https://github.com/nucapstone/tidemark/issues/74): the comparison needs no distance readings, each gauge's published level already carries every change of its sensor elevation, and every one of the lab's gauges has been surveyed, with the records available if needed.
- We set up each meeting, invite Professor Bogden to the first, and note in each check-in what changed in response to her feedback.
- She approves the site at [tidemark.fyi](https://tidemark.fyi/) as it stands, and any page reporting results from her network waits for her approval before it merges, since every merge to `main` publishes the site.

## Site Plans

- The site at [tidemark.fyi](https://tidemark.fyi/) is built from the repository's `docs/` folder with [VitePress](https://vitepress.dev/) and deployed through [GitHub Pages](https://docs.github.com/en/pages) on every merge to `main` that passes the checks in **[Before a Change Lands](https://tidemark.fyi/reproduce/gates)**. A Pages site is public even when the repository is private.
- **[Background](https://tidemark.fyi/background/)**, **[Sources](https://tidemark.fyi/sources/)**, **[Related Work](https://tidemark.fyi/related-work/)**, **[Methods](https://tidemark.fyi/methods/)**, **[Reference](https://tidemark.fyi/reference/)**, and **[Reproduce](https://tidemark.fyi/reproduce/)** each open with a summary page, and each analysis stage adds a findings page when its release lands.
- The front page will lead with the network map and, from 0.3, the first figure comparing SWOT with the gauges. Every figure on the site is redrawn by a task from a fresh clone.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
