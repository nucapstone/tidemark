"""
Pins `Findings`, how far SWOT departs from the gauges the package ships,
covering the tables it reads back, the gauges they leave out, the rows the
fewest passes keep, the samples the ledger counts, what the site's spread
and jumps figures draw from them, the jumps tables the jumps page sets, and
the samples a rebuild from a record reads.
"""

from common.series       import utc
from contextlib          import nullcontext
from importlib.resources import files
from polars              import DataFrame, col, max_horizontal, min_horizontal
from pytest              import MonkeyPatch, fixture, mark, param
from tomllib             import loads
from types               import SimpleNamespace

from tidemark.analysis.geodesy.motion     import MidasTable, Velocity
from tidemark.analysis.matchup.changes    import Changes
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.findings   import Findings
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.gauges.series       import ErddapSeries
from tidemark.sources.storage.store       import Snapshot
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.samples        import Samples


@fixture(scope="module")
def findings() -> Findings:
    """
    Reads the findings the package ships.
    """
    return Findings.shipped()


@fixture(scope="module")
def labels(catalog: Catalog, comparison: Comparison) -> DataFrame:
    """
    Separates out the label the site gives each gauge beside its key.
    """
    return comparison.labels(catalog)


@mark.parametrize("table", list(Findings.model_fields))
def test_the_shipped_findings_hold_each_table_its_schema_checks(
    findings : Findings,
    table    : str
):
    """
    Asserts that each table the package ships validates against the schema
    its field names, and that the files sit in the `tables` folder beside
    the matchup steps.
    """
    shipped = getattr(findings, table)

    assert Findings.schemas()[table].validate(shipped).equals(shipped)
    assert Findings.folder().parts[-2:] == ("matchup", "tables")


def centimeters(said: str) -> float:
    """
    Reads the number a cell or a line of the jumps page opens on, a length
    in centimeters written with a true minus sign.
    """
    return float(said.partition(" ")[0].replace("\N{MINUS SIGN}", "-"))


@mark.parametrize(
    ("table", "passes"),
    [
        param("departures", ["passes"], id="departures"),
        param("jumps", ["before", "after"], id="jumps"),
        param("spreads", ["passes"], id="spreads")
    ]
)
def test_every_shipped_row_rests_on_the_fewest_passes(
    findings : Findings,
    passes   : list[str],
    table    : str
):
    """
    Asserts that no row of any table rests on fewer passes than `min_passes`
    sets by default, on either side of a change for a jump.
    """
    shipped = getattr(findings, table)

    assert min(shipped[name].min() for name in passes) >= PipelineConfig().min_passes


@mark.parametrize("update", [True, False], ids=["updating", "as it stands"])
@mark.usefixtures("data")
def test_a_rebuild_from_a_record_reads_only_the_samples_and_series_it_names(
    monkeypatch : MonkeyPatch,
    update      : bool
):
    """
    Asserts that `Findings.computed` handed a record brings the samples
    table up to date once, unless told to read it as it stands, and hands
    every step reading `samples` the snapshot of the parts the record names
    under `measure` alone, and every step reading `series` the series it
    names there.
    """
    bounded = ErddapSeries(station="Hohonu_tide_Bath_ME", through=utc(2025, 6, 1))
    motion  = MidasTable(
        velocities = frozendict(
            BRU6 = Velocity(gauges=("Hohonu_tide_Bath_ME",), rate_up=0.001)
        )
    )
    updated = []
    handed  = []
    table   = SimpleNamespace(
        fetches  = ["expert"],
        narrowed = lambda names: ("narrowed", names),
        update   = updated.append
    )
    monkeypatch.setattr(Samples, "over", lambda config: table)
    monkeypatch.setattr("tidemark.analysis.matchup.findings.pool", nullcontext)
    monkeypatch.setattr(
        Tables,
        "computed",
        classmethod(lambda cls, graph, overrides: handed.append(overrides))
    )
    Findings.computed(
        SimpleNamespace(config=PipelineConfig()),
        SimpleNamespace(
            gnss    = lambda command: motion if command == "measure" else MidasTable(),
            measure = {"l2/expert": None},
            names   = lambda command, fetches: {f"{command} {fetches[0]}"},
            series  = lambda command: [bounded] if command == "measure" else []
        ),
        update = update
    )

    assert (updated, handed) == (
        [None] if update else [],
        [
            {
                "samples" : ("narrowed", {"measure expert"}),
                "gnss"    : Snapshot.of(motion),
                "series"  : [Snapshot.of(bounded)]
            }
        ]
    )


