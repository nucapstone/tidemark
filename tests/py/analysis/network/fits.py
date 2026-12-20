"""
Pins the network fit, covering the elevations, offsets, and tilts it
recovers from heights built from known ones, the gauge it marks where no
anchor reaches it, the bad pass it will not follow, and the elevation it
reads at each gauge held out.
"""

from datetime     import UTC, date, datetime, timedelta
from numpy        import array, isin, isnan, mean, ones, sqrt, zeros
from numpy.linalg import solve
from numpy.random import default_rng
from polars       import DataFrame, col, concat
from pytest       import MonkeyPatch, approx, fixture, mark
from scipy.sparse import diags_array

from tidemark.analysis.matchup.changes import Change, Changes, Kind
from tidemark.analysis.network         import fits
from tidemark.analysis.network.fits    import FREEDOM, ITERATIONS, Network, RIDGE_DELTA, RIDGE_HALF, RIDGE_QUADRATIC
from tidemark.analysis.network.fits    import TOLERANCE
from tidemark.analysis.pipeline.config import Span

pytestmark = mark.reads("src/tidemark")
ANCHORS    = ("A", "B")
ELEVATIONS = {
    "A" : 1.0,
    "B" : -0.5,
    "C" : 2.0,
    "D" : 0.3,
    "E" : 4.0,
    "F" : -1.2
}
PRIORS = DataFrame(
    {
        "station"   : list(ANCHORS),
        "elevation" : [ELEVATIONS[one] for one in ANCHORS],
        "anchor"    : True,
        "sigma"     : 0.01
    }
)


def branched() -> DataFrame:
    """
    Builds 40 passes, the first 10 crossing `A`, `B`, and `C` and the rest
    `C` and `G`, a gauge only `C` connects, each level the gauge's elevation
    plus its pass's offset.
    """
    rng    = default_rng(5)
    across = {
        "A" : -50.0,
        "B" : 40.0,
        "C" : 10.0,
        "G" : -20.0
    }
    rows = []

    for index in range(40):
        offset = 0.3 + rng.normal(0, 0.02)

        for station in ("A", "B", "C") if index < 10 else ("C", "G"):
            rows.append(
                {
                    "cross_track"  : across[station],
                    "cycle_number" : index,
                    "level"        : {**ELEVATIONS, "G": 3.0}[station] + offset,
                    "pass_number"  : 1,
                    "scale"        : 0.01,
                    "station"      : station
                }
            )

    return DataFrame(rows)


def referenced(station: str) -> DataFrame:
    """
    Gives the reference a fold measures `station` against, its elevation.
    """
    return DataFrame({"elevation": [ELEVATIONS[station]], "station": [station]})


@fixture(scope="module")
def network() -> Network:
    """
    Builds a network of six gauges over 60 passes, `A` and `B` anchors
    and `F` crossing passes none of the others do, each level the gauge's
    elevation plus its pass's offset and tilt and a little noise, with one
    pass at `C` far off.
    """
    rng  = default_rng(7)
    rows = []

    for index in range(60):
        offset, tilt = rng.normal(0, 0.05), rng.normal(0, 0.002)

        for station in "ABCDE":
            cross = float(rng.uniform(10, 60) * rng.choice([-1, 1]))
            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : index // 10,
                    "pass_number"  : index % 10,
                    "scale"        : 0.01,
                    "level": ELEVATIONS[station] + offset + tilt * cross + rng.normal(
                        0,
                        0.01
                    ),
                    "station": station
                }
            )

    for index in range(5):
        rows.append(
            {
                "cross_track"  : 20.0,
                "cycle_number" : 9,
                "level"        : ELEVATIONS["F"],
                "pass_number"  : 100 + index,
                "scale"        : 0.01,
                "station"      : "F"
            }
        )

    frame = DataFrame(rows).with_columns(
        level = col("level") + (
            (col("station") == "C") & (col("cycle_number") == 3) & (col(
                "pass_number"
            ) == 4)
        ).cast(float) * 5
    )
    return Network(priors=PRIORS, rows=frame)


def test_a_draw_leaving_no_used_pass_reads_no_elevation(network: Network):
    """
    Asserts a held-out elevation is empty where the draw gives every used
    pass a count of zero.
    """
    assert isnan(
        network.held(
            counts = zeros(network.system.count, dtype=int),
            skip   = ["C"],
            used   = network.used("C", None)
        )
    )


