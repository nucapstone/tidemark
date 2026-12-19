"""
Pins the hierarchical heteroscedastic Empirical Bayes variance-component
estimator, covering setting-level REML recovery, residual Level 2 noise,
partial pooling toward setting priors with zero leakage into held-out
gauges, the unshrunk pass-offset guard, and joint fitting through
`Fitting.transfer`.
"""

from datetime     import datetime, timedelta
from numpy        import abs as array_abs, array, mean, sqrt
from numpy.random import default_rng
from polars       import DataFrame, col
from pytest       import approx

from tidemark.analysis.network.fits     import Network, RIDGE_DELTA, RIDGE_HALF, RIDGE_OFFSET
from tidemark.analysis.network.fitting  import Fitting
from tidemark.analysis.network.variance import FLOOR_SITE, KAPPA_BOUNDS, Setting, Variance, VarianceMode


def synthetic_network(
    *,
    l2_noise    : float = 0.05,
    pass_mean   : float = 0.0,
    seed        : int   = 17,
    stream_bias : dict[str, float] | None = None
) -> tuple[Network, dict[str, Setting], dict[str, float]]:
    """
    Builds a multi-setting network of 9 gauges across open coast,
    constricted channel, and tidal river with known site representation
    standard deviations, Level 2 noise, and optional pass mean offset and
    stream-specific Level 3 minus Level 2 offsets.
    """
    rng      = default_rng(seed)
    settings = {
        "A1" : Setting.OPEN_COAST,
        "A2" : Setting.OPEN_COAST,
        "A3" : Setting.OPEN_COAST,
        "A4" : Setting.OPEN_COAST,
        "C1" : Setting.CONSTRICTED_CHANNEL,
        "C2" : Setting.CONSTRICTED_CHANNEL,
        "R1" : Setting.TIDAL_RIVER,
        "R2" : Setting.TIDAL_RIVER,
        "R3" : Setting.TIDAL_RIVER
    }
    true_tau = {
        Setting.CONSTRICTED_CHANNEL : 0.07,
        Setting.OPEN_COAST          : 0.015,
        Setting.TIDAL_RIVER         : 0.14
    }
    elevations = {
        "A1" : 0.0,
        "A2" : 0.0,
        "A3" : 0.0,
        "A4" : 0.0,
        "C1" : 1.5,
        "C2" : -0.4,
        "R1" : 3.2,
        "R2" : 4.1,
        "R3" : 5.0
    }
    across = {
        "A1" : -45.0,
        "A2" : -20.0,
        "A3" : 15.0,
        "A4" : 42.0,
        "C1" : -30.0,
        "C2" : 28.0,
        "R1" : -12.0,
        "R2" : 35.0,
        "R3" : 50.0
    }
    bias = stream_bias or {"forward": 0.0, "reproc": 0.0}
    rows = []

    for cycle in range(80):
        stream = "reproc" if cycle < 40 else "forward"
        offset = pass_mean + float(rng.normal(0.0, 0.04))
        tilt   = float(rng.normal(0.0, 0.0003))

        for station, setting in settings.items():
            product = "l2" if station == "R3" or cycle % 5 == 0 else "l3"
            within  = 0.012
            noise   = float(rng.normal(0.0, within))
            noise  += float(rng.normal(0.0, true_tau[setting]))

            if product == "l2":
                noise += float(rng.normal(0.0, l2_noise))

            rows.append(
                {
                    "cross_track"  : across[station],
                    "cycle_number" : cycle,
                    "level"        : elevations[station]
                                     + offset
                                     + tilt * across[station]
                                     + (bias[stream] if product == "l3" else 0.0)
                                     + noise,
                    "pass_number"  : 1,
                    "product"      : product,
                    "scale"        : within,
                    "station"      : station,
                    "stream"       : stream
                }
            )

    priors = DataFrame(
        {
            "anchor"    : [True] * 4,
            "elevation" : [0.0] * 4,
            "sigma"     : [0.015] * 4,
            "station"   : ["A1", "A2", "A3", "A4"]
        }
    )

    return Network(priors=priors, rows=DataFrame(rows)), settings, elevations


