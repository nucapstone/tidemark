"""
Pins the files `docs:render` writes, meaning the footnotes of every tracked
Markdown file, the paths the site imports each document from, the pages
the identity and each table's columns sit on, the markers each page carries
for the regions written onto it, the pin table and the notes it keeps,
the documents written from the package's own records, and the row the site
reference keeps for each file written for the site.
"""

from common.graphs  import built
from common.hooks   import MISE
from common.samples import kept, sample
from more_itertools import map_reduce
from operator       import attrgetter
from pathlib        import Path
from pydantic_core  import from_json
from pytest         import Subtests, fixture, mark, param
from re             import MULTILINE, compile, findall
from subprocess     import check_output

from tidemark.analysis.pipeline.config  import Level
from tidemark.analysis.pipeline.schemas import DeclaredStep
from tidemark.site.docs.holdings        import Holding, Holdings
from tidemark.site.docs.inventory       import Outputs, RENDERED
from tidemark.site.docs.outputs         import Document, Footnotes, Layout, Output, Region, Table
from tidemark.site.docs.records         import Identity
from tidemark.site.docs.repository      import Pins
from tidemark.site.identity.schemas     import Palette
from tidemark.tooling.repo.schemas      import Citation

pytestmark = mark.reads("**/.gitattributes", "pyproject.toml", lists=["**"])


@fixture(scope="module")
def drawn(outputs: tuple[Output, ...]) -> dict[str, dict]:
    """
    Writes the graph document once for the module.

    Returns:
        Each step the document writes, keyed by its name in the order the
        document writes them.
    """
    return {
        step["name"]: step for step in from_json(named("graph", outputs).rendered())
    }


@fixture(scope="module")
def pages(outputs: tuple[Output, ...]) -> dict[str, Path]:
    """
    Maps each output the task writes to the page it writes, once for every
    case that reads it.
    """
    return {output.name: output.page for output in outputs}


def named(name: str, outputs: tuple[Output, ...]) -> Output:
    """
    Finds the output among `outputs` the task writes under `name`, so a test
    reaches a page through that listing rather than by naming the path a
    second time.
    """
    return next(output for output in outputs if output.name == name)


def test_a_store_holding_no_sample_keeps_each_tracked_pass_file(
    outputs  : tuple[Output, ...],
    subtests : Subtests
):
    """
    Asserts that over a store holding no sample, the listing draws a pass
    for each pass file the repository tracks, the talk's, and the products',
    each written from the samples table `tidemark compare` records and kept
    as it stands.
    """
    passes = [
        output
        for output in outputs
        if isinstance(output, Document) and output.kept
    ]

    assert sorted(output.page for output in passes) == sorted(
        [
            *Output.listed(f"{RENDERED}/pass-*.json"),
            RENDERED / "example.json",
            RENDERED / "products.json",
            RENDERED / "talk.json"
        ]
    )

    for output in passes:
        with subtests.test(page=output.page.name):
            assert output.kept()
            assert output.command == "compare"


@mark.usefixtures("data")
def test_a_store_holding_a_pass_draws_its_files_from_the_store(subtests: Subtests):
    """
    Asserts that over a store holding a pass at one gauge, the listing draws
    that gauge's file and the talk's out of the store rather than keeping
    the files the repository tracks, and keeps the products', whose pass at
    Portland the store does not hold.
    """
    kept(
        Level.L2,
        [
            sample(-24.0, Level.L2, seconds=float(second))
            | {"cross_track_distance": 57_900.0}
            for second in range(5)
        ]
    )
    passes = {
        output.page: output.kept
        for output in Outputs.shipped()
        if isinstance(output, Document) and output.kept
    }

    assert sorted(passes) == [
        RENDERED / "example.json",
        RENDERED / "products.json",
        RENDERED / "talk.json"
    ]

    for page, held in passes.items():
        with subtests.test(page=page.name):
            assert held() is (page == RENDERED / "products.json")


def test_each_kind_of_data_lists_its_columns_on_the_page_explaining_it(
    pages: dict[str, Path]
):
    """
    Asserts every region listing a table's columns sits on the page that
    explains the kind of data the table belongs to, so each table stands
    beside the prose that explains it.
    """
    assert {
        name: page for name, page in pages.items() if name.startswith(Holding.prefix)
    } == {
        f"{Holding.prefix}{name}": held.page
        for held in Holdings.shipped().holdings
        for name in [held.key, *held.derived]
    }