def test_a_fit_that_never_settles_returns_its_last_estimate(
    monkeypatch : MonkeyPatch,
    network     : Network
):
    """
    Asserts a fit whose tolerance no step meets stops at its cap on
    reweightings and returns the elevations it reached, which match the
    settled fit's.
    """
    size = len(network.system.stations)

    with monkeypatch.context() as patched:
        patched.setattr(fits, "TOLERANCE", 0.0)
        capped = network.solve()[:size]

    assert capped == approx(network.solve()[:size], abs=TOLERANCE)


def test_a_gauge_held_out_reads_only_the_passes_reaching_an_anchor():
    """
    Asserts a gauge sharing some passes with the anchors and more with a
    gauge only it connects reads only the first, since the others carry no
    zero point.
    """
    held = Network(priors=PRIORS, rows=branched()).held_out(
        referenced("C"),
        resamples = 5,
        seed      = 1
    ).filter(col("station") == "C").row(0, named=True)

    assert held["passes"] == 10
    assert held["elevation"] == approx(ELEVATIONS["C"], abs=0.02)


def test_a_gauge_held_out_with_every_gauge_it_shares_a_pass_with_reads_nothing():
    """
    Asserts a gauge reads rows while the gauges it shares passes with stay
    in the fit, and none once `places` holds each of them out with it.
    """
    branch = Network(priors=PRIORS, rows=branched())

    assert branch.used("A", None).any()
    assert not branch.used("A", {"A": "North", "B": "North", "C": "North"}).any()


def test_a_gauge_sharing_no_pass_is_not_held_out(network: Network):
    """
    Asserts a gauge sharing no pass with another reads no held-out row.
    """
    held = network.held_out(
        referenced("F"),
        resamples = 5,
        seed      = 1
    )

    assert held.is_empty()


def test_a_held_out_anchor_reads_its_elevation_from_the_rest():
    """
    Asserts each anchor held out reads its elevation from the other anchor
    and the target beside it on every pass, whatever passes the target
    shares with a gauge no anchor crosses.
    """
    held = Network(priors=PRIORS, rows=branched()).held_out(
        PRIORS.select("elevation", "station"),
        resamples = 5,
        seed      = 1
    ).filter(col("station").is_in(ANCHORS))

    assert held["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in held["station"]],
        abs = 0.02
    )


def test_a_pass_drawn_no_times_keeps_zero_offset_and_tilt(network: Network):
    """
    Asserts a pass the draw gives no weight takes zero offset and tilt, and
    the others take theirs.
    """
    count     = network.system.count
    size      = len(network.system.stations)
    counts    = ones(count, dtype=int)
    counts[0] = 0
    solved    = network.solve(counts)

    assert not solved[[size, size + count]].any()
    assert abs(solved[size + 1:size + count]).max() > 0


def test_a_pass_stated_uncertain_moves_no_elevation():
    """
    Asserts the passes at `C` whose `scale` states a meter, two in three
    and each 0.1 m high, leave its fitted and held-out elevations where the
    passes stated to a centimeter put them.
    """
    rng  = default_rng(9)
    rows = []

    for index in range(60):
        offset = rng.normal(0, 0.05)

        for station, cross in {"A": -50.0, "B": 40.0, "C": 10.0}.items():
            loose = station == "C" and index % 3 > 0
            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : index,
                    "level"        : ELEVATIONS[station] + offset + 0.1 * loose,
                    "pass_number"  : 1,
                    "scale"        : 1.0 if loose else 0.01,
                    "station"      : station
                }
            )

    network = Network(priors=PRIORS, rows=DataFrame(rows))
    fitted  = network.fit(resamples=5, seed=1).filter(col("station") == "C")
    held    = network.held_out(
        referenced("C"),
        resamples = 5,
        seed      = 1
    ).filter(col("station") == "C")

    assert fitted["elevation"][0] == approx(ELEVATIONS["C"], abs=0.02)
    assert held["elevation"][0] == approx(ELEVATIONS["C"], abs=0.02)


def test_a_prior_that_is_no_anchor_places_no_gauge(network: Network):
    """
    Asserts a prior that is no anchor, as the lidar's, places no gauge.
    """
    lidar = Network(
        priors = concat(
            [
                network.priors,
                DataFrame(
                    {
                        "anchor"    : [False],
                        "elevation" : [ELEVATIONS["F"]],
                        "sigma"     : [0.03],
                        "station"   : ["F"]
                    }
                ).select(network.priors.columns)
            ]
        ),
        rows = network.rows
    )

    assert not lidar.fit(resamples=5, seed=1).filter(col("station") == "F")["placed"][0]


