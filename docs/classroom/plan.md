# Plan

This plan sets out how *Tidemark* reaches the goal that [`proposal.md`](proposal.md) states, covering the approach, who leads each part, the weekly releases that carry the work, the risks, how the stakeholder takes part, and the site that presents the results.

## Approach

Each pass of the Surface Water and Ocean Topography (*SWOT*) satellite over a gauge gives one equation, in that the satellite's height of the water *h* and the gauge's distance down to it *d* add up to the sensor's elevation *z*, once both readings are matched in time and place and brought onto the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*). A single pass also carries an error the satellite shares with every gauge that pass crosses, which takes a known shape across the swath, an offset for each half, a tilt, and a shallow curve, of which the tilt and the offset are the largest[^dibarboure2022][^ubelmann2024]. *Tidemark* therefore fits every gauge and every pass together, as $h_{sp} + d_{sp} = z_s + a_p + b_p \, x_{sp} + \epsilon_{sp}$, with one elevation $z_s$ for each gauge and, for each pass, an offset $a_p$ and a tilt $b_p$ read at the gauge's cross-track distance $x_{sp}$. The anchors, whose elevations NOAA and the USGS have established, set the overall level, which is the structure the Sloan Digital Sky Survey used to calibrate its imaging against stars of known brightness[^padmanabhan2008].

Each survey the stakeholder shares is then held out in turn, so the elevation of each target, a low-cost gauge with a survey, is estimated from the other gauges and its own passes and compared with its survey, and the spread of those held-out differences is the accuracy a new gauge could expect, set against the **five centimeters** the survey protocol is designed to hold[^baranes2026]. The same held-out folds test two simpler alternatives, a fit of each gauge on its own passes with a robust loss and a gradient-boosted correction trained on the conditions of each pass, and every estimate reports its interval and how that interval narrows as passes accumulate, so the number of passes a new gauge needs is read from the data. Every step runs from a fresh clone as one step of an analysis graph whose runs are recorded, as **[The Analysis Graph](https://tidemark.fyi/methods/graph)** sets out.

## Roles

Each role has one lead, and the team revisits the roles when it sets the plan for the second half.

| **Role** | **Responsibilities** | **Lead** |
|---|---|---|
| Pipeline and site | *The data fetches, the analysis steps, the figures, the site, the checks every pull request runs, and the weekly release* | James Parkington |
| Methods and literature | *The literature review, the SWOT product and its corrections, the estimation method, and the reading of its results* | Emma Morse |
| Reproducibility and documents | *Running each release from a fresh clone on macOS, Linux, and Windows through WSL, and the proposal, the plan, and the check-in notes* | Kaylee Faherty |

## Milestones

Each milestone ships as a release ahead of the team's Thursday check-in, and every issue it carries takes the milestone named for that release.

| **Release** | **Ships** | **Delivers** | **Led By** |
|---|---|---|---|
| 0.1 | Sep 24, shipped | *The repository and its checks, the station catalog, the analysis graph and the record of each run, the literature review, and the site* | Pipeline and site, with methods and literature |
| 0.2 | Oct 1 | *Each gauge's whole water level record, the SWOT passes near the gauges and their samples, the pass schedule, and the team's bios and project summary* | Pipeline and site, with reproducibility and documents |
| 0.3 | Oct 8 | *The anchors' own records from NOAA and the USGS, each pass reduced to one height at a gauge, the network map and the first matchup figure, the SWOT product choice, where each gauge's distance and survey come from, and this proposal and plan* | Pipeline and site, with methods and literature |
| 0.4 | Oct 15 | *Both readings on NAVD 88 through a strict GEOID18 transform, each gauge's tide fitted from its own record, and the SWOT corrections the comparison keeps* | Methods and literature, with pipeline and site |
| 0.5 | Oct 22 | *Each pass paired with the gauge reading at the pass instant, and the first elevation estimate held against the surveys* | Methods and literature, with pipeline and site |
| 0.6 | Oct 29 | *The disagreement divided among the satellite, the gauge, the survey, and the water moving between the two readings* | Methods and literature |

## Timeline

The first half runs as the six releases above and closes with 0.6, when the team sets the plan for the second half from the estimate's first results. The second half carries the estimate forward each week as passes accumulate and as the stakeholder's records arrive, through the final release on Dec 10.

## Risks

| **Risk** | **Plan** |
|---|---|
| The gauges publish a water level rather than the distance *d* | *The flood thresholds on each Hohonu gauge's dashboard page, given both above NAVD 88 and as a distance to the water, add up to its sensor's height in use, from which d follows wherever that height held, and [#74](https://github.com/nucapstone/tidemark/issues/74) asks the lab for the readings themselves and for the Greenstream gauges'* |
| The surveyed elevations arrive late | *The method runs first against the anchors, whose datums are published, and the held-out test waits on the surveys* |
| The seven Kennebec gauges sit in the gap beneath the satellite | *Only Fort Popham and Back River Bridge, near the river's mouth, have heights from the inner edge of pass 548, and the one USGS anchor a pass covers is the gauge at Camp Ellis on the Saco* |
| A gauge one pass number alone covers cannot separate the swath's error from its own elevation | *Its estimate rests on the anchors that pass also crosses, and the results mark it* |
| Too few good SWOT samples lie near a gauge on a pier | *The product is chosen by its usable samples near each gauge before the pass reduction settles* |
| A gauge whose sensor sees a dry bed at low tide | *The readings it takes of the bed are left out of the tide fit and the pairs* |

## Stakeholder Involvement

- Dr. Baranes reviews and approves `proposal.md`, and the team records her review on the issue that adds it, [#72](https://github.com/nucapstone/tidemark/issues/72).
- The team asks the Coastal Dynamics Lab for the records the published sources leave open, as [#74](https://github.com/nucapstone/tidemark/issues/74) sets out, covering the gauges' distance readings, each sensor's installed height and the dates it changed, and the survey records.
- The team coordinates every meeting, invites Professor Bogden to the first, and notes in each check-in what changed in response.
- A page reporting a result from her network reaches her before the pull request carrying it merges.

## Site Plans

- The site at [tidemark.fyi](https://tidemark.fyi/) builds from the repository's `docs/` with [VitePress](https://vitepress.dev/) and deploys through [GitHub Pages](https://docs.github.com/en/pages) on every merge to `main`, so it is public, as a Pages site is even from a private repository.
- **[Background](https://tidemark.fyi/background/)**, **[Sources](https://tidemark.fyi/sources/)**, **[Related Work](https://tidemark.fyi/related-work/)**, **[Methods](https://tidemark.fyi/methods/)**, **[Reference](https://tidemark.fyi/reference/)**, and **[Reproduce](https://tidemark.fyi/reproduce/)** each open on a page summarizing the section, and a findings page joins each analysis stage as its release lands.
- The front page leads with the network map and the first matchup figure from 0.3, and every figure the site shows is redrawn by a task from a fresh clone.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