def test_fitting_transfer_runs_joint_model_with_fold_clean_variance():
    """
    Asserts `Fitting.transfer` combines paired anchor L2+L3 offsets,
    KaRIn half-swath jumps, fold-clean Empirical Bayes site weighting, and
    calibrated anchor-prior bootstrap intervals cleanly.
    """
    rng      = default_rng(37)
    stations = DataFrame(
        {
            "anchor"  : [True, True, True, False, False],
            "name"    : ["East", "Mid", "West", "River", "Channel"],
            "station" : ["A1", "A2", "A3", "R1", "C1"]
        }
    )
    settings = {
        "A1" : Setting.OPEN_COAST,
        "A2" : Setting.OPEN_COAST,
        "A3" : Setting.OPEN_COAST,
        "C1" : Setting.CONSTRICTED_CHANNEL,
        "R1" : Setting.TIDAL_RIVER
    }
    elevations = {
        "A1" : 0.0,
        "A2" : 0.0,
        "A3" : 0.0,
        "C1" : 1.2,
        "R1" : 3.5
    }
    across = {
        "A1" : -40.0,
        "A2" : 20.0,
        "A3" : 45.0,
        "C1" : -25.0,
        "R1" : 30.0
    }
    pairs, rows, paired = [], [], []

    for cycle in range(50):
        stream = "reproc" if cycle < 25 else "forward"
        delta  = 0.035 if stream == "reproc" else 0.065
        offset = 0.05 + float(rng.normal(0.0, 0.03))
        jump   = float(rng.normal(0.0, 0.04))

        for station, elev in elevations.items():
            cross   = across[station]
            product = "l2" if station == "R1" else "l3"
            noise   = float(rng.normal(0.0, 0.015 if station.startswith("A") else 0.05))
            height  = elev + offset + jump * float(
                cross > 0
            ) + (delta if product == "l3" else 0.0) + noise
            keys = {
                "cycle_number" : cycle,
                "pass_number"  : 1,
                "product"      : product,
                "station"      : station
            }
            pairs.append(
                {
                    **keys,
                    "height_navd88_2010" : height,
                    "residual"           : height - elev,
                    "spread"             : 0.012,
                    "stream"             : stream,
                    "tide_error"         : 0.0,
                    "time"               : datetime(2026, 1, 1) + timedelta(days=cycle)
                }
            )
            rows.append(
                {
                    **keys,
                    "cross_track"       : cross,
                    "damaged"           : False,
                    "distance_to_water" : 0.0,
                    "screened"          : False
                }
            )

            if station.startswith("A"):
                paired.append(
                    {
                        "cross_track"  : cross,
                        "cycle_number" : cycle,
                        "level"       : elev + offset + jump * float(cross > 0) + float(
                            rng.normal(0.0, 0.015)
                        ),
                        "pass_number" : 1,
                        "product"     : "l2",
                        "scale"       : 0.015,
                        "station"     : station,
                        "stream"      : stream
                    }
                )

    residuals = DataFrame(
        {
            "level_sigma" : [0.015, 0.015, 0.015],
            "station"     : ["A1", "A2", "A3"]
        }
    )
    base = Fitting.read(
        pairs      = DataFrame(pairs),
        references = Fitting.anchored(stations),
        residuals  = residuals,
        rows       = DataFrame(rows),
        stations   = stations
    )
    joint = base.transfer(
        paired        = DataFrame(paired),
        settings      = settings,
        sigma_delta   = RIDGE_DELTA,
        sigma_half    = RIDGE_HALF,
        variance_mode = VarianceMode.HIERARCHICAL
    )
    fitted = joint.fits(resamples=30, seed=5)
    folds  = joint.folds(resamples=30, seed=5)
    deltas = joint.network.deltas()

    assert deltas["reproc"] == approx(0.035, abs=0.012)
    assert deltas["forward"] == approx(0.065, abs=0.012)
    assert fitted.filter(col("station") == "R1")["elevation"].item() == approx(
        3.5,
        abs = 0.03
    )
    assert float(
        sqrt(mean(array_abs(array(folds["difference"].to_list())) ** 2))
    ) < 0.025


def test_global_reml_estimates_shared_floor_and_l2_noise():
    """
    Asserts `VarianceMode.GLOBAL` assigns every gauge one shared geophysical
    floor while recovering residual Level 2 noise without leaking held-out
    residuals.
    """
    rng    = default_rng(25)
    across = {
        "A1" : -45.0,
        "A2" : -18.0,
        "A3" : 16.0,
        "A4" : 44.0,
        "T1" : 28.0
    }
    rows = []

    for cycle in range(80):
        offset = float(rng.normal(0.05, 0.03))
        tilt   = float(rng.normal(0.0, 0.0003))

        for station, cross in across.items():
            product = "l2" if cycle % 3 == 0 else "l3"
            noise   = float(rng.normal(0.0, 0.01)) + float(rng.normal(0.0, 0.04))

            if product == "l2":
                noise += float(rng.normal(0.0, 0.06))

            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : cycle,
                    "level"        : (1.5 if station == "T1" else 0.0)
                                     + offset
                                     + tilt * cross
                                     + noise,
                    "pass_number"  : 1,
                    "product"      : product,
                    "scale"        : 0.01,
                    "station"      : station
                }
            )

    priors = DataFrame(
        {
            "anchor"    : [True] * 4,
            "elevation" : [0.0] * 4,
            "sigma"     : [0.015] * 4,
            "station"   : ["A1", "A2", "A3", "A4"]
        }
    )
    estimated = Variance.estimate(
        Network(priors=priors, rows=DataFrame(rows)),
        mode = VarianceMode.GLOBAL,
        skip = ["A1"]
    )

    assert estimated.converged
    assert estimated.mode is VarianceMode.GLOBAL
    assert len(set(estimated.site_tau.values())) == 1
    assert estimated.site_tau["A1"] == approx(0.04, abs=0.015)
    assert estimated.tau_l2 == approx(0.06, abs=0.025)