def test_a_reference_outside_the_interval_is_not_covered(network: Network):
    """
    Asserts a reference a meter off reads as not covered.
    """
    held = network.held_out(
        DataFrame({"elevation": [ELEVATIONS["E"] + 1.0], "station": ["E"]}),
        resamples = 20,
        seed      = 1
    )

    assert held.filter(col("station") == "E")["covered"][0] is False


def test_an_unconnected_latest_era_is_not_placed_through_an_earlier_era():
    """
    Asserts a gauge whose earlier era shares passes with anchors stays
    unplaced and unread when its post-change era crosses passes no anchor
    reaches.
    """
    change = Change(
        days     = Span(date(2024, 9, 27), date(2024, 10, 2)),
        kind     = Kind.SENSOR,
        name     = "Sensor raised",
        stations = ("C",)
    )
    rows = []

    for index in range(10):
        for station, cross in (("A", -30.0), ("B", 30.0), ("C", 10.0)):
            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : index,
                    "level"        : ELEVATIONS[station] + 0.05,
                    "pass_number"  : 1,
                    "scale"        : 0.01,
                    "station"      : station,
                    "time"         : datetime(2024, 9, 10 + index, 12, tzinfo=UTC)
                }
            )

    for index in range(5):
        rows.append(
            {
                "cross_track"  : 10.0,
                "cycle_number" : 20 + index,
                "level"        : 5.0,
                "pass_number"  : 2,
                "scale"        : 0.01,
                "station"      : "C",
                "time"         : datetime(2024, 10, 10 + index, 12, tzinfo=UTC)
            }
        )

    net = Network(
        changes = Changes(changes=[change]),
        priors  = PRIORS,
        rows    = DataFrame(rows)
    )
    fitted = (
        net.fit(resamples=5, seed=1)
           .filter(col("station") == "C")
           .row(0, named=True)
    )

    assert not fitted["placed"]
    assert isnan(fitted["elevation"])
    assert net.held_out(referenced("C"), resamples=5, seed=1).is_empty()


def test_anchor_prior_bootstrap_calibrates_intervals_under_datum_uncertainty():
    """
    Asserts perturbing active anchor prior targets inside bootstrap draws
    widens intervals and lifts empirical coverage toward nominal 95% when
    anchors carry real survey-datum uncertainty.
    """
    anchors = ("A1", "A2", "A3", "A4")
    across  = {
        "A1" : -40.0,
        "A2" : -15.0,
        "A3" : 20.0,
        "A4" : 45.0,
        "T1" : 5.0
    }
    sigma_a = 0.025
    priors  = DataFrame(
        {
            "anchor"    : [True] * 4,
            "elevation" : [0.0] * 4,
            "sigma"     : [sigma_a] * 4,
            "station"   : list(anchors)
        }
    )
    uncovered_pass_only = 0
    covered_calibrated  = 0
    trials              = 24

    for trial in range(trials):
        rng          = default_rng(100 + trial)
        z_true       = {station: float(rng.normal(0.0, sigma_a)) for station in anchors}
        z_true["T1"] = 2.0
        rows         = []

        for cycle in range(45):
            offset = float(rng.normal(0.0, 0.03))
            tilt   = float(rng.normal(0.0, 0.0002))

            for station, cross in across.items():
                rows.append(
                    {
                        "cross_track"  : cross,
                        "cycle_number" : cycle,
                        "level"        : z_true[station]
                                         + offset
                                         + tilt * cross
                                         + float(rng.normal(0.0, 0.008)),
                        "pass_number"  : 1,
                        "scale"        : 0.008,
                        "station"      : station
                    }
                )

        frame     = DataFrame(rows)
        pass_only = Network(priors=priors, rows=frame).fit(resamples=40, seed=trial)
        cal       = Network(
            calibrate_priors = True,
            priors           = priors,
            rows             = frame
        ).fit(resamples=40, seed=trial)
        row_p = pass_only.filter(col("station") == "T1").row(0, named=True)
        row_c = cal.filter(col("station") == "T1").row(0, named=True)

        assert row_c["high"] - row_c["low"] > row_p["high"] - row_p["low"]

        if not row_p["low"] <= 2.0 <= row_p["high"]:
            uncovered_pass_only += 1
        if row_c["low"] <= 2.0 <= row_c["high"]:
            covered_calibrated += 1

    assert covered_calibrated > trials - uncovered_pass_only
    assert covered_calibrated / trials >= 0.85


