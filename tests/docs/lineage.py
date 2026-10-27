"""
Pins `Lineage`, what each file `docs:render` writes for the site from a
shipped table is built from, covering the command, the parts it recorded,
the analysis steps upstream of its tables, the tables themselves, and the
files written from the repository's declarations alone, which it leaves out.
"""

from pathlib import Path
from pytest  import MonkeyPatch, mark

from tidemark.docs.lineage   import Lineage
from tidemark.docs.outputs   import Document
from tidemark.pipeline.graph import Graph
from tidemark.storage.store  import Fingerprint, Store
from tidemark.swot.origins   import Origins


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
    lineage = Lineage.read(
        [
            Document.json(
                command = "schedule",
                name    = "schedule",
                page    = Path("rendered/schedule.json"),
                steps   = ("looks",),
                tables  = (Store.repository() / "src/tidemark/swot/looks.parquet",),
                value   = dict
            ),
            Document.json(name="faces", page=Path("rendered/faces.json"), value=dict)
        ]
    )
    schedule = lineage.document["schedule.json"]

    assert list(lineage.document) == ["schedule.json"]
    assert (schedule["command"], schedule["parts"], schedule["tables"]) == (
        "schedule",
        {"l2/expert": 2},
        ["src/tidemark/swot/looks.parquet"]
    )
    assert {"looks", "tracks"} <= set(schedule["steps"])
    assert schedule["steps"] == sorted(schedule["steps"])


@mark.usefixtures("recorded")
def test_reading_the_lineage_opens_no_cache(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts that reading the steps upstream of a file's tables writes
    nothing under the cache, since the `--check` pass of the render task
    promises to write nothing.

    Args:
        monkeypatch : Points the cache at a directory of this test's own.
        tmp_path    : The directory the cache would land in.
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
    analysis graph, reading no SWOT part, names neither a step nor a part.
    """
    lineage = Lineage.read(
        [
            Document.json(
                command = "catalog",
                name    = "positions",
                page    = Path("rendered/stations.json"),
                tables = (Store.repository() / "src/tidemark/gauges/stations.parquet",),
                value  = dict
            )
        ]
    )

    assert lineage.document["stations.json"] == {
        "command" : "catalog",
        "parts"   : {},
        "steps"   : [],
        "tables"  : ["src/tidemark/gauges/stations.parquet"]
    }
