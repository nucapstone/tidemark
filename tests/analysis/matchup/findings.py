"""
Pins `Findings`, how far SWOT departs from the gauges the package ships,
covering the tables it reads back, the gauges they leave out, the rows the
fewest passes keep, the samples the ledger counts, what the site's spread
and jumps figures draw from them, the jumps tables the jumps page sets, and
the samples a rebuild from a record reads.
"""

from contextlib import nullcontext
from polars     import col
from pytest     import MonkeyPatch, fixture, mark, param
from types      import SimpleNamespace

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.findings   import Findings
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.samples        import Samples


@fixture(scope="module")
def findings() -> Findings:
    """
    Reads the findings the package ships.
    """
    return Findings.shipped()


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


def test_a_rebuild_from_a_record_reads_only_the_samples_it_names(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `Findings.computed` handed a record brings the samples
    table up to date once and hands every step reading `samples` the
    snapshot of the parts the record names under `measure` alone.
    """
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
            measure = {"l2/expert": None},
            names   = lambda command, fetches: {f"{command} {fetches[0]}"}
        )
    )

    assert (
        updated, handed
    ) == ([None], [{"samples": ("narrowed", {"measure expert"})}])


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


def test_a_rebuild_missing_a_row_drifts_from_the_shipped_findings(findings: Findings):
    """
    Asserts that a rebuild holding one row fewer reads as one line naming
    the departures table, and that the shipped findings do not drift from
    themselves.
    """
    live = findings.model_copy(update={"departures": findings.departures.slice(1)})

    assert findings.drift(findings) == []
    assert [line.split()[0] for line in findings.drift(live)] == ["departures"]


def test_each_product_departs_with_and_without_its_correction(findings: Findings):
    """
    Asserts that every gauge, product, and band the departures hold appears
    once with its last correction and once without it, since both read the
    same samples.
    """
    assert (
        findings.departures.group_by(KEY, "level", "file", "band")
                .agg(col("corrected").n_unique())
                .filter(col("corrected") != 2)
                .is_empty()
    )


def test_the_document_writes_every_bin_but_the_baseline_in_centimeters(
    findings: Findings
):
    """
    Asserts that the spread figure's document holds every row of the spreads
    table but the processing baseline's, each spread in centimeters and each
    share beyond three spreads as a percentage, both to a tenth.
    """
    kept   = findings.spreads.filter(col("condition") != "baseline")
    rows   = findings.document["spreads"]
    pooled = next(row for row in rows if row["condition"] == "all" and row["corrected"])
    held   = kept.filter(condition="all", corrected=True).row(0, named=True)

    assert len(rows) == kept.height
    assert {row["condition"] for row in rows} == set(kept["condition"])
    assert [pooled["mad"], pooled["beyond"]] == [
        round(held["mad"] * 100, 1),
        round(held["beyond"] * 100, 1)
    ]


def test_the_jumps_document_writes_each_jump_in_centimeters(findings: Findings):
    """
    Asserts that the jumps figure's document holds every row of the jumps
    table, each jump and its interval in centimeters to a tenth and the days
    its change spans as dates.
    """
    rows  = findings.jumped["jumps"]
    first = findings.jumps.row(0, named=True)

    assert len(rows) == findings.jumps.height
    assert [rows[0]["jump"], rows[0]["low"], rows[0]["start"]] == [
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


def test_the_shipped_departures_hold_no_gauge_the_lab_drops(findings: Findings):
    """
    Asserts that no gauge the lab drops has a row in the departures the
    package ships.
    """
    assert set(findings.departures[KEY]).isdisjoint(Ratings.shipped().dropped)


@mark.parametrize("sensor", [True, False], ids=["sensors", "switches"])
def test_each_jumps_table_holds_one_row_per_change_and_product(
    catalog    : Catalog,
    comparison : Comparison,
    findings   : Findings,
    sensor     : bool
):
    """
    Asserts that the table of sensor changes holds one row for each change,
    gauge, and product, and the table of processing switches one row for
    each switch and product across every gauge, each naming the jump with
    the correction applied and left out.
    """
    kept = findings.jumps.filter(
        (col("kind") == "sensor") == sensor,
        col(KEY).is_not_null() == sensor
    )
    table = findings.changed(comparison.labels(catalog), sensor)

    assert len(table.splitlines()) == 2 + (
        kept.select("change", KEY, "level", "file")
            .n_unique()
    )
    assert "**Applied** | **Left Out**" in table.splitlines()[0]