def test_half_swath_jump_improves_six_anchor_held_out_rms_and_coverage():
    """
    Asserts modeling the KaRIn left-versus-right half-swath offset jump
    reduces six-anchor held-out RMS and restores full 6/6 interval coverage
    when passes carry left/right phase jumps.
    """
    rng    = default_rng(61)
    across = {
        "A1" : -52.0,
        "A2" : -34.0,
        "A3" : -16.0,
        "A4" : 18.0,
        "A5" : 36.0,
        "A6" : 54.0
    }
    priors = DataFrame(
        {
            "anchor"    : [True] * 6,
            "elevation" : [0.0] * 6,
            "sigma"     : [0.015] * 6,
            "station"   : list(across)
        }
    )
    rows = []

    for cycle in range(60):
        offset = float(rng.normal(0.05, 0.03))
        tilt   = float(rng.normal(0.0, 0.0003))
        jump   = float(rng.normal(0.0, 0.08))

        for station, cross in across.items():
            signed = cross if cycle % 2 == 0 else -cross
            rows.append(
                {
                    "cross_track"  : signed,
                    "cycle_number" : cycle,
                    "level"        : offset
                                     + tilt * signed
                                     + jump * float(signed > 0)
                                     + float(rng.normal(0.0, 0.012)),
                    "pass_number"  : 1 + cycle % 2,
                    "scale"        : 0.012,
                    "station"      : station
                }
            )

    refs      = priors.select("station", "elevation")
    frame     = DataFrame(rows)
    base_held = Network(priors=priors, rows=frame).held_out(refs, resamples=80, seed=2)
    half_held = Network(
        priors     = priors,
        rows       = frame,
        sigma_half = RIDGE_HALF
    ).held_out(refs, resamples=80, seed=2)

    base_rms = float(sqrt(mean(array(base_held["elevation"].to_list()) ** 2)))
    half_rms = float(sqrt(mean(array(half_held["elevation"].to_list()) ** 2)))

    assert half_rms < base_rms * 0.6
    assert int(half_held["covered"].sum()) == 6


def test_holding_out_a_multi_era_gauge_excludes_every_era_and_place_mate():
    """
    Asserts holding out a multi-era gauge removes every era of that gauge
    and every era of its co-located place mate from the fit, so corrupted
    earlier eras and a shifted place-mate prior leave the held-out latest
    era elevation unmoved.
    """
    changes = Changes(
        changes = [
            Change(
                days     = Span(date(2024, 9, 27), date(2024, 10, 2)),
                kind     = Kind.SENSOR,
                name     = "Both sensors raised",
                stations = ("R", "U")
            ),
            Change(
                days     = Span(date(2025, 10, 20), date(2025, 10, 20)),
                kind     = Kind.SENSOR,
                name     = "Radar replaced",
                stations = ("R",)
            )
        ]
    )
    rng    = default_rng(19)
    across = {
        "A" : -40.0,
        "B" : 40.0,
        "R" : 15.0,
        "U" : 15.0
    }
    spans = [
        (datetime(2024, 8, 1, 12, tzinfo=UTC), 10, {"R": 4.2 + 5.0, "U": 4.1 + 5.0}),
        (datetime(2025, 1, 1, 12, tzinfo=UTC), 10, {"R": 5.3, "U": 5.1 + 5.0}),
        (datetime(2025, 11, 1, 12, tzinfo=UTC), 12, {"R": 5.09, "U": 5.1 + 5.0})
    ]
    rows  = []
    cycle = 0

    for start, count, truth in spans:
        for step in range(count):
            offset  = float(rng.normal(0, 0.05))
            instant = start + timedelta(days=step)

            for station in ("A", "B", "R", "U"):
                level = ELEVATIONS[station] if station in ELEVATIONS else truth[station]
                rows.append(
                    {
                        "cross_track"  : across[station],
                        "cycle_number" : cycle,
                        "level"        : level + offset + float(rng.normal(0, 0.005)),
                        "pass_number"  : 1,
                        "scale"        : 0.01,
                        "station"      : station,
                        "time"         : instant
                    }
                )

            cycle += 1

    priors = concat(
        [
            PRIORS,
            DataFrame(
                {
                    "anchor"    : [True],
                    "elevation" : [8.1],
                    "sigma"     : [0.01],
                    "station"   : ["U"]
                }
            ).select(PRIORS.columns)
        ]
    )
    places = {
        "A" : "Eastport",
        "B" : "Cutler",
        "R" : "Machias",
        "U" : "Machias"
    }
    net  = Network(changes=changes, priors=priors, rows=DataFrame(rows))
    away = net.away(places=places, station="R")
    held = net.held_out(
        DataFrame({"elevation": [5.09], "station": ["R"]}),
        places    = places,
        resamples = 5,
        seed      = 1
    ).row(0, named=True)
    used = net.used("R", places)

    assert away == ["R", "U"]
    assert sorted(net.system.eras[index] for index in net.indices(away)) == [
        ("R", 0),
        ("R", 1),
        ("R", 2),
        ("U", 0),
        ("U", 1)
    ]
    assert held["passes"] == 12
    assert held["elevation"] == approx(5.09, abs=0.02)
    assert set(net.system.owner[used].tolist()) == {net.system.eras.index(("R", 2))}


