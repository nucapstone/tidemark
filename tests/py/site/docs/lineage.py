"""
Pins `Lineage`, what each file `docs:render` writes for the site from a
shipped table is built from, covering the command, the parts it recorded,
the analysis steps upstream of its tables, the tables themselves, and the
files written from the repository's declarations alone, which it leaves out.
"""

from pathlib import Path
from pytest  import MonkeyPatch, mark

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.docs.lineage       import Lineage
from tidemark.site.docs.outputs       import Document
from tidemark.sources.services.tapes  import Tape
from tidemark.sources.storage.store   import Fingerprint, Store
from tidemark.sources.swot.origins    import Origins

pytestmark = mark.reads("pyproject.toml")


@mark.usefixtures("recorded")
def test_the_lineage_names_what_each_file_written_from_a_shipped_table_reads():
    """
    Asserts that a file written from the schedule's tables reads as built
    by `tidemark schedule` from the parts its record holds, by every step
    upstream of the step computing its table, and from that table below the
    repository's root, and that a file written from declarations alone is
    left out.
    """
    Origins(
        schedule = frozendict(
            {
                "l2/expert": Fingerprint(
                    digests  = frozendict({"a.nc": "0" * 64, "b.nc": "1" * 64}),
                    manifest = None
                )
            }
        )
    ).write()
    looks   = "src/tidemark/sources/swot/tables/looks.parquet"
    lineage = Lineage.read(
        [
            Document.json(
                command = "schedule",
                name    = "schedule",
                page    = Path("rendered/schedule.json"),
                steps   = ("looks",),
                tables  = (Store.repository() / looks,),
                value   = dict
            ),
            Document.json(name="faces", page=Path("rendered/faces.json"), value=dict)
        ]
    )
    schedule = lineage.document["schedule.json"]

    assert list(lineage.document) == ["schedule.json"]
    assert (
        schedule["command"],
        schedule["parts"],
        schedule["tables"]
    ) == (
        "schedule",
        {"l2/expert": 2},
        [looks]
    )
    assert {"looks", "tracks"} <= set(schedule["steps"])
    assert schedule["steps"] == sorted(schedule["steps"])


@mark.usefixtures("recorded")
def test_a_file_the_catalog_writes_counts_the_answers_its_rebuild_recorded():
    """
    Asserts that a file written from the catalog counts each answer its
    rebuild recorded, leaving out the index filing them.
    """
    Origins(
        catalog = frozendict(
            {
                "gauges/catalog": Fingerprint(
                    digests = frozendict(
                        {"answer.json": "1" * 64, Tape.index: "0" * 64}
                    ),
                    manifest = None
                )
            }
        )
    ).write()
    lineage = Lineage.read(
        [
            Document.json(
                command = "catalog",
                name    = "stations",
                page    = Path("rendered/stations.json"),
                value   = dict
            )
        ]
    )

    assert lineage.document["stations.json"]["responses"] == 1


@mark.usefixtures("recorded")
def test_reading_the_lineage_opens_no_cache(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts that reading the steps upstream of a file's tables writes
    nothing under the cache, since the `--check` pass of the render task
    promises to write nothing.

    Args:
        monkeypatch: Points the cache at a directory of this test's own.
        tmp_path: The directory the cache would land in.
    """
    monkeypatch.setattr(
        Graph,
        "destination",
        classmethod(lambda cls: tmp_path / "hamilton")
    )
    Lineage.read(
        [
            Document.json(
                command = "schedule",
                name    = "schedule",
                page    = Path("rendered/schedule.json"),
                steps   = ("looks",),
                value   = dict
            )
        ]
    )

    assert not (tmp_path / "hamilton").exists()


@mark.usefixtures("recorded")
def test_the_lineage_of_a_file_no_step_computes_names_no_step_and_no_part():
    """
    Asserts that a file written from a table a command writes without the
    analysis graph, reading no SWOT part, names no step and no part.
    """
    stations = "src/tidemark/sources/gauges/tables/stations.parquet"
    lineage  = Lineage.read(
        [
            Document.json(
                command = "catalog",
                name    = "positions",
                page    = Path("rendered/stations.json"),
                tables  = (Store.repository() / stations,),
                value   = dict
            )
        ]
    )

    assert lineage.document["stations.json"] == {
        "command"   : "catalog",
        "responses" : 0,
        "parts"     : {},
        "steps"     : [],
        "tables"    : [stations]
    }
