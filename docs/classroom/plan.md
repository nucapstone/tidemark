# Plan

This plan sets out how *Tidemark* reaches the goal that [`proposal.md`](proposal.md) states, covering the approach, who leads each part, the weekly [releases](https://github.com/nucapstone/tidemark/releases) that carry the work, the risks, how the stakeholder takes part, and the site that presents the results.

## Approach

At every pass of the Surface Water and Ocean Topography (*SWOT*) satellite over a gauge, the satellite's height of the water *h* and the gauge's distance down to it *d* add up to the sensor's elevation *z*, once both readings are matched in time and place and brought onto the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*). One pass alone is noisy, because the satellite's height carries an error that every gauge the pass crosses shares. That error takes a known shape across the swath, which **[The Satellite’s Reading](https://tidemark.fyi/related-work/satellite)** describes, an offset, a tilt, and a curve, each with a difference between the two halves, of which, before correction, the tilt dominates and the offset is the other main contributor[^dibarboure2022][^ubelmann2024]. *Tidemark* therefore fits every gauge and every pass together, solving for one elevation for each gauge and one offset and one tilt for each pass and leaving the rest of that shape, each part 6 cm or less before correction, to the noise each pass carries, while the anchors, meaning the NOAA stations and the USGS gauges whose elevations an agency has already established, set the overall level. The Sloan Digital Sky Survey calibrated its imaging with the same structure, solving every star and every night together from overlapping scans, with stars in place of gauges and nights in place of passes, and setting its overall level against stars of known brightness[^padmanabhan2008]. A model of 36 tide gauges along the northeast coast of North America, Portland, Bar Harbor, and Eastport among them, treats each gauge's datum offset as an unknown in the same way[^piecuch2017]. The closest comparison of SWOT with NOAA gauges on NAVD 88 left each station an average difference of its own, from −37 to +25 cm, which is the term this fit solves for at each gauge[^fan2026], and the closest use of altimetry to check a gauge's reference level found jumps in that level[^ray2023], whereas this fit sets the level itself. The anchors set each pass's offset, which takes up the satellite's own bias, whereas a constant that sits at one gauge alone, such as an error in the datum conversion there or a mean slope between the gauge and the samples near it, stays in that gauge's estimate, as **[Taking the Sources Together](https://tidemark.fyi/related-work/errors#taking-the-sources-together)** sets out.

The check runs in two steps, the first comparing SWOT's height with each anchor's water surface elevation at the pass instant, which shows whether the height a pass reports beside an anchor matches what the anchor records closely enough for the comparison to be worth making. The closest published comparisons made the same check against tide gauges along the US East and Gulf coasts and in the Severn Estuary[^fan2026][^lichtman2025]. The second holds out each surveyed target in turn, estimating its elevation from its own passes and every other gauge without reading its survey and then comparing the two, so the spread of those differences is the accuracy a new gauge could expect, set against the **five centimeters** the survey protocol is designed to hold[^baranes2026]. Wherever a gauge's published level was computed from its surveyed elevation, SWOT's height less that level at each pass is exactly the estimate less the survey, so the second step runs on the published levels before the distance readings arrive. The same held-out gauges test two alternatives, a fit of each gauge on its own passes that discounts the passes far from the rest, and a gradient-boosted model, a standard machine-learning method, trained on each pass's conditions (*its wave height, its distance from the coast, and the gauge's distance across the swath*). Every estimate reports how far it could be off and how that range narrows as passes accumulate, a range the held-out surveys check, since a fit's own error bars can come out too narrow[^padmanabhan2008][^piecuch2017], so the number of passes a new gauge needs is read from the data. Every step runs from a fresh clone within one analysis graph whose runs are recorded, as **[The Analysis Graph](https://tidemark.fyi/methods/graph)** sets out.

## Roles

Each role has one lead, and the team revisits the roles when it sets the plan for the second half.

| **Role** | **Responsibilities** | **Lead** |
|---|---|---|
| Pipeline and site | *The data fetches, the analysis steps, the figures, the site, the checks every pull request runs, and the weekly release that [`CONTRIBUTING.md`](../../.github/CONTRIBUTING.md) sets out* | James Parkington |
| Methods and literature | *The literature review, kept in [`docs/references.bib`](../references.bib), the SWOT product and its corrections, the estimation method, and the reading of its results* | Emma Morse |
| Reproducibility and documents | *Running each release from a fresh clone on macOS, Linux, and Windows through WSL, as **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** sets out, and the proposal, the plan, and the check-in notes* | Kaylee Faherty |

## Milestones

Each milestone ships as a release ahead of each Thursday class, and every issue it carries takes the [milestone](https://github.com/nucapstone/tidemark/milestones) named for that release.

| **Release** | **Ships** | **Delivers** | **Led By** | **Issues** |
|---|---|---|---|---|
| [0.1](https://github.com/nucapstone/tidemark/releases/tag/0.1.0) | Sep 24 | *The repository and its checks, the station catalog, the analysis graph and the record of each run, the literature review, and the site* | Pipeline and site, with methods and literature | [#1](https://github.com/nucapstone/tidemark/issues/1), [#3](https://github.com/nucapstone/tidemark/issues/3), [#5](https://github.com/nucapstone/tidemark/issues/5), [#6](https://github.com/nucapstone/tidemark/issues/6), [#48](https://github.com/nucapstone/tidemark/issues/48) |
| [0.2](https://github.com/nucapstone/tidemark/milestone/2) | Oct 1 | *Each gauge's whole water level series, the SWOT passes near the gauges and their samples, the pass schedule, the network map, and the team's bios and project summary* | Pipeline and site, with reproducibility and documents | [#49](https://github.com/nucapstone/tidemark/issues/49), [#50](https://github.com/nucapstone/tidemark/issues/50), [#70](https://github.com/nucapstone/tidemark/issues/70), [#71](https://github.com/nucapstone/tidemark/issues/71), [#81](https://github.com/nucapstone/tidemark/issues/81), [#97](https://github.com/nucapstone/tidemark/issues/97) |
| 0.3 | Oct 8 | *The anchors' own records from NOAA and the USGS, each pass reduced to one height at a gauge, the first matchup figure, the SWOT product choice, where each gauge's distance and survey come from, and this proposal and plan* | Pipeline and site, with methods and literature and with reproducibility and documents | [#69](https://github.com/nucapstone/tidemark/issues/69), [#72](https://github.com/nucapstone/tidemark/issues/72), [#74](https://github.com/nucapstone/tidemark/issues/74) |
| 0.4 | Oct 15 | *Both readings on NAVD 88 through a strict GEOID18 transform, each gauge's tide fitted from its own record, and the SWOT corrections the comparison keeps* | Methods and literature, with pipeline and site | Filed when its milestone opens |
| 0.5 | Oct 22 | *Each pass paired with the gauge reading at the pass instant, and the first elevation estimate held against the surveys* | Methods and literature, with pipeline and site | Filed when its milestone opens |
| 0.6 | Oct 29 | *The disagreement divided among the satellite, the gauge, the survey, and the water moving between the two readings* | Methods and literature | Filed when its milestone opens |

## Timeline

The releases run weekly through the semester, and the course's own dates fall on them as follows:

| **Date** | **Falls Due** | **Release** |
|---|---|---|
| Oct 8 | *This proposal and plan, as the first proposal* | 0.3 |
| Oct 15 | *The repository as its first version stands* | 0.4 |
| Oct 22 | *The first version's presentation, by video* | 0.5 |
| Oct 29 | *The second proposal, which sets the plan for the second half from the estimate's first results* | 0.6 |
| Nov 5 | *The response to peer review* | The release that week |
| Nov 19 | *The check that the repository reproduces from a fresh clone* | The release that week |
| Nov 26 | *No class, and no release* | None |
| Dec 10 | *The final presentation, the final report, and the reproducible repository and site* | The final release |

The second half carries the estimate forward each week as passes accumulate and as the stakeholder's records arrive.

## Risks

| **Risk** | **Plan** |
|---|---|
| The gauges publish a water surface elevation rather than the distance *d* | *Each flood threshold on a Hohonu gauge's dashboard page is given both above NAVD 88 and as a distance to the water, and each pair adds up to the sensor's elevation in use, from which d follows wherever that elevation held, and the team asks the lab through [#74](https://github.com/nucapstone/tidemark/issues/74) for the readings themselves and for the Greenstream gauges'* |
| A sensor's elevation in use changed partway through its record | *The record is divided at each change, which the lab's dates locate, as at both Machias sensors, whose readings of no distance at all in October 2024 sit 12.5 cm above and 5.2 cm below today's elevations in use, the kind of jump altimetry has found at established gauges[^ray2023]* |
| Few anchors can set the overall level | *Wells closed in 2022, before SWOT's 21-day orbit began, Bar Harbor carries no NAVD 88 tie, and no pass covers the three Kennebec USGS gauges, so Eastport, Cutler, Portland, Seavey Island, and Camp Ellis set the level, each entering with an uncertainty of its own* |
| The surveyed elevations arrive late | *The method runs first against the anchors, whose datums are published, and the held-out test waits on the surveys* |
| The seven Kennebec gauges sit in the gap beneath the satellite | *Only Fort Popham and Back River Bridge, near the river's mouth, have heights within the 5 km `radius-m` sets from the inner edge of a swath, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** sets out, and the one USGS anchor a pass covers is the gauge at Camp Ellis on the Saco* |
| A gauge's own passes cannot set their offset and tilt | *Each pass's offset and tilt rest on the anchors it crosses, or on the gauges it shares with passes that cross one, so the gauges one pass number alone covers, which **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)** names, lean on the fewest such ties* |
| Too few good SWOT samples lie near a gauge on a pier | *The product is chosen by its usable samples near each gauge before the pass reduction settles, as [#69](https://github.com/nucapstone/tidemark/issues/69) sets out, since the quality flags removed most of the samples near the coast in the Severn Estuary[^lichtman2025]* |
| A gauge reads its dry bed at low tide | *The readings it takes of the bed are left out of the tide fit and the pairs, as at Fore River, whose [dashboard page](https://dashboard.hohonu.io/station/hohonu-191) notes the sensor has no water beneath it at a spring low tide* |

## Stakeholder Involvement

- Dr. Baranes reviews and approves `proposal.md`, and the team records her review on the issue that adds it, [#72](https://github.com/nucapstone/tidemark/issues/72).
- The team asks the Coastal Dynamics Lab for the records the published sources leave open, as [#74](https://github.com/nucapstone/tidemark/issues/74) sets out, covering the gauges' distance readings, each sensor's elevation in use and the dates it changed, and the survey records.
- The team coordinates every meeting, invites Professor Bogden to the first, and notes in each check-in what changed in response to her feedback.
- A page reporting a result from her network reaches her before the pull request carrying it merges.

## Site Plans

- The site at [tidemark.fyi](https://tidemark.fyi/) builds from the repository's `docs/` with [VitePress](https://vitepress.dev/) and deploys through [GitHub Pages](https://docs.github.com/en/pages) on every merge to `main` that passes the checks **[Before a Change Lands](https://tidemark.fyi/reproduce/gates)** sets out, so it is public, as a Pages site is even from a private repository.
- **[Background](https://tidemark.fyi/background/)**, **[Sources](https://tidemark.fyi/sources/)**, **[Related Work](https://tidemark.fyi/related-work/)**, **[Methods](https://tidemark.fyi/methods/)**, **[Reference](https://tidemark.fyi/reference/)**, and **[Reproduce](https://tidemark.fyi/reproduce/)** each open on a page summarizing the section, and a findings page joins each analysis stage as its release lands.
- The front page leads with the network map and the first matchup figure from 0.3, and every figure the site shows is redrawn by a task from a fresh clone.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
