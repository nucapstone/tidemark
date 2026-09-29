"""
Pins the files `docs:render` writes, meaning the footnotes of every tracked
Markdown file, the paths the site imports each document from, the page the
identity tables sit on, and the documents written from the package's own
records.
"""

from pathlib       import Path
from pydantic_core import from_json
from pytest        import Config
from subprocess    import check_output

from tidemark.citations.schemas import Bibliography
from tidemark.docs.inventory    import Outputs
from tidemark.docs.outputs      import Document, Footnotes, Layout, Output
from tidemark.docs.records      import Identity
from tidemark.identity.schemas  import Palette
from tidemark.pipeline.graph    import Graph
from tidemark.pipeline.schemas  import DeclaredStep
from tidemark.storage.store     import Store


def named(name: str) -> Output:
    """
    Finds the output the task writes under `name`, so a test reaches a page
    through that listing rather than by naming the path a second time.
    """
    return next(output for output in Outputs.shipped() if output.name == name)


def test_every_tracked_json_file_is_rendered_or_laid_out_once():
    """
    Asserts each JSON file git tracks that no declaration writes is laid out
    as written by hand, and that no file is both.
    """
    outputs  = list(Outputs.shipped())
    rendered = {
        output.page
        for output in outputs
        if isinstance(output, Document) and output.page.suffix == ".json"
    }
    tracked = check_output(["git", "ls-files", "*.json"], encoding="utf-8").splitlines()

    assert [output.page for output in outputs if isinstance(output, Layout)] == [
        page for page in map(Path, tracked) if page not in rendered
    ]


def test_every_tracked_markdown_file_takes_its_footnotes():
    """
    Asserts the task reads the footnotes of every Markdown file git tracks,
    so a page added under any directory is held to the bibliography with no
    edit to the task.
    """
    tracked = check_output(["git", "ls-files", "*.md"], encoding="utf-8").splitlines()
    notes   = [output for output in Outputs.shipped() if isinstance(output, Footnotes)]

    assert [note.page for note in notes] == list(map(Path, tracked))


def test_the_graph_document_writes_the_steps_the_package_declares(
    data         : Store,
    pytestconfig : Config
):
    """
    Asserts the graph document writes every step the package declares,
    each with the steps it reads and what it returns, so the site's drawing
    follows a step being added or removed without anything else changing.

    Args:
        data: Points the cache and the manifest at this test's own
              directory, which takes a copy of the bibliography the task's
              footnotes read.
    """
    held = Store.repository() / Bibliography.file
    held.parent.mkdir(parents=True)
    (pytestconfig.rootpath / Bibliography.file).copy(held)

    written  = from_json(named("graph").rendered())
    declared = [step.name for step in Graph.over().shape]

    assert [step["name"] for step in written] == declared
    assert all(step.keys() == set(DeclaredStep.model_fields) for step in written)
    assert all(read in declared for step in written for read in step["reads"])


def test_the_identity_regions_sit_on_the_identity_page():
    """
    Asserts every identity region sits on the one page in the Reference
    section, so each table stands beside the prose that explains it.
    """
    assert {
        output.page
        for output in Outputs.shipped()
        if output.name.startswith(Identity.prefix)
    } == {Identity().page}


def test_the_outputs_carry_the_files_the_site_reads():
    """
    Asserts that the task writes the records' fields, the faces, the graph,
    the palette, the station positions, the studies, and the subcommands to
    the paths the site imports them from, so a mistyped path fails the suite
    rather than the site build.
    """
    pages = {output.name: output.page for output in Outputs.shipped()}

    assert pages["faces"] == Path("docs/.vitepress/lib/rendered/faces.json")
    assert pages["fields"] == Path("docs/.vitepress/lib/rendered/records.json")
    assert pages["graph"] == Path("docs/.vitepress/lib/rendered/graph.json")
    assert pages["palette"] == Path("docs/.vitepress/lib/rendered/palette.json")
    assert pages["positions"] == Path("docs/.vitepress/lib/rendered/stations.json")
    assert pages["studies"] == Path("docs/.vitepress/lib/rendered/studies.json")
    assert pages["subcommands"] == Path("docs/.vitepress/lib/rendered/commands.json")


def test_the_palette_file_carries_every_color_the_record_declares():
    """
    Asserts the file the site imports holds the declared palette in full,
    each ramp step with its color beside its mix, so the site reads a color
    and never computes one.
    """
    written = from_json(named("palette").rendered())

    assert written == Palette.shipped().model_dump()
    assert written["ramps"]["toronto"]["deep"] == {
        "chroma" : 1,
        "hex"    : "#37497b",
        "share"  : 22,
        "toward" : "black"
    }
