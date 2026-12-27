# Fitting the Network

A single gauge compared against Surface Water and Ocean Topography (*SWOT*) passes on its own absorbs every systematic offset and tilt each pass carries across its swath, whereas solving for every gauge and every pass together separates the pass's shared error from each gauge's own level. This page sets out how ***Tidemark*** turns each gauge's published series into a sensor elevation for each sensor era and a distance to water for each pass, and how it solves for every gauge's fitted elevation beside each pass's offset and cross-track tilt by Student's t iteratively reweighted least squares (*IRLS*), accelerated with squared iterative methods (*SQUAREM*). It closes on how whole-pass resampling, and folds that hold out every sensor at one place together, measure the uncertainty.

[`tidemark run`](../reproduce/commands.md#tidemark-run) computes the `network_rows`, `fitting`, `baseline`, `curves`, `fits`, and `folds` steps of [the analysis graph](graph.md), and [`mise run data:compare`](../reproduce/tasks.md#data) ships the last four tables beside the per-gauge residuals through [`tidemark compare`](../reproduce/commands.md#tidemark-compare). [Held-Out Accuracy at the Anchors](../findings/accuracy.md) sets out the held-out anchor results those tables report.

## Sensor Eras and Distance

The `network_rows` step starts from the paired passes [SWOT Against the Gauges](residuals.md) produces, keeping one row per pass at each gauge from the first product level named in `levels` that holds a height there (*Level 3 Unsmoothed ahead of Level 2 Unsmoothed by default*). Each pass takes its signed `cross_track` distance in kilometers from the `heights` table (*positive to the right of the satellite's flight direction and negative to its left*), and any pass sitting within 10 km of the nadir track or past 60 km from it carries no cross-track distance and is left out.

For each gauge whose series the fetch kept, `Sensing` in `src/tidemark/analysis/network/sensing.py` reads the gauge's series over the span of days its passes cover beside the sensor changes in `changes.toml` and the damaged periods the lab records in `ratings.toml`:

- **Damaged periods** *are marked through `Sensing.within`, covering every pass whose calendar day falls between a recorded period's `start` and `end` days inclusive, and `Fitting.read` drops those passes before solving.*
- **Reach screening** *runs through `Sensing.reaches`, checking whether the median of a gauge's pass heights sits between the lowest and highest kept readings the gauge published, and any gauge whose median falls outside that span is marked `screened` and enters no fit.*
- **Sensor eras** *are numbered through `Sensing.era`, which counts how many recorded sensor changes for that gauge ended strictly before each reading's calendar date, so passes through a change's final day stay in the earlier era and passes on later days enter the next era.*

Before finding each era's applied sensor elevation, which a gauge publishes as its level whenever its sensor measures zero distance, `Sensing.zeros` removes every reading whose calendar date falls on any day of a recorded sensor change, from the change's first day through its last day inclusive. Readings during a sensor change cannot establish the sensor elevation on either side. A higher zero-distance reading taken during the change can hide the earlier era's lower maximum where it appears on one day, or replace that maximum where it recurs on more than one day, while passes through the change's last day still belong to the earlier era. On the remaining readings grouped by `era`, `Sensing.zeros` applies `SeriesSchema.no_distance()` per era, matching the highest water level above NAVD 88 shared by readings on more than one distinct calendar day, and records that maximum as `sensor_navd88`. An era whose readings contain no such repeated high produces no row.

`Sensing.rows` then joins each pass's `era` onto `Sensing.zeros`, fills any missing `sensor_navd88` with `0.0` m, and computes `distance_to_water` as `sensor_navd88` less `gauge_navd88`. In `Fitting.read`, each kept pass forms its observation level $y_{gp} = h_S + \text{distance\_to\_water}$, which gives each gauge's **fitted elevation** one of two exact readings depending on whether its series reports a zero-distance level:

- **When an era reports a zero-distance level**, *`sensor_navd88` holds the sensor elevation the gauge's network applied, `distance_to_water` recovers the sensor's distance $d$ down to the water, $y_{gp} = h_S + d$, and the fitted elevation estimates the gauge's physical sensor elevation $z$ above NAVD 88, as [Comparing the Two Elevations](comparison.md#a-sensor-elevation-from-orbit) defines it.*
- **When an era reports no zero-distance level**, *`sensor_navd88` fills to `0.0`, `distance_to_water` equals $-h_g$, $y_{gp} = h_S - h_g$ is the pass residual $\Delta$, and the fitted elevation gives the offset to add to the gauge's published water level.*

## The Joint Network Model

Over the scale of the Gulf of Maine, SWOT's systematic pass error behaves as a smooth offset and cross-track tilt shared by every gauge a pass crosses[^dibarboure2022][^ubelmann2024]. Solving for every gauge's fitted elevation and every pass's offset and tilt together follows overlapping-scan network calibration[^padmanabhan2008], with each kept observation for gauge $g$ on pass $p$ modeled as

$$y_{gp} = z_g + \alpha_p + \beta_p x_{gp} + \varepsilon_{gp},$$

where $z_g$ is the gauge's fitted elevation in meters, $\alpha_p$ is the pass's offset in meters, $\beta_p$ is the pass's cross-track tilt in meters per kilometer, $x_{gp}$ is the gauge's signed cross-track distance in kilometers, and $\varepsilon_{gp}$ carries base standard deviation $\sigma_{gp} = \sqrt{\text{spread}^2 + \text{tide\_error}^2}$ in meters, with an empty `tide_error` taken as zero.

`Network.system` in `src/tidemark/analysis/network/fits.py` lays the observations, anchor priors, and weak ridge priors out over the parameter vector $\theta = [z, \alpha, \beta]$. Each agency anchor present in the kept passes takes a Gaussian prior centered at `0.0` m with standard deviation equal to the median of its `level_sigma` from `residuals` (*falling back to `GeoidGrid.SIGMA` where missing*), fixing the network's zero point. `Network.reached` checks connectivity in the undirected graph joining each gauge to its passes through `connected_components`, so any gauge that shares no path of passes to an anchor stays unplaced, with `placed` set to `False` and an empty elevation and interval.

Every unknown also carries a zero-centered weak Gaussian prior so the normal equations remain positive definite for a pass crossing one gauge or for a gauge held out of a fold:

| **Constant** | **Parameter** | **Prior Standard Deviation** | **Role** |
|---|---|---|---|
| `RIDGE_ELEVATION` | Gauge elevation $z_g$ | **1,000 m** | *Prevents an empty column when a gauge is held out* |
| `RIDGE_OFFSET` | Pass offset $\alpha_p$ | **10 m** | *Leaves a pass crossing one gauge with a finite solution* |
| `RIDGE_TILT` | Pass tilt $\beta_p$ | **0.0004 m/km** (*2 cm across 50 km*) | *Keeps a pass crossing one fixed gauge from taking its tilt from gauges no anchor reaches* |

## Robust Reweighting With SQUAREM

`Network.solve` in `src/tidemark/analysis/network/fits.py` fits the system by Student's t IRLS accelerated with **SQUAREM**, dropping inactive passes and eliminating every pass parameter analytically at each solve:

1. `Network.solve` computes each observation's base inverse-variance weight $w_{gp}^{\text{base}} = c_p / \sigma_{gp}^2$, where $c_p$ is `1` on the full fit, the resample count for pass $p$ under bootstrapping, and `0` for any gauge listed in `skip`, then drops every zero-weight row and every pass left with no weighted rows, keeping zero offset and zero tilt for each dropped pass in the returned vector.
2. Given robust weights $r_{gp}$ and total row weights $w_{gp} = w_{gp}^{\text{base}} r_{gp}$, each active pass's offset $\alpha_p$ and tilt $\beta_p$ couple only to the gauges on that pass through a $2 \times 2$ block with diagonal entries $a_p = \sum_{g \in p} w_{gp} + \sigma_{\alpha}^{-2}$ and $c_p = \sum_{g \in p} w_{gp} x_{gp}^2 + \sigma_{\beta}^{-2}$ and off-diagonal $b_p = \sum_{g \in p} w_{gp} x_{gp}$, so eliminating every pass in closed form through its $2 \times 2$ Schur complement reduces the normal equations to a symmetric positive definite dense system over the gauges alone, which `cho_factor` and `cho_solve` solve before back-substitution recovers each active pass's offset and tilt.
3. Starting from ordinary weighted least squares with unit robust weights, $r_{gp} = 1$, each fixed-point map `step` computes the standardized residual $u_{gp} = (y_{gp} - z_g - \alpha_p - \beta_p x_{gp}) / \sigma_{gp}$ under a Student's t error model with **4** degrees of freedom, set by `FREEDOM`, updates every active observation's robust weight to

   $$r_{gp} = \frac{\nu + 1}{\nu + u_{gp}^2} = \frac{5}{4 + u_{gp}^2},$$

   and solves the reweighted normal equations again so a stray pass receives a smaller weight rather than pulling the fitted elevations.
4. Rather than stepping one plain IRLS evaluation at a time, the loop runs up to `ITERATIONS // 3` accelerated cycles, **16** cycles for `ITERATIONS = 50`, where each cycle evaluates two consecutive plain IRLS steps, $\theta_1 = \operatorname{step}(\theta_0)$ and $\theta_2 = \operatorname{step}(\theta_1)$, checking `settled` after each and stopping as soon as every gauge elevation moves by less than `TOLERANCE`, **1 micrometer**, or $10^{-6}$ m. When neither step settles, the cycle forms the first difference $r = \theta_1 - \theta_0$ and second difference $v = \theta_2 - 2\theta_1 + \theta_0$, sets the step length $\alpha = \max(1, \|r\|_2 / \|v\|_2)$, or `1` where $v = 0$, extrapolates $\theta' = \theta_0 + 2\alpha r + \alpha^2 v$, and stabilizes the iterate with one final fixed-point step $\theta_{\text{next}} = \operatorname{step}(\theta')$.

Because convergence is checked on the consecutive plain IRLS steps inside each cycle, `Network.solve` stops on the same elevation tolerance as unaccelerated Student's t IRLS and matches solving the full reweighted normal equations over every parameter.

## Intervals and Held-Out Folds

Most of a SWOT pass's error varies slowly across long distances[^hay2025], so `Network.fit` estimates uncertainty by drawing whole passes with replacement rather than treating observations on the same pass as independent. Each of the `resamples` draws samples pass counts through `resample`, runs `Network.solve` with those counts, and records the 2.5th and 97.5th percentiles across draws in `low` and `high` as each placed gauge's **95%** interval.

To measure how accurately the network sets a gauge's elevation without using that gauge's own reference, `Network.held_out` holds out each referenced gauge in turn together with every other sensor at its `place` through `Network.away`, preventing co-located sensors from leaking into the fitted pass offsets and tilts. Only the held gauge's own passes that are shared with remaining gauges still connected to an anchor count, selected through `Network.used`. On each such pass, the offset and tilt from solving the reduced network are subtracted from $y_{gp}$, and the held-out elevation is the inverse-variance weighted median across those passes through `weighted_median`. Whole-pass resampling over the reduced network gives a 95% interval beside `covered`, recording whether the reference falls inside the interval[^piecuch2017].

`Fitting.folds` pairs every held-out elevation with the single-gauge weighted median residual from `baseline` computed over the exact same passes, while `curves` tracks how each gauge's weighted median settles across its first passes in time order and across random pass orders.

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>