def test_each_page_carries_the_markers_of_the_regions_written_onto_it(
    outputs: tuple[Output, ...]
):
    """
    Asserts the regions the task writes onto each page are exactly those
    whose opening markers the page carries, across every page a region is
    written onto and every page under `docs/pages/`, so a region dropped
    from the listing, such as the vendors table on the stations page or a
    list on the coverage page, and a pair of markers no region fills each
    fail the suite rather than leaving a page unrendered.
    """
    regions = [
        output
        for output in outputs
        if isinstance(output, Region) and not isinstance(output, Document)
    ]
    declared = map_reduce(regions, attrgetter("page"), attrgetter("name"), set)
    opening  = compile(Region.marker(r"([\w-]+)"))
    tracked  = check_output(
        ["git", "ls-files", ".github/README.md", "docs/pages/*.md"],
        encoding = "utf-8"
    ).splitlines()
    marked = {
        page: set(opening.findall(page.read_text(encoding="utf-8")))
        for page in {*declared, *map(Path, tracked)}
    }

    assert declared == {page: names for page, names in marked.items() if names}


def test_every_file_written_for_the_site_takes_a_row_in_the_site_reference():
    """
    Asserts each tracked file under `lib/rendered/` matches a path or a
    pattern the first cell of a row of `.claude/docs/docs-site.md` names,
    so a file `docs:render` starts writing for the site arrives with the row
    saying what it holds.
    """
    named = {
        pattern
        for cell in findall(
            r"^\| ([^|]+)\|",
            Path(".claude/docs/docs-site.md").read_text(encoding="utf-8"),
            MULTILINE
        )
        for pattern in findall(r"`lib/rendered/([^`]+)`", cell)
    }

    tracked = {
        Path(file).name
        for file in check_output(
            ["git", "ls-files", RENDERED],
            encoding = "utf-8"
        ).splitlines()
    }

    assert {
        name
        for name in tracked
        if not any(Path(name).full_match(pattern) for pattern in named)
    } == set()


def test_every_tracked_json_file_is_rendered_or_laid_out_once(
    outputs: tuple[Output, ...]
):
    """
    Asserts each JSON file git tracks that no declaration writes is laid out
    as written by hand, apart from a file `.gitattributes` marks as one a
    tool writes whole, and that no file is both.
    """
    rendered = {
        output.page
        for output in outputs
        if isinstance(output, Document) and output.page.suffix == ".json"
    }
    generated = set(Output.listed(":(attr:linguist-generated=true)"))

    assert [output.page for output in outputs if isinstance(output, Layout)] == [
        page for page in Output.listed("*.json") if page not in generated | rendered
    ]


def test_every_tracked_markdown_file_takes_its_footnotes(outputs: tuple[Output, ...]):
    """
    Asserts the task reads the footnotes of every Markdown file git tracks,
    so a page added under any directory is held to the bibliography with no
    edit to the task.
    """
    tracked = check_output(["git", "ls-files", "*.md"], encoding="utf-8").splitlines()
    notes   = [output for output in outputs if isinstance(output, Footnotes)]

    assert [note.page for note in notes] == list(map(Path, tracked))


@mark.parametrize("step", built().declared)
def test_each_step_the_graph_document_writes_carries_every_field(
    drawn : dict[str, dict],
    step  : str
):
    """
    Asserts the graph document writes each step with every field a
    `DeclaredStep` declares, so the site's drawing reads each step's name,
    what it returns, the steps it reads, the sentence it opens on, and the
    promises its check keeps.
    """
    assert drawn[step].keys() == DeclaredStep.model_fields.keys()


@mark.parametrize("step", built().declared)
def test_each_step_the_graph_document_writes_reads_only_declared_steps(
    drawn : dict[str, dict],
    step  : str
):
    """
    Asserts every step a step of the graph document reads is one the
    document writes too, so the site draws no edge to a step it lacks.
    """
    assert set(drawn[step]["reads"]) <= drawn.keys()


def test_the_authors_document_names_each_author_beside_their_profile(
    outputs: tuple[Output, ...]
):
    """
    Asserts the document the site strikes the team's coins from lists every
    author the citation names, in its order, each by the given name, the
    GitHub login, the name, and the profile address the site reads, beside
    the LinkedIn profile only where the author gives one, and nothing
    besides.
    """
    assert from_json(named("authors", outputs).rendered()) == [
        {
            "given"   : author.given,
            "login"   : author.login,
            "name"    : author.name,
            "profile" : author.profile
        }
        | ({"linkedin": author.linkedin} if author.linkedin else {})
        for author in Citation.read().authors
    ]


