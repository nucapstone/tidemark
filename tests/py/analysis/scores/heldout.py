"""
Pins how `HeldOut` scores each setting at the anchors, covering the network
offset each anchor held out is read against, the statistics each score
carries for one anchor and across every anchor at once, the standard error
resampling whole tracks gives, and the settings chosen within each group
of gauges.
"""

from common.scores import SITES
from math          import sqrt
from numpy         import median, std
from numpy.random  import default_rng
from polars        import DataFrame, Int64, col, concat, lit, when
from pytest        import approx, fixture, mark

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.scores.heldout  import HeldOut
from tidemark.sources.gauges.frames    import KEY

pytestmark = mark.usefixtures("data")

# Each anchor's residuals in meters under setting 1, two passes on each of
# two tracks, so its median is the mean of its two middle residuals.
RESIDUALS = {
    "NWLON_8410140" : [0.10, 0.12, 0.08, 0.10],
    "NWLON_8411060" : [0.20, 0.22, 0.18, 0.20],
    "NWLON_8413320" : [0.30, 0.32, 0.28, 0.30],
    "NWLON_8418150" : [0.40, 0.42, 0.38, 0.40],
    "NWLON_8419870" : [0.50, 0.52, 0.48, 0.50]
}


@fixture
def held() -> HeldOut:
    """
    Scores the anchors' residuals beside one pass at a gauge the score
    leaves out.
    """
    rows = [
        {
            "cycle_number" : cycle,
            "pass_number"  : 10 + cycle % 2,
            "residual"     : residual,
            "setting"      : 1,
            KEY            : station
        }
        for station, residuals in RESIDUALS.items()
        for cycle, residual in enumerate(residuals)
    ]

    return HeldOut(
        config    = PipelineConfig(),
        default   = 1,
        residuals = DataFrame(
            [*rows, {**rows[0], "residual": 9.0, KEY: "Hohonu_tide_Bath_ME"}]
        ),
        sites = SITES
    )


def test_a_setting_keeping_too_few_passes_at_a_gauge_is_left_out(held: HeldOut):
    """
    Asserts that a setting keeping under half the passes the default keeps
    at one anchor, none at one, or none of the one pass it keeps at Bath,
    is neither scored nor chosen, whereas one keeping half of them at every
    gauge is.
    """
    def copied(kept: dict[str, int], setting: int) -> DataFrame:
        """
        Copies the default's residuals under `setting`, keeping at each
        gauge `kept` names only that many of its passes.
        """
        return (
            held.residuals.with_columns(setting=lit(setting, Int64))
                .filter(
                    col("cycle_number")
                    < col(KEY).replace_strict(kept, default=4, return_dtype=Int64)
                )
        )

    swept = HeldOut(
        config    = held.config,
        default   = 1,
        residuals = concat(
            [
                held.residuals,
                copied({"NWLON_8410140": 1}, 2),
                copied({"NWLON_8411060": 0}, 3),
                copied({"NWLON_8410140": 2}, 4),
                copied({"Hohonu_tide_Bath_ME": 0}, 5)
            ]
        ),
        sites = SITES
    )

    assert swept.covered.to_list() == [1, 4]
    assert (
        swept.scores["setting"]
        .unique()
        .sort()
        .to_list()
    ) == [1, 4]
    assert set(swept.chosen["setting"]) <= {1, 4}


def test_a_spread_gauge_is_scored_by_the_spread_of_its_residuals(held: HeldOut):
    """
    Asserts that a gauge `spread_gauges` names takes the standard deviation
    of its residuals, whatever their mean, beside the passes it rests on and
    its datum, its median residual less the median of the anchors' medians,
    and its standard error, which resamples its tracks the same way on a
    second call.
    """
    bath = held.residuals.filter(station="NWLON_8410140").with_columns(
        residual = col("residual") + 5.0,
        station  = lit("Hohonu_tide_Bath_ME")
    )
    spread = HeldOut(
        config    = held.config,
        default   = 1,
        residuals = (
            held.residuals.filter(col(KEY) != "Hohonu_tide_Bath_ME")
                .vstack(bath)
        ),
        sites = SITES
    )
    row = spread.spreads.row(0, named=True)

    assert row[KEY] == "Hohonu_tide_Bath_ME"
    assert row["passes"] == 4
    assert row["spread"] == approx(0.0163, abs=1e-4)
    assert row["datum"] == approx(5.10 - 0.30)
    assert spread.error(1, "Hohonu_tide_Bath_ME", datum=True) > 0
    assert row["error"] == spread.error(1, "Hohonu_tide_Bath_ME") > 0
    assert spread.error(1, "Hohonu_tide_Bath_ME") == spread.error(
        1,
        "Hohonu_tide_Bath_ME"
    )


