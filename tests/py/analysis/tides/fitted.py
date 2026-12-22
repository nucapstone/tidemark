"""
Pins what the tide page sets out from the tide fit the package ships, the
check against NOAA's constants, the departures over records as short as the
low-cost gauges', the miss across each gap, the fit against the FES tide,
and the passes the window leaves unpaired.
"""

from itertools import batched
from math      import sqrt
from polars    import col, lit
from pytest    import Subtests, approx, fixture, mark, param

from tidemark.analysis.matchup.comparison import PORTLAND
from tidemark.analysis.tides.fitted       import FORE_RIVER, Tides
from tidemark.analysis.tides.frames       import CHECKED
from tidemark.site.docs.outputs           import Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY

MINUS = "\N{MINUS SIGN}"


def captioned(text: str) -> dict[str, Table]:
    """
    Reads each table in `text` under the caption above it.
    """
    return {
        caption: Table.read(table) for caption, table in batched(text.split("\n\n"), 2)
    }


@fixture(scope="module")
def tides() -> Tides:
    """
    Reads the tide fit the package ships once for every case that only reads
    it.
    """
    return Tides.shipped()


def test_drift_pairs_each_gap_by_length_when_trial_counts_coincide(tides: Tides):
    """
    Pins that two gap lengths with the same trial counts pair by length, in
    reverse order too, so a drift names only the error that moved.
    """
    gaps = (
        tides.gaps.head(2)
             .with_columns(col("anchors").first(), col("trials").first())
    )
    live = gaps.reverse().with_columns(rmsd=col("rmsd") + 0.125)

    assert tides.model_copy(update={"gaps": gaps}).drift(
        tides.model_copy(update={"gaps": live})
    ) == [
        "gaps holds 2 rows in the package and 2 in a rebuild, the two sharing 0",
        "  2 rows moved, rmsd by up to 0.125"
    ]


@mark.parametrize(
    ("hours", "said"),
    [
        param(0.5, "30 min", id="minutes"),
        param(6, "6 h", id="hours"),
        param(336, "14 d", id="days")
    ]
)
def test_a_gap_reads_in_minutes_hours_or_days(hours: float, said: str):
    """
    Asserts that a length of stretch reads in minutes under an hour, in
    hours under a day, and in days beyond.
    """
    assert Tides.gap(hours) == said


def test_the_check_lists_each_station_and_constituent_by_label(
    catalog : Catalog,
    tides   : Tides
):
    """
    Asserts that the check holds one row for each NOAA station and
    constituent in the order of the station's label and then the
    constituent, each amplitude in centimeters beside its difference in
    millimeters and each phase lag beside its difference in degrees, under
    the headers the page sets.
    """
    [(caption, table)] = captioned(tides.checked(catalog)).items()

    labels = dict(
        (
            catalog.labeled(tides.references[KEY])
                   .select(KEY, "label")
                   .rows()
        )
    )
    first = (
        tides.references.with_columns(label=col(KEY).replace_strict(labels))
             .sort("label", "constituent")
             .row(0, named=True)
    )

    assert "amplitude in centimeters and its difference in millimeters" in caption
    assert table.headers == [
        "Station", "Constituent", "Amplitude", "NOAA",
        "Difference", "Phase", "NOAA", "Difference"
    ]
    assert len(table.rows) == len(tides.references)
    assert [row[1] for row in table.rows[: len(CHECKED)]] == CHECKED
    assert table.rows[0] == [
        first["label"],
        first["constituent"],
        f"{first['amplitude'] * 100:.1f}",
        f"{first['noaa_amplitude'] * 100:.1f}",
        f"{first['amplitude_difference'] * 1000:.1f}".replace("-", MINUS),
        f"{first['phase']:.1f}",
        f"{first['noaa_phase']:.1f}",
        f"{first['phase_difference']:.2f}".replace("-", MINUS)
    ]


@mark.parametrize("spans", [param(False, id="alike"), param(True, id="ranging")])
def test_the_match_names_each_station_and_the_largest_difference(
    catalog  : Catalog,
    spans    : bool,
    subtests : Subtests,
    tides    : Tides
):
    """
    Asserts that the sentence the check opens on names every NOAA station
    by its label and the largest difference in amplitude and in phase across
    them, beside the calendar years each fit covers, as one count where
    every station covers as many and as a range where they differ.
    """
    years = tides.references.with_columns(
        years = lit(5) + (col(KEY) == col(KEY).first()).cast(int) * int(spans)
    )
    sentence = tides.model_copy(update={"references": years}).matched(catalog)
    largest  = years["amplitude_difference"].abs().max() * 1000

    assert ("5 to 6 calendar years" if spans else "5 calendar years") in sentence

    for label in catalog.labeled(years[KEY])["label"]:
        with subtests.test(label=label):
            assert label in sentence

    assert f"within {largest:.1f} mm" in sentence