@mark.parametrize(
    "name, file",
    [
        param("authors", "docs/.vitepress/lib/rendered/authors.json", id="authors"),
        param("faces", "docs/.vitepress/lib/rendered/faces.json", id="faces"),
        param("graph", "docs/.vitepress/lib/rendered/graph.json", id="graph"),
        param("kept", "docs/.vitepress/lib/rendered/holdings.json", id="kept"),
        param("paged", "docs/kit/manifest/paged.json", id="paged"),
        param("palette", "docs/.vitepress/lib/rendered/palette.json", id="palette"),
        param(
            "positions",
            "docs/.vitepress/lib/rendered/stations.json",
            id = "positions"
        ),
        param("properties", "docs/kit/styles/values.css", id="properties"),
        param("reported", "docs/.vitepress/lib/rendered/reported.json", id="reported"),
        param("roles", "docs/.vitepress/lib/rendered/roles.json", id="roles"),
        param("studies", "docs/.vitepress/lib/rendered/studies.json", id="studies"),
        param(
            "subcommands",
            "docs/.vitepress/lib/rendered/commands.json",
            id = "subcommands"
        ),
        param("talks", "docs/.vitepress/lib/rendered/talks.json", id="talks"),
        param("theme", "docs/kit/styles/theme.css", id="theme"),
        param("values", "docs/kit/manifest/values.json", id="values")
    ]
)
def test_an_output_carries_the_file_the_site_reads(
    file  : str,
    name  : str,
    pages : dict[str, Path]
):
    """
    Asserts the task writes the output it names `name` to the path the site
    imports it from, so a mistyped path fails the suite rather than the
    site build.
    """
    assert pages[name] == Path(file)


def test_the_graph_document_writes_the_steps_the_package_declares(
    drawn: dict[str, dict]
):
    """
    Asserts the graph document writes every step the package declares, in
    name order, so the site's drawing follows a step being added or removed
    without anything else changing.
    """
    assert list(drawn) == [step.name for step in built().shape]


def test_the_identity_page_carries_every_region_named_for_it(pages: dict[str, Path]):
    """
    Asserts every region named under the identity page's prefix sits on that
    one page, so each table stands beside the prose that explains it.
    """
    assert {
        page for name, page in pages.items() if name.startswith(Identity.prefix)
    } == {Identity().page}


def test_the_marks_are_written_first_each_at_the_path_the_palette_files_it(
    outputs: tuple[Output, ...]
):
    """
    Asserts the task writes each mark the palette files at its own path,
    then the drawing the section cards set and the title the team's disk
    stamps, ahead of every other file.
    """
    emblems = Palette.shipped().emblems

    assert [output.page for output in outputs[: len(emblems) + 2]] == [
        *map(Path, emblems),
        Path("docs/.vitepress/lib/rendered/risen.svg"),
        Path("docs/.vitepress/lib/rendered/stamp.svg")
    ]


def test_the_palette_file_carries_every_color_the_record_declares(
    outputs: tuple[Output, ...]
):
    """
    Asserts the file the site imports holds the declared palette in full,
    each ramp step with its color beside its mix, so the site reads a color
    and never computes one.
    """
    written = from_json(named("palette", outputs).rendered())

    assert written == Palette.shipped().model_dump()
    assert written["ramps"]["toronto"]["deep"] == {
        "chroma" : 1,
        "hex"    : "#37497b",
        "share"  : 22,
        "toward" : "black"
    }


def test_the_pin_region_writes_the_tooling_table_from_the_notes_it_holds(
    outputs: tuple[Output, ...]
):
    """
    Asserts the pin region sits in `.claude/CLAUDE.md` and writes the
    pin table from the notes the page holds between its markers, whatever
    version each row there names, so a lift moving a pin reaches the Tooling
    table on the next render.
    """
    region = named("pins", outputs)
    notes  = {f"`{tool}`": f"Note on {tool}" for tool in MISE["tools"]}
    held   = Table(
        headers = ["Pin", "Value", "Note"],
        rows    = [[pin, "`0`", note] for pin, note in notes.items()]
    )

    assert (region.page, region.written(str(held))) == (
        Path(".claude/CLAUDE.md"),
        Pins.read().table(notes)
    )