def test_gross_training_outliers_are_screened_before_reml():
    """
    Asserts the 5-MAD training screen excludes multi-meter glitches so
    setting variances remain close to the clean fit.
    """
    network, settings, _ = synthetic_network(seed=31)
    clean_est            = Variance.estimate(
        network,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings
    )
    glitched = Network(
        priors = network.priors,
        rows   = network.rows.with_columns(
            level = col("level") + (
                (col("station") == "A1") & (col("cycle_number") < 2)
            ).cast(float) * 4.0
        )
    )
    glitched_est = Variance.estimate(
        glitched,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings
    )

    assert glitched_est.dropped >= 2
    assert glitched_est.group_tau[Setting.OPEN_COAST] == approx(
        clean_est.group_tau[Setting.OPEN_COAST],
        abs = 0.01
    )


def test_held_out_station_receives_setting_prior_with_zero_leakage():
    """
    Asserts a held-out station receives strictly its setting prior from
    the remaining stations and that corrupting its own residuals leaves the
    estimated variance components unchanged.
    """
    network, settings, _ = synthetic_network(seed=23)
    clean_est            = Variance.estimate(
        network,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings,
        skip     = ["A2"]
    )
    corrupted = Network(
        priors = network.priors,
        rows   = network.rows.with_columns(
            level = col("level") + (col("station") == "A2").cast(float) * 2.5
        )
    )
    dirty_est = Variance.estimate(
        corrupted,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings,
        skip     = ["A2"]
    )

    assert clean_est.site_tau["A2"] == clean_est.group_tau[Setting.OPEN_COAST]
    assert dirty_est.site_tau["A2"] == approx(clean_est.site_tau["A2"], abs=1e-9)
    assert dirty_est.tau_l2 == approx(clean_est.tau_l2, abs=1e-9)
    assert dirty_est.nll == approx(clean_est.nll, abs=1e-9)


def test_reml_separates_coastal_setting_variances_and_l2_noise():
    """
    Asserts Woodbury REML orders coastal-setting representation standard
    deviations from open coast through constricted channel to tidal river,
    recovers excess Level 2 noise, and floors every pooled site standard
    deviation at `FLOOR_SITE`.
    """
    network, settings, _ = synthetic_network(l2_noise=0.06, seed=21)
    estimated            = Variance.estimate(
        network,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings
    )

    assert estimated.converged
    assert (
        estimated.group_tau[Setting.OPEN_COAST]
        < estimated.group_tau[Setting.CONSTRICTED_CHANNEL]
        < estimated.group_tau[Setting.TIDAL_RIVER]
    )
    assert estimated.tau_l2 == approx(0.06, abs=0.025)
    assert all(value >= FLOOR_SITE for value in estimated.site_tau.values())
    assert all(
        KAPPA_BOUNDS[0] <= value <= KAPPA_BOUNDS[1]
        for value in estimated.kappa.values()
    )


def test_setting_lookup_reads_shipped_table_and_defaults_to_open_coast():
    """
    Asserts Maine tidal-river and constricted-channel gauges resolve from
    the shipped table while unlisted stations default to open coast.
    """
    assert Setting.of("Hohonu_tide_Bath_ME") is Setting.TIDAL_RIVER
    assert Setting.of("NWLON_8419870") is Setting.CONSTRICTED_CHANNEL
    assert Setting.of("NWLON_8413320") is Setting.OPEN_COAST


def test_unshrunk_ridge_offset_prevents_pass_mean_shrinkage_bias():
    """
    Asserts keeping `RIDGE_OFFSET` unshrunk during Empirical Bayes weighting
    leaves held-out anchor elevations unbiased even when every pass carries
    a constant +6 cm mean offset above the datum.
    """
    network, settings, _ = synthetic_network(l2_noise=0.02, pass_mean=0.06, seed=29)
    estimated            = Variance.estimate(
        network,
        mode     = VarianceMode.HIERARCHICAL,
        settings = settings,
        skip     = ["A1"]
    )
    held = estimated.weighted(network).held_out(
        DataFrame({"elevation": [0.0], "station": ["A1"]}),
        resamples = 20,
        seed      = 3
    )

    assert RIDGE_OFFSET == 10.0
    assert abs(held["elevation"].item()) < 0.015