def test_a_rebuild_missing_a_row_drifts_from_the_shipped_findings(findings: Findings):
    """
    Asserts that a rebuild holding one row fewer reads as one line naming
    the departures table, above a line counting the row the package alone
    holds, and that the shipped findings do not drift from themselves.
    """
    live = findings.model_copy(update={"departures": findings.departures.slice(1)})

    assert findings.drift(findings) == []
    assert [line.split()[0] for line in findings.drift(live)] == ["departures", "1"]


def test_each_product_departs_with_its_correction_only_where_it_departs_without_it(
    findings: Findings
):
    """
    Asserts that every gauge, product, and band the departures hold
    appears without the product's last correction, and with it wherever the
    correction's mask leaves a sample of the band, so no band appears with
    the correction alone.
    """
    reads = (
        findings.departures.group_by(KEY, "level", "file", "band")
                .agg(
                    col("corrected").all().alias("only"),
                    col("corrected").any().alias("some")
                )
    )

    assert reads.filter(col("only")).is_empty()
    assert reads.filter(col("some")).height > 0


def test_each_sensor_change_reads_from_its_own_jumps(
    findings : Findings,
    labels   : DataFrame
):
    """
    Asserts that the paragraph above the table of sensor changes writes one
    part for each change, stating whether zero sits inside the intervals
    of its own jumps, the passes on either side of them, whether it touches
    one gauge or several, and each product another change measures that
    it lacks.
    """
    sensors = findings.labeled(labels).filter(col("kind") == "sensor", "corrected")
    written = {
        part.split("*")[1]: part for part in findings.raised(labels).split("\n\n")
    }

    for (change,), frame in sensors.partition_by("change", as_dict=True).items():
        held = (
            frame.select(col("low").le(0) & col("high").ge(0))
                 .to_series()
                 .all()
        )
        least = (
            frame.select(min_horizontal("before", "after"))
                 .to_series()
                 .min()
        )
        most = (
            frame.select(max_horizontal("before", "after"))
                 .to_series()
                 .max()
        )
        lacking = set(sensors["product"]) - set(frame["product"])
        side    = "inside" if held else "outside"
        whose   = "each" if frame[KEY].n_unique() > 1 else "its"
        verb    = "holds" if len(lacking) == 1 else "hold"

        assert f"left zero {side} {whose} gauge" in written[change]
        assert f"over {least} to {most} passes a side" in written[change]
        assert all(product in written[change] for product in lacking)
        assert not lacking or f" {verb} too few passes" in written[change]


def test_each_shipped_sensor_jump_sits_at_a_change_the_package_declares(
    findings: Findings
):
    """
    Asserts that each sensor jump the shipped table holds names a sensor
    change `changes.toml` declares, at a gauge the change touches and over
    the days it spans, so the table agrees with the changes it was measured
    from.
    """
    path     = files("tidemark.analysis.matchup") / "tables" / "changes.toml"
    declared = {
        (change.name, station, change.days.start, change.days.end)
        for change in Changes.model_validate(loads(path.read_text())).changes
        for station in change.stations
    }

    assert set(
        (
            findings.jumps.filter(col("kind") == "sensor")
                    .select("change", KEY, "start", "end")
                    .iter_rows()
        )
    ) <= declared


def test_the_document_writes_every_bin_but_the_baseline_in_centimeters(
    findings: Findings
):
    """
    Asserts that the spread figure's document holds every row of the spreads
    table but the processing baseline's, each spread in centimeters and each
    share beyond three spreads as a percentage, both to a tenth.
    """
    kept   = findings.spreads.filter(col("condition") != "baseline")
    rows   = DataFrame(findings.document["spreads"])
    pooled = rows.filter(condition="all", corrected=True).row(0, named=True)
    held   = kept.filter(condition="all", corrected=True).row(0, named=True)

    assert rows.height == kept.height
    assert set(findings.document["spreads"]["condition"]) == set(kept["condition"])
    assert [pooled["mad"], pooled["beyond"]] == [
        round(held["mad"] * 100, 1),
        round(held["beyond"] * 100, 1)
    ]