def test_inter_product_offset_eliminates_l2_cross_product_bias():
    """
    Asserts stream-specific `L3 - L2` offsets anchored by paired anchor
    observations remove systematic bias at an L2-only target and when an
    anchor is held out and scored from its L2 passes alone.
    """
    rng     = default_rng(53)
    anchors = ("A1", "A2", "A3", "A4", "A5", "A6")
    across  = {
        "A1" : -48.0,
        "A2" : -28.0,
        "A3" : -14.0,
        "A4" : 16.0,
        "A5" : 34.0,
        "A6" : 52.0,
        "T1" : 22.0
    }
    priors = DataFrame(
        {
            "anchor"    : [True] * 6,
            "elevation" : [0.0] * 6,
            "sigma"     : [0.015] * 6,
            "station"   : list(anchors)
        }
    )
    primary_rows, secondary_rows = [], []

    for cycle in range(60):
        stream = "reproc" if cycle < 30 else "forward"
        delta  = 0.0342 if stream == "reproc" else 0.0663
        offset = float(rng.normal(0.05, 0.03))
        tilt   = float(rng.normal(0.0, 0.0003))

        for station, cross in across.items():
            product = "l2" if station == "T1" else "l3"
            base_h  = (4.14 if station == "T1" else 0.0) + offset + tilt * cross
            primary_rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : cycle,
                    "level": base_h + (delta if product == "l3" else 0.0) + float(
                        rng.normal(0.0, 0.012)
                    ),
                    "pass_number" : 1,
                    "product"     : product,
                    "scale"       : 0.012,
                    "station"     : station,
                    "stream"      : stream
                }
            )
            if station in anchors:
                secondary_rows.append(
                    {
                        "cross_track"  : cross,
                        "cycle_number" : cycle,
                        "level"        : base_h + float(rng.normal(0.0, 0.012)),
                        "pass_number"  : 1,
                        "product"      : "l2",
                        "scale"        : 0.012,
                        "station"      : station,
                        "stream"       : stream
                    }
                )

    primary = DataFrame(primary_rows)
    paired  = Network.paired(
        anchors   = anchors,
        primary   = primary,
        secondary = DataFrame(secondary_rows)
    )
    fixed                = Network(priors=priors, rows=paired, sigma_delta=RIDGE_DELTA)
    single_level_guarded = Network(
        priors      = priors,
        rows        = primary,
        sigma_delta = RIDGE_DELTA
    )

    naive_t1 = Network(priors=priors, rows=primary).fit(resamples=10, seed=1).filter(
        col("station") == "T1"
    )["elevation"].item()
    fixed_t1 = fixed.fit(resamples=10, seed=1).filter(
        col("station") == "T1"
    )["elevation"].item()

    assert single_level_guarded.deltas() == {}
    assert single_level_guarded.system.globals.shape[1] == 0
    assert abs(naive_t1 - 4.14) > 0.035
    assert fixed_t1 == approx(4.14, abs=0.01)
    assert fixed.deltas()["reproc"] == approx(0.0342, abs=0.008)
    assert fixed.deltas()["forward"] == approx(0.0663, abs=0.008)


