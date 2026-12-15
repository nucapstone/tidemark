"""
Pins `Corrections`, the declaration of every correction tried, and the
table and the file `docs:render` writes from it and from the comparison the
package ships.
"""

from re       import search

from polars   import col
from pydantic import ValidationError
from pytest   import fixture, mark, param, raises

from common.hooks                         import ROOT
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.site.citations.schemas      import Bibliography
from tidemark.site.docs.corrections       import Correction, Corrections, Figure
from tidemark.site.docs.outputs           import Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


@fixture(scope="module")
def corrections() -> Corrections:
    """
    Reads the declaration the package ships once for every case.
    """
    return Corrections.shipped()


def one(key: str, group: str = "data") -> Correction:
    """
    Builds a correction of key `key` in the group `group`.
    """
    return Correction(
        found    = "found",
        group    = group,
        key      = key,
        name     = "name",
        question = "question",
        tried    = "tried",
        verdict  = "failed",
        why      = "why"
    )


def test_a_figure_ends_on_the_first_and_last_cycle_of_the_unscreened_passes(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts a figure's cycles run from the earliest to the latest cycle of
    the gauge's unscreened passes.
    """
    comparison = Comparison.shipped()
    kept       = comparison.traces.filter(
        ~col("screened"),
        col(KEY) == "NWLON_8418150"
    )["cycle_number"]
    said = Figure(gauge="NWLON_8418150", measure="rmsd").said(
        comparison.named(catalog).to_dicts(),
        corrections.cycles(comparison)
    )

    assert said.endswith(f"cycles {kept.min()} to {kept.max()}")


@mark.parametrize(
    ("measure", "stated"),
    [
        param("mad", "a median absolute deviation of", id = "mad"),
        param("median", "a median offset of", id = "median")
    ]
)
def test_a_figure_words_each_statistic_the_way_the_page_states_it(
    catalog     : Catalog,
    corrections : Corrections,
    measure     : str,
    stated      : str
):
    """
    Asserts a figure names the median absolute deviation and the median
    offset under their own words, beside the RMSD the first case pins.
    """
    comparison = Comparison.shipped()
    row        = (
        comparison.named(catalog)
                  .filter(col(KEY) == "NWLON_8418150")
                  .row(0, named=True)
    )
    said = Figure(gauge="NWLON_8418150", measure=measure).said(
        comparison.named(catalog).to_dicts(),
        corrections.cycles(comparison)
    )

    assert f"has {stated} {Comparison.said(row[measure])} cm over its" in said


def test_a_figure_reads_the_statistic_of_the_gauge_from_the_shipped_residuals(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts a figure states the statistic, the passes, and the cycles of the
    gauge it names as the shipped tables hold them.
    """
    comparison = Comparison.shipped()
    row        = (
        comparison.named(catalog)
                  .filter(col(KEY) == "NWLON_8418150")
                  .row(0, named=True)
    )
    said = Figure(gauge="NWLON_8418150", measure="rmsd").said(
        comparison.named(catalog).to_dicts(),
        corrections.cycles(comparison)
    )

    assert said.startswith(
        f"{row['label']} has an RMSD of {Comparison.said(row['rmsd'])} cm over its "
        f"{row['passes']} passes, cycles "
    )


def test_a_group_holding_no_correction_is_refused():
    """
    Asserts the declaration refuses a group the page sets out and no
    correction fills.
    """
    with raises(ValidationError, match="No correction sits in"):
        Corrections(corrections=(one("only"),))


def test_a_held_correction_with_no_issue_is_refused():
    """
    Asserts the declaration refuses a correction that held and names no
    issue carrying it.
    """
    groups = {group: one(group, group) for group in Corrections.GROUPS}
    held   = one("held").model_copy(update={"verdict": "held"})

    with raises(ValidationError, match="No issue carries"):
        Corrections(corrections=(*groups.values(), held))


def test_every_correction_that_held_links_the_issue_carrying_it(
    corrections: Corrections
):
    """
    Asserts a correction with the verdict `held` names the issue that
    carries it, since the page links it rather than restating it.
    """
    held = [each for each in corrections.corrections if each.verdict == "held"]

    assert held
    assert all(each.issue for each in held)


def test_every_figure_names_a_gauge_the_comparison_ships(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts each gauge a figure names has a row in the residuals the
    comparison ships and cycles in its traces.
    """
    comparison = Comparison.shipped()
    gauges     = {
        figure.gauge for each in corrections.corrections for figure in each.figures
    }

    assert gauges <= set(comparison.named(catalog)[KEY])
    assert gauges <= set(corrections.cycles(comparison))


def test_every_study_a_correction_rests_on_has_an_entry_in_the_bibliography(
    corrections: Corrections
):
    """
    Asserts each study a correction cites is a key `references.bib` holds,
    so the footnote the table writes for it has a definition.
    """
    assert {
        key for each in corrections.corrections for key in each.studies
    } <= set(Bibliography.shipped().entries)


def test_the_bar_states_the_anchors_the_comparison_trusts(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts the error bar counts the passes of the anchors whose datum the
    comparison trusts, states their lowest and highest offsets, and the
    standard error of their mean offset across the gauges.
    """
    comparison = Comparison.shipped()
    anchors    = comparison.named(catalog).filter(col("anchor") & ~col("uncertain"))
    medians    = anchors["median"]
    bar        = corrections.bar(catalog, comparison)

    assert f"hold {anchors['passes'].sum()} passes" in bar
    assert (
        f"offsets from {Comparison.said(medians.min())} "
        f"to {Comparison.said(medians.max())} cm"
    ) in bar
    assert f"is {Comparison.said(medians.std() / anchors.height ** 0.5)} cm" in bar

    weighted = (
        (anchors["passes"] * anchors["rmsd"] ** 2).sum() / anchors["passes"].sum()
    ) ** 0.5
    assert f"an RMSD of {Comparison.said(weighted)} cm" in bar


def test_the_declaration_sets_a_correction_in_every_group(corrections: Corrections):
    """
    Asserts every group the page sets out holds a correction, so no heading
    on the page stands over nothing.
    """
    assert {each.group for each in corrections.corrections} == set(Corrections.GROUPS)


def test_the_document_groups_the_corrections_in_the_order_the_page_sets_them(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts the file the widget reads holds every group under its words, in
    the order the page sets them, and every correction once.
    """
    document = corrections.document(catalog, Comparison.shipped())
    groups   = [document["groups"][key] for key in document["order"]]

    assert [group["name"] for group in groups] == [
        Corrections.GROUPS[key] for key in Corrections.ORDER
    ]
    assert sum(len(group["corrections"]) for group in groups) == len(
        corrections.corrections
    )


def test_the_list_of_verdicts_and_the_file_the_widget_reads_share_one_declaration(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts the list of verdicts writes each verdict under its words and its
    meaning in the order the declaration holds them, and the file the widget
    reads carries the same meanings.
    """
    assert set(Corrections.MEANINGS) == set(Corrections.VERDICTS)
    assert corrections.meant().splitlines() == [
        f"- {Corrections.VERDICTS[verdict]} means {Corrections.MEANINGS[verdict]}"
        for verdict in ("failed", "open", "none", "held")
    ]
    assert (
        corrections.document(catalog, Comparison.shipped())["meanings"]
        == Corrections.MEANINGS
    )


def test_the_widget_lists_the_verdicts_in_the_order_the_page_does():
    """
    Asserts `Corrections.LISTED` holds the verdicts in the order the widget's
    `VERDICTS` array does, since each is declared in its own language.
    """
    source = (
        ROOT / "docs/.vitepress/lib/shared/findings/corrections.ts"
    ).read_text(encoding="utf-8")
    declared = search(r"export const VERDICTS[^=]*=\s*\[([^\]]*)\]", source)
    assert declared is not None
    assert tuple(
        word.strip(" '") for word in declared.group(1).split(",")
    ) == Corrections.LISTED


def test_the_table_sets_a_row_under_each_correction_with_its_study_marks(
    catalog     : Catalog,
    corrections : Corrections
):
    """
    Asserts the table holds one row for each correction, each study's mark
    closing the cell of what the correction found and each issue linked
    there.
    """
    table = Table.read(corrections.table(catalog, Comparison.shipped()))
    found = {row[1]: row[4] for row in table.rows}

    assert len(table.rows) == len(corrections.corrections)
    for each in corrections.corrections:
        if each.verdict == "held":
            assert each.found.rstrip(".") not in found[each.name]
        assert found[each.name].endswith("".join(f"[^{key}]" for key in each.studies))
        assert (f"/issues/{each.issue})" in found[each.name]) == bool(each.issue)


def test_two_corrections_sharing_a_key_are_refused():
    """
    Asserts the declaration refuses two corrections under one key, since the
    widget reads each by it.
    """
    groups = {group: one(group, group) for group in Corrections.GROUPS}

    with raises(ValidationError, match="share a key"):
        Corrections(corrections=(*groups.values(), one("data")))