@mark.parametrize("sensor", [True, False], ids=["sensors", "switches"])
def test_each_jumps_table_holds_one_row_per_change_and_product(
    findings : Findings,
    labels   : DataFrame,
    sensor   : bool
):
    """
    Asserts that the table of sensor changes holds one row for each change,
    gauge, and product, and the table of processing switches one row for
    each switch and product across every gauge, each naming the jump with
    the correction applied and left out, the jumps under Applied being the
    ones the table holds with the correction applied.
    """
    kept = findings.jumps.filter(
        (col("kind") == "sensor") == sensor,
        col(KEY).is_not_null() == sensor
    )
    lines   = findings.changed(labels, sensor).splitlines()
    applied = lines[0].split(" | ").index("**Applied**")

    assert len(lines) == 2 + (
        kept.select("change", KEY, "level", "file")
            .n_unique()
    )
    assert "**Applied** | **Left Out**" in lines[0]
    assert sorted(
        centimeters(line.split(" | ")[applied]) for line in lines[2:]
    ) == sorted(
        (kept.filter("corrected")["jump"] * 100).round(1)
    )


def test_the_jumps_document_writes_each_jump_in_centimeters(findings: Findings):
    """
    Asserts that the jumps figure's document holds every row of the jumps
    table, each jump and its interval in centimeters to a tenth and the days
    its change spans as dates.
    """
    jumps = findings.jumped["jumps"]
    first = findings.jumps.row(0, named=True)

    assert len(jumps["jump"]) == findings.jumps.height
    assert [jumps["jump"][0], jumps["low"][0], jumps["start"][0]] == [
        round(first["jump"] * 100, 1),
        round(first["low"] * 100, 1),
        first["start"].isoformat()
    ]


def test_the_ledger_counts_each_sample_once_across_both_corrections(findings: Findings):
    """
    Asserts that the ledger names as many samples as the rows without the
    correction hold, since the rows with it read the same samples again.
    """
    counted = findings.departures.filter(corrected=False)["samples"].sum()
    pooled  = findings.spreads.filter(condition="all", corrected=False)["samples"].sum()

    assert [item.rest for item in findings.ledger.items] == [
        ("gauge and product", f"{counted:,} samples"),
        (
            "change, gauge, and product",
            f"{findings.jumps['change'].n_unique():,} changes"
        ),
        ("condition and bin", f"{pooled:,} samples")
    ]


def test_the_sensors_paragraph_names_each_sensor_s_jump(
    findings : Findings,
    labels   : DataFrame
):
    """
    Asserts that the paragraph above the table of sensor changes names the
    jump at each sensor with the correction applied.
    """
    assert sorted(
        centimeters(said) for said in findings.raised(labels).split("moving by ")[1:]
    ) == sorted(
        (findings.jumps.filter(
            col("kind") == "sensor",
            "corrected"
        )["jump"] * 100).round(1)
    )


def test_the_sensors_paragraph_names_the_product_of_each_jump(
    findings : Findings,
    labels   : DataFrame
):
    """
    Asserts that the paragraph above the table of sensor changes names the
    product each sensor jump measures, once for each jump.
    """
    sensors = findings.labeled(labels).filter(col("kind") == "sensor", "corrected")
    written = findings.raised(labels)

    assert all(
        written.count(f" on {product} moving by ") == count
        for product, count in sensors["product"].value_counts().iter_rows()
    )


def test_the_shipped_departures_hold_no_gauge_the_lab_drops(findings: Findings):
    """
    Asserts that no gauge the lab drops has a row in the departures the
    package ships.
    """
    assert set(findings.departures[KEY]).isdisjoint(Ratings.shipped().dropped)


def test_the_switches_paragraph_lists_each_jump_leaving_out_zero(
    findings : Findings,
    labels   : DataFrame
):
    """
    Asserts that the paragraph above the table of processing switches names
    the largest jump across every gauge with the correction applied and
    lists one line for each jump at a gauge whose interval leaves out zero
    with the correction applied, each opening on that jump.
    """
    written = findings.switched(labels)
    across  = findings.jumps.filter(
        col("kind") != "sensor",
        col(KEY).is_null(),
        "corrected"
    )
    outside = findings.jumps.filter(
        col("kind") != "sensor",
        col(KEY).is_not_null(),
        "corrected",
        (col("low") > 0) | (col("high") < 0)
    )

    assert f"by more than {abs(across['jump']).max() * 100:.1f} cm" in written
    assert sorted(
        centimeters(line[2:]) for line in written.splitlines() if line.startswith("- ")
    ) == sorted((outside["jump"] * 100).round(1))