def test_monotone_squarem_converges_to_kkt_optimality_with_extended_basis():
    """
    Asserts the monotone SQUAREM solver reaches KKT optimality within
    `TOLERANCE` against the exact dense normal equations across the full
    pass basis (offset, tilt, half-swath jump, quadratic dilation) and
    stream-specific inter-product offsets, even with heavy outliers.
    """
    rng    = default_rng(41)
    across = {
        "A" : -48.0,
        "B" : -18.0,
        "C" : 14.0,
        "D" : 36.0,
        "E" : 54.0
    }
    primary_rows, secondary_rows = [], []

    for cycle in range(40):
        stream = "reproc" if cycle < 20 else "forward"
        delta  = 0.034 if stream == "reproc" else 0.066
        offset = float(rng.normal(0.06, 0.04))
        tilt   = float(rng.normal(0.0, 0.0003))
        jump   = float(rng.normal(0.0, 0.06))
        quad   = float(rng.normal(0.0, 6e-6))

        for station, cross in across.items():
            product = "l2" if station == "E" else "l3"
            signal  = (
                ELEVATIONS[station]
                + offset
                + tilt * cross
                + jump * float(cross > 0)
                + quad * cross ** 2
                + (delta if product == "l3" else 0.0)
            )
            glitch = 1.8 if station == "C" and cycle in (4, 19) else 0.0
            primary_rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : cycle,
                    "level"        : signal + glitch + float(rng.normal(0.0, 0.015)),
                    "pass_number"  : 1,
                    "product"      : product,
                    "scale"        : 0.015,
                    "station"      : station,
                    "stream"       : stream
                }
            )
            if station in ANCHORS:
                secondary_rows.append(
                    {
                        "cross_track"  : cross,
                        "cycle_number" : cycle,
                        "level"        : signal - delta + float(rng.normal(0.0, 0.015)),
                        "pass_number"  : 1,
                        "product"      : "l2",
                        "scale"        : 0.015,
                        "station"      : station,
                        "stream"       : stream
                    }
                )

    paired = Network.paired(
        anchors   = ANCHORS,
        primary   = DataFrame(primary_rows),
        secondary = DataFrame(secondary_rows)
    )
    net = Network(
        priors      = PRIORS,
        rows        = paired,
        sigma_delta = RIDGE_DELTA,
        sigma_half  = RIDGE_HALF,
        sigma_quad  = RIDGE_QUADRATIC
    )
    solved        = net.solved()
    system        = net.system
    data          = system.kind == 0
    res           = (system.response - system.design @ solved.parameters)[data]
    robust        = (FREEDOM + 1.0) / (FREEDOM + (res / system.sigma[data]) ** 2)
    weight        = 1.0 / system.sigma ** 2
    weight[data] *= system.multiplier * robust
    dense         = solve(
        (system.design.T @ diags_array(weight) @ system.design).toarray(),
        system.design.T @ (weight * system.response)
    )

    assert solved.converged
    assert solved.max_delta < TOLERANCE
    assert abs(solved.parameters - dense).max() < TOLERANCE
    assert net.deltas(solved.parameters)["reproc"] == approx(0.034, abs=0.01)
    assert net.deltas(solved.parameters)["forward"] == approx(0.066, abs=0.01)


def test_only_a_gauge_with_a_reference_is_held_out(network: Network):
    """
    Asserts a gauge missing from the references reads no held-out row, while
    a gauge with one reads whether it falls inside the interval.
    """
    held = network.held_out(
        referenced("C"),
        resamples = 20,
        seed      = 1
    )
    rows = {row["station"]: row for row in held.iter_rows(named=True)}

    assert rows["C"]["reference"] == ELEVATIONS["C"]
    assert rows["C"]["covered"] is not None
    assert "D" not in rows


def test_parallel_fit_and_held_out_match_inline(
    monkeypatch : MonkeyPatch,
    network     : Network
):
    """
    Asserts that dispatching resamples across the process pool in `fit` and
    `held_out` gives the exact same table as solving them inline.
    """
    references = DataFrame(
        {"elevation": [ELEVATIONS["C"], ELEVATIONS["D"]], "station": ["C", "D"]}
    )

    with monkeypatch.context() as patched:
        patched.setattr(fits, "PARALLEL", 10_000)
        serial_fit  = network.fit(resamples=12, seed=3)
        serial_held = network.held_out(references, resamples=12, seed=3)

    with monkeypatch.context() as patched:
        patched.setattr(fits, "PARALLEL", 4)
        parallel_fit  = network.fit(resamples=12, seed=3)
        parallel_held = network.held_out(references, resamples=12, seed=3)

    assert parallel_fit.equals(serial_fit)
    assert parallel_held.equals(serial_held)