def test_an_anchor_s_score_reads_its_departures_from_the_offset(held: HeldOut):
    """
    Asserts that an anchor's score holds the root-mean-square, the mean,
    the median, and the standard deviation of its residuals less its offset,
    beside the passes they rest on.
    """
    row       = held.scores.filter(station="NWLON_8410140").row(0, named=True)
    departure = [residual - 0.35 for residual in RESIDUALS["NWLON_8410140"]]

    assert row["passes"] == 4
    assert row["mean"] == approx(-0.25)
    assert row["datum"] == approx(-0.25)
    assert row["rms"] == approx(sqrt(sum(value**2 for value in departure) / 4))
    assert row["deviation"] == approx(0.0163, abs=1e-4)


@mark.parametrize(
    ("bath", "machias", "river"),
    [
        (
            (0.02, 0.03),
            (0.01, 0.03),
            [(1, 2, True), (1, 2, True), (1, 2, True)]
        ),
        (
            (0.02, 0.03),
            (0.10, 0.01),
            [(2, 2, False), (1, 2, True), (1, 2, False)]
        )
    ]
)
def test_each_group_takes_the_setting_its_other_sites_score_best(
    bath    : tuple[float, float],
    machias : tuple[float, float],
    river   : list[tuple[int, int, bool]]
):
    """
    Asserts that each open-coast anchor held out takes the setting the
    other open-coast anchors score best, which improves on the setting every
    other anchor scores best, and that Bath and both sensors at Machias, the
    latter held out together, take the setting the other site's spread is
    least under beside the setting of least network score, setting 2, each
    river gauge improving on it only where its own spread is less.

    Bath's and the Machias ultrasonic sensor's amplitudes in meters under
    settings 1 and 2 are `bath` and `machias`, and the Machias radar's
    1.5 cm and 2.5 cm, so where the ultrasonic sensor favors setting 2,
    the radar held out apart from it would take setting 2 on Bath and the
    ultrasonic sensor together, whereas held out with it the radar takes
    setting 1 on Bath alone.
    """
    config     = PipelineConfig()
    amplitudes = {
        "Hohonu_tide_Bath_ME"            : bath,
        "Hohonu_tide_Machias_ultrasonic" : machias,
        "Hohonu_tide_Machias_radar"      : (0.015, 0.025)
    } | {
        station: (0.01, 0.05) if station in config.open_anchors else (0.08, 0.02)
        for station in config.scored_anchors
    }
    noise   = [1.0, -1.0, 2.0, -2.0]
    grouped = HeldOut(
        config    = config,
        default   = 1,
        residuals = DataFrame(
            [
                {
                    "cycle_number" : cycle,
                    "pass_number"  : 10 + cycle % 2,
                    "residual"     : 0.2 + value * amplitude[setting - 1],
                    "setting"      : setting,
                    KEY            : station
                }
                for setting in (1, 2)
                for station, amplitude in amplitudes.items()
                for cycle, value in enumerate(noise)
            ]
        ),
        sites = SITES
    )
    rows = grouped.grouped

    assert rows.select(KEY, "group", "measure").rows() == [
        ("Hohonu_tide_Bath_ME", "river", "spread"),
        ("Hohonu_tide_Machias_radar", "river", "spread"),
        ("Hohonu_tide_Machias_ultrasonic", "river", "spread"),
        ("NWLON_8410140", "open", "rms"),
        ("NWLON_8411060", "open", "rms"),
        ("NWLON_8413320", "open", "rms")
    ]
    assert rows.select("setting", "network_setting", "improves").rows() == [
        *river,
        (1, 2, True),
        (1, 2, True),
        (1, 2, True)
    ]
    assert rows.filter(group="river")["score"].to_list() == [
        grouped.spreads.filter(setting=setting, station=station)["spread"].item()
        for station, setting in (
            rows.filter(group="river")
                .select(KEY, "setting")
                .rows()
        )
    ]