@mark.parametrize(
    ("at", "column", "scale", "unit"),
    [
        param(0, "amplitude_rmsd", 1000, "millimeters", id="amplitude"),
        param(1, "phase_rmsd", 1, "degrees", id="phase")
    ]
)
def test_the_short_records_pool_each_constituent_across_the_stations(
    at      : int,
    catalog : Catalog,
    column  : str,
    scale   : int,
    tides   : Tides,
    unit    : str
):
    """
    Asserts that each table of short records holds one row for each gauge
    in the order of its record's length, each constituent's departure the
    root-mean-square of the stations' departures, in millimeters for the
    amplitude and in degrees for the phase as its caption says, beside the
    fewest stretches any station fits.
    """
    caption, table = list(captioned(tides.short(catalog)).items())[at]

    first  = tides.shortened.sort("days").row(0, named=True)
    rows   = tides.shortened.filter(col("gauge") == first["gauge"])
    pooled = sqrt(rows.filter(col("constituent") == "M2")[column].pow(2).mean()) * scale
    days   = [int(row[1].replace(",", "")) for row in table.rows]

    assert caption.endswith(f"in {unit}.")
    assert ("amplitude" if at == 0 else "phase lag") in caption
    assert table.headers == ["Gauge", "Days", "Stretches", *CHECKED]
    assert len(table.rows) == tides.shortened["gauge"].n_unique()
    assert days == sorted(days)
    assert table.rows[0][1] == str(first["days"])
    assert table.rows[0][2] == str(rows["stretches"].min())
    assert table.rows[0][3 + CHECKED.index("M2")] == f"{pooled:.1f}"


def test_the_drawing_reads_the_numbers_the_tables_set_out(
    catalog : Catalog,
    tides   : Tides
):
    """
    Asserts that what the site's tide figures draw holds one entry for each
    station and constituent, each gauge and constituent, and each length of
    stretch, each value the one the page's tables write for it, beside each
    constituent's period in hours.
    """
    drawn     = tides.drawn(catalog)
    [checked] = [table.rows for table in captioned(tides.checked(catalog)).values()]
    short, _  = [table.rows for table in captioned(tides.short(catalog)).values()]
    missed    = Table.read(tides.missed).rows
    first     = {column: values[0] for column, values in drawn["short"].items()}

    assert len(drawn["checked"]) == len(checked)
    assert len(drawn["short"]["label"]) == len(short) * len(CHECKED)
    assert len(drawn["gaps"]) == len(missed)
    assert f"{drawn['checked'][0]['amplitude']:.1f}".replace(
        "-",
        MINUS
    ) == checked[0][4]
    assert f"{drawn['checked'][0]['noaa_amplitude']:.1f}" == checked[0][3]
    assert f"{drawn['checked'][0]['noaa_phase']:.1f}" == checked[0][6]
    assert {row["station"] for row in drawn["checked"]} == set(tides.references[KEY])
    assert list(drawn["periods"]) == CHECKED
    assert drawn["periods"]["S2"] == approx(12)
    assert (
        first["label"],
        f"{first['amplitude']:.1f}"
    ) == (short[0][0], short[0][3 + CHECKED.index(first["constituent"])])
    assert f"{drawn['gaps'][0]['line']:.1f}" == missed[0][3]


@mark.parametrize("errored", [param(True, id="errored"), param(False, id="unerrored")])
def test_the_unpaired_passes_count_those_the_tide_reads(errored: bool, tides: Tides):
    """
    Asserts that the paragraph on the passes the window leaves unpaired
    counts them, those the tide reads, and those among them taking an error
    beside the median error, and names no median where none takes one.
    """
    outages = (
        tides.outages if errored
        else tides.outages.with_columns(tide_error=lit(None, float))
    )
    said = tides.model_copy(update={"outages": outages}).unpaired
    read = outages.filter(col("tide_level_navd88").is_not_null())

    assert f"leaves {len(outages):,} passes unpaired" in said
    assert f"Of those, {read['tide_error'].count():,} span" in said
    assert ("median error" in said) == errored


def test_the_fes_check_lists_each_gauge_by_label(catalog: Catalog, tides: Tides):
    """
    Asserts that the table of the fit against the FES tide holds one row for
    each gauge, ordered by its label, the mean difference in centimeters and
    its standard deviation in millimeters beside the passes.
    """
    table = Table.read(tides.differed(catalog))
    first = (
        tides.modeled.join(catalog.labeled(tides.modeled[KEY]), on=KEY)
             .sort("label")
             .row(0, named=True)
    )

    assert table.headers == ["Gauge", "Passes", "Mean", "Standard Deviation"]
    assert len(table.rows) == len(tides.modeled)
    assert table.rows[0] == [
        first["label"],
        f"{first['passes']:,}",
        Tides.said(first["offset"] * 100),
        Tides.said(first["deviation"] * 1000)
    ]


def test_the_fes_contrast_reads_fore_river_and_portland_from_modeled(tides: Tides):
    """
    Asserts that the paragraph beneath the FES tide table states Fore
    River's and Portland's standard deviations in millimeters to a tenth as
    the modeled table holds them.
    """
    by_gauge = {
        row[KEY]: row["deviation"] * 1000
        for row in tides.modeled.select(KEY, "deviation").to_dicts()
    }

    assert (
        f"Fore River reaches {Tides.said(by_gauge[FORE_RIVER])} mm a few "
        f"kilometers from Portland's {Tides.said(by_gauge[PORTLAND])} mm"
    ) in tides.contrasted


def test_the_miss_lists_each_length_beside_the_straight_line(tides: Tides):
    """
    Asserts that the table of misses holds one row for each length of
    stretch, shortest first, the tide's miss and the straight line's in
    centimeters beside the stretches hidden.
    """
    table    = Table.read(tides.missed)
    shortest = tides.gaps.sort("gap_hours").row(0, named=True)

    assert table.headers == ["Gap", "Stretches", "Tide Reading", "Straight Line"]
    assert len(table.rows) == len(tides.gaps)
    assert table.rows[0] == [
        Tides.gap(shortest["gap_hours"]),
        f"{shortest['trials']:,}",
        f"{shortest['rmsd'] * 100:.1f}",
        f"{shortest['line_rmsd'] * 100:.1f}"
    ]