def test_sensor_changes_split_a_gauge_into_per_era_elevations():
    """
    Asserts a physical sensor raise across `changes.toml` boundaries gives
    each `(station, era)` its own elevation column, recovers both pre-raise
    and post-raise elevations directly from the shared passes, reports the
    latest era in `fit`, and leaves held-out anchors uncontaminated by the
    raise step.
    """
    radar = "Hohonu_tide_Machias_radar"
    ultra = "Hohonu_tide_Machias_ultrasonic"
    rng   = default_rng(23)
    spans = [
        (
            datetime(2024, 9, 20, 12, tzinfo=UTC),
            13,
            {radar: 4.254, ultra: 4.181}
        ),
        (
            datetime(2025, 1, 1, 12, tzinfo=UTC),
            12,
            {radar: 5.307, ultra: 5.181}
        ),
        (
            datetime(2025, 11, 1, 12, tzinfo=UTC),
            12,
            {radar: 5.094, ultra: 5.181}
        )
    ]
    across = {
        "A"   : -40.0,
        "B"   : 40.0,
        radar : 15.0,
        ultra : 20.0
    }
    rows  = []
    cycle = 0

    for start, count, truth in spans:
        for step in range(count):
            offset  = float(rng.normal(0, 0.05))
            instant = start + timedelta(days=step)

            for station in ("A", "B", radar, ultra):
                level = ELEVATIONS[station] if station in ELEVATIONS else truth[station]
                rows.append(
                    {
                        "cross_track"  : across[station],
                        "cycle_number" : cycle,
                        "level"        : level + offset + float(rng.normal(0, 0.004)),
                        "pass_number"  : 1,
                        "scale"        : 0.01,
                        "station"      : station,
                        "time"         : instant
                    }
                )

            cycle += 1

    net       = Network(priors=PRIORS, rows=DataFrame(rows))
    solved    = net.solve()[:len(net.system.eras)]
    recovered = dict(zip(net.system.eras, solved, strict=True))
    fitted    = {
        row["station"]: row
        for row in net.fit(resamples=5, seed=1).iter_rows(named=True)
    }
    held = net.held_out(
        PRIORS.select("elevation", "station"),
        resamples = 5,
        seed      = 1
    )

    assert net.system.eras == [
        ("A", 0),
        ("B", 0),
        (radar, 0),
        (radar, 1),
        (radar, 2),
        (ultra, 0),
        (ultra, 1)
    ]
    assert recovered[(ultra, 1)] - recovered[(ultra, 0)] == approx(1.000, abs=0.015)
    assert recovered[(radar, 1)] - recovered[(radar, 0)] == approx(1.053, abs=0.015)
    assert recovered[(radar, 2)] - recovered[(radar, 1)] == approx(-0.213, abs=0.015)
    assert fitted[radar]["elevation"] == approx(5.094, abs=0.015)
    assert fitted[radar]["passes"] == 12
    assert fitted[ultra]["elevation"] == approx(5.181, abs=0.015)
    assert fitted[ultra]["passes"] == 24
    assert held["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in held["station"]],
        abs = 0.015
    )


def test_the_elevations_are_recovered_and_the_unreached_gauge_is_marked(
    network: Network
):
    """
    Asserts each placed gauge reads its elevation to a centimeter, inside
    its interval, while `F`, which no anchor reaches, is not placed and
    reads no elevation.
    """
    fitted = network.fit(resamples=20, seed=1).sort("station")

    for row in fitted.filter(col("placed")).iter_rows(named=True):
        assert row["elevation"] == approx(ELEVATIONS[row["station"]], abs=0.01)
        assert row["low"] <= row["elevation"] <= row["high"]

    unreached = fitted.filter(col("station") == "F").row(0, named=True)

    assert not unreached["placed"]
    assert isnan(unreached["elevation"])


@mark.parametrize(
    ("seed", "skip", "tilted"),
    [(None, (), False), (3, ("C",), False), (None, (), True), (5, ("A",), True)],
    ids = [
        "every pass", "passes drawn and a gauge left out",
        "noisy tilted passes", "noisy tilted passes drawn and an anchor left out"
    ]
)
def test_the_solve_matches_the_reweighted_normal_equations(
    network : Network,
    seed    : int | None,
    skip    : tuple[str, ...],
    tilted  : bool
):
    """
    Asserts the elevations equal those of the Student's t reweighting over
    the whole design's normal equations, to 0.02 centimeter, the reference
    running past the fit's stop.
    """
    net    = network if tilted else Network(priors=PRIORS, rows=branched())
    system = net.system
    size   = len(system.stations)
    data   = system.kind == 0
    counts = None if seed is None else default_rng(seed).integers(
        0,
        3,
        size = system.count
    )
    weight = 1 / system.sigma ** 2

    if counts is not None:
        weight[data] *= counts[system.passes[data]]

    weight[
        isin(system.owner, [system.stations.index(one) for one in skip])
        & (system.kind < 2)
    ] = 0

    robust = ones(data.sum())
    theta  = zeros(system.design.shape[1])

    for _ in range(100 * ITERATIONS):
        used        = weight.copy()
        used[data] *= robust
        moved       = solve(
            (system.design.T @ diags_array(used) @ system.design).toarray(),
            system.design.T @ (used * system.response)
        )
        before, theta = theta, moved

        if abs(moved[:size] - before[:size]).max() < TOLERANCE / 100:
            break

        robust = (FREEDOM + 1) / (
            FREEDOM + (
                (system.response - system.design @ theta)[data] / system.sigma[data]
            ) ** 2
        )

    assert net.solve(counts, skip=skip)[:size] == approx(theta[:size], abs=2e-4)