def test_each_anchor_is_read_against_the_median_of_the_others_medians(held: HeldOut):
    """
    Asserts that each anchor's offset is the median of the four other
    anchors' median residuals, and that a gauge outside the anchors sets no
    offset and takes no score.
    """
    offsets = dict(
        (
            held.anchored.unique(KEY)
                .select(KEY, "offset")
                .iter_rows()
        )
    )

    assert offsets == approx(
        {
            "NWLON_8410140" : 0.35,
            "NWLON_8411060" : 0.35,
            "NWLON_8413320" : 0.30,
            "NWLON_8418150" : 0.25,
            "NWLON_8419870" : 0.25
        }
    )
    assert "Hohonu_tide_Bath_ME" not in held.scores[KEY].to_list()


def test_every_score_carries_the_standard_error_its_gauge_takes(held: HeldOut):
    """
    Asserts that each row of the scores, the network's included, carries the
    standard error `error` gives it, and that Bath, holding one pass, takes
    no spread and no standard error.
    """
    assert held.scores["error"].to_list() == [
        held.error(setting, station)
        for setting, station in held.scores.select("setting", KEY).iter_rows()
    ]
    assert held.spreads.select("spread", "error").rows() == [(None, None)]


def test_the_datum_s_standard_error_is_the_spread_of_resampled_medians(held: HeldOut):
    """
    Asserts that the datum's standard error at Eastport is the standard
    deviation of the median departure over resamples drawing its two tracks
    whole from the generator seeded with the seed, the setting, and the key.
    """
    departures = held.departures.filter(station="NWLON_8410140").sort("pass_number")
    tracks     = [
        part["departure"].to_list() for part in departures.partition_by("pass_number")
    ]
    medians = [
        median([departure for track in draw for departure in tracks[track]])
        for draw in default_rng([0, 1, *b"NWLON_8410140"]).integers(2, size=(1000, 2))
    ]

    assert held.error(1, "NWLON_8410140", datum=True) == approx(std(medians, ddof=1))


def test_the_network_score_pools_every_anchor_s_departures(held: HeldOut):
    """
    Asserts that the row whose gauge is empty pools the departures of every
    anchor into one score, its passes the sum of theirs.
    """
    network = held.scores.filter(held.scores[KEY].is_null()).row(0, named=True)

    assert network["passes"] == 20
    assert network["rms"] == approx(sqrt((held.anchored["departure"] ** 2).mean()))


def test_the_setting_chosen_for_an_anchor_never_reads_its_own_residuals(held: HeldOut):
    """
    Asserts that each anchor held out takes the setting the other anchors
    score best, so Eastport keeps setting 1 though setting 2 fits Eastport
    alone exactly, and that the score it carries is that setting's score
    at Eastport.
    """
    exact = held.residuals.with_columns(
        residual = (
            when(col(KEY) != "NWLON_8410140")
            .then(col("residual") + 0.05 * (-1) ** col("cycle_number"))
            .otherwise(0.35)
        ),
        setting = col("setting") + 1
    )
    both = HeldOut(
        config    = held.config,
        default   = 1,
        residuals = held.residuals.vstack(exact),
        sites     = SITES
    )
    eastport = both.chosen.filter(station="NWLON_8410140").row(0, named=True)

    assert eastport["setting"] == 1
    assert eastport["rms"] == approx(
        both.scores.filter(setting=1, station="NWLON_8410140")["rms"].item()
    )
    assert both.scores.filter(setting=2, station="NWLON_8410140")["rms"].item() < (
        eastport["rms"]
    )


def test_the_standard_error_resamples_whole_tracks_and_repeats_with_its_seed(
    held: HeldOut
):
    """
    Asserts that the standard error is positive where the tracks differ, the
    same on a second call, and none where one track holds every pass alike,
    since every resample then draws the same root-mean-square.
    """
    alike = HeldOut(
        config    = held.config,
        default   = 1,
        residuals = held.residuals.with_columns(pass_number=10, residual=0.35),
        sites     = SITES
    )

    assert held.error(1, "NWLON_8410140") > 0
    assert held.error(1, "NWLON_8410140") == held.error(1, "NWLON_8410140")
    assert alike.error(1, "NWLON_8410140") == approx(0.0)
    assert held.error(1) > 0