def test_the_gauges_at_one_place_are_held_out_together(network: Network):
    """
    Asserts a gauge held out names every gauge at its place and no other,
    the gauge alone where it has none, and that the rows used are the
    gauge's own.
    """
    places = {"A": "North", "B": "North", "C": "South"}

    assert network.away(places=places, station="A") == ["A", "B"]
    assert network.away(places=places, station="C") == ["C"]
    assert network.away(places=places, station="D") == ["D"]
    assert network.away(places=None, station="A") == ["A"]

    used = network.used("C", places)

    assert used.any()
    assert not (used & (network.system.owner != network.system.stations.index(
        "C"
    ))).any()


def test_the_gauges_at_the_held_out_place_stay_out_of_the_fit():
    """
    Asserts a gauge held out reads its elevation without the gauges at its
    place, whose own anchor prior, 3 m from where its readings sit, would
    otherwise move the offsets the elevation is read through.
    """
    priors = concat(
        [
            PRIORS,
            DataFrame(
                {
                    "anchor"    : True,
                    "sigma"     : 0.01,
                    "elevation" : [ELEVATIONS["C"] + 3],
                    "station"   : ["C"]
                }
            )
        ],
        how = "diagonal"
    )
    held = Network(priors=priors, rows=branched()).held_out(
        referenced("A"),
        places    = {"A": "North", "C": "North"},
        resamples = 5,
        seed      = 1
    ).filter(col("station") == "A").row(0, named=True)

    assert held["elevation"] == approx(ELEVATIONS["A"], abs=0.02)


def test_the_held_out_elevation_is_read_from_the_rest(network: Network):
    """
    Asserts each target held out reads its elevation to 2 cm from the rest
    of the network, inside its interval.
    """
    held = network.held_out(
        DataFrame(
            {"station": list(ELEVATIONS), "elevation": list(ELEVATIONS.values())}
        ),
        resamples = 20,
        seed      = 1
    ).filter(col("station").is_in(["C", "D", "E"]))

    assert held["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in held["station"]],
        abs = 0.02
    )
    assert held.filter(col("low") > col("elevation")).is_empty()
    assert held.filter(col("high") < col("elevation")).is_empty()


def test_the_intervals_have_width(network: Network):
    """
    Asserts each placed elevation's interval is wider than a point.
    """
    fitted = network.fit(resamples=20, seed=1).filter(col("placed"))

    assert (fitted["high"] > fitted["low"]).all()


def test_the_only_anchor_is_not_held_out(network: Network):
    """
    Asserts the one anchor, held out, leaves no anchor to reach, so it reads
    no held-out row.
    """
    held = Network(priors=network.priors.head(1), rows=network.rows).held_out(
        referenced("A"),
        resamples = 5,
        seed      = 1
    )

    assert held.is_empty()


def test_the_tilt_is_fitted_across_the_swath():
    """
    Asserts the elevations and the held-out ones hold where each gauge keeps
    one side of the swath on every pass, as a gauge does, so a tilt left out
    would shift each by its distance across.
    """
    rng    = default_rng(11)
    across = {
        "A" : -50.0,
        "B" : 40.0,
        "C" : 10.0,
        "D" : -20.0,
        "E" : 55.0
    }
    rows = []

    for index in range(30):
        offset, tilt = rng.normal(0, 0.05), 0.0008 * (-1) ** index

        for station, cross in across.items():
            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : index,
                    "pass_number"  : 1,
                    "scale"        : 0.01,
                    "level": ELEVATIONS[station] + offset + tilt * cross + rng.normal(
                        0,
                        0.001
                    ),
                    "station": station
                }
            )

    tilted = Network(priors=PRIORS, rows=DataFrame(rows))
    fitted = tilted.fit(resamples=5, seed=1)
    held   = tilted.held_out(
        DataFrame(
            {"station": list(across), "elevation": [ELEVATIONS[one] for one in across]}
        ),
        resamples = 5,
        seed      = 1
    ).filter(col("station").is_in(["C", "D", "E"]))

    assert fitted["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in fitted["station"]],
        abs = 0.01
    )
    assert held["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in held["station"]],
        abs = 0.02
    )
