"""
Pins that the render task writes each table from the package's declarations,
replaces only the region a page marks for it, and reports a drifted page
without writing to it.
"""

from collections.abc import Callable
from inspect         import getmembers, isclass
from json            import loads as from_json
from pathlib         import Path
from pydantic        import BaseModel
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from tomllib         import loads as from_toml
from types           import ModuleType

from tidemark.cli              import app
from tidemark.gauges           import schemas
from tidemark.gauges.frames    import StationSchema
from tidemark.identity.schemas import Palette
from tidemark.pipeline.graph   import DeclaredStep, Graph


@fixture
def render(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the render task script.
    """
    return load_task(".mise/tasks/docs/render.py")


def tabulated(*, headers: str, keys: list[str], rendered: str):
    """
    Asserts `rendered` opens on `headers`, carries one row per key in `keys`
    in that order, and holds no empty cell, since an empty cell reads to a
    visitor as an omission.
    """
    header, ruled, *rows = rendered.splitlines()

    assert header == headers
    assert ruled == "|---|---|---|"
    assert [row.split(" | ")[0] for row in rows] == [f"| `{key}`" for key in keys]
    assert all(cell.strip(" |*") for row in rows for cell in row.split(" | "))


@fixture
def stale(render: ModuleType, tmp_path: Path) -> object:
    """
    Returns the stations region pointed at a scratch page whose table is out
    of date, with prose on either side of the markers.
    """
    page = tmp_path / "stations.md"
    page.write_text(
        "before\n\n<!-- tidemark-stations -->\n\nstale\n\n"
        "<!-- /tidemark-stations -->\n\nafter\n",
        encoding = "utf-8"
    )
    return render.Region(name="stations", page=page, rendered=render.stations)


def test_a_document_is_written_whole_and_then_found_in_step(
    render   : ModuleType,
    tmp_path : Path
):
    """
    Asserts a file the task writes whole is created on the first run, drifts
    once it is edited by hand, and is rewritten to its rendered form, since
    a JSON file has no comment to hold a pair of markers.
    """
    document = render.Document(
        name     = "palette",
        page     = tmp_path / "palette.json",
        rendered = render.palette
    )

    assert document.write() is True
    assert document.drift == []

    document.page.write_text("{}\n", encoding="utf-8")

    assert document.drift
    assert document.write() is True
    assert document.page.read_text(encoding="utf-8") == render.palette()


def test_a_hidden_task_reaches_neither_the_list_nor_the_page(pytestconfig: Config):
    """
    Asserts a task declaring `hide = true` stays off the page, which is what
    the page's own prose promises, so a task existing for a workflow or a
    hook never reads to a visitor as one to run.
    """
    config = from_toml(
        (pytestconfig.rootpath / ".mise/config.toml").read_text(encoding="utf-8")
    )
    written = (
        pytestconfig.rootpath / "docs/pages/reference/tasks.md"
    ).read_text(encoding="utf-8")
    hidden = [name for name, task in config["tasks"].items() if task.get("hide")]

    assert hidden
    assert [name for name in hidden if f"`{name}`" in written] == []


@mark.parametrize(
    "text, expected",
    [
        param("Who runs the gauge.", "Who runs the gauge", id="closing-period"),
        param(
            "One line\n    wrapped onto two.",
            "One line wrapped onto two",
            id = "wrapped"
        ),
        param("Spelled `id`", "Spelled `id`", id="already-a-cell")
    ]
)
def test_a_description_enters_a_cell_on_one_line_without_its_period(
    expected : str,
    render   : ModuleType,
    text     : str
):
    """
    Asserts a wrapped docstring becomes one line, because a newline inside a
    cell ends the table row, and that the closing period goes, so the cells
    a docstring fills match the cells a `Field` description fills.
    """
    assert render.cell(text) == expected


@mark.parametrize(
    "schema, expected",
    [
        param({"type": "string"}, "text", id="text"),
        param({"format": "date", "type": "string"}, "date", id="format"),
        param(
            {"anyOf": [{"type": "number"}, {"type": "null"}]},
            "number or empty",
            id = "union"
        ),
        param(
            {"type": "array", "items": {"$ref": "#/$defs/CoopsEntry"}},
            "list of `CoopsEntry`",
            id = "list-of-records"
        )
    ]
)
def test_a_json_schema_type_reads_in_plain_words(
    expected : str,
    render   : ModuleType,
    schema   : dict
):
    """
    Asserts the type column names what a field holds the way a reader would
    say it rather than in JSON Schema's own vocabulary.
    """
    assert render.kind(schema) == expected


def test_a_run_writes_the_page_once_and_then_finds_it_in_step(
    capsys : CaptureFixture[str],
    render : ModuleType,
    stale  : object
):
    """
    Asserts a plain run rewrites a drifted page, that the check then passes,
    and that a second run has nothing left to write.
    """
    assert render.main([stale], []) == 0
    assert "Rendered" in capsys.readouterr().out
    assert render.main([stale], ["--check"]) == 0
    assert render.main([stale], []) == 0
    assert capsys.readouterr().out == ""


@mark.parametrize(
    "page",
    [
        param("no markers at all", id="no-markers"),
        param("only <!-- tidemark-stations -->", id="unclosed"),
        param(
            "<!-- /tidemark-stations --> then <!-- tidemark-stations -->",
            id = "reversed"
        ),
        param(
            "<!-- tidemark-stations --><!-- /tidemark-stations -->"
            "<!-- tidemark-stations --><!-- /tidemark-stations -->",
            id = "two-pairs"
        ),
        param(
            "Prose naming `<!-- tidemark-stations -->` inline.\n\nA paragraph.\n\n"
            "<!-- tidemark-stations -->\n\nstale\n\n<!-- /tidemark-stations -->\n",
            id = "a-marker-named-in-the-prose"
        )
    ]
)
def test_a_page_without_one_ordered_pair_of_markers_raises(page: str, stale: object):
    """
    Asserts a page the markers do not bracket exactly once raises rather
    than being rewritten, since a reversed pair would otherwise grow the
    page on every run, a second pair would be left stale unnoticed, and a
    marker named in the prose would split the page there and lose the text
    between that mention and the real one.
    """
    with raises(ValueError, match="no single ordered pair of stations markers"):
        stale.spliced(page)


def test_an_unknown_flag_is_refused(render: ModuleType, stale: object):
    """
    Asserts a mistyped `--check` stops the run rather than falling through
    to the path that writes.
    """
    with raises(SystemExit) as stopped:
        render.main([stale], ["--chekc"])

    assert stopped.value.code == 2
    assert "stale" in stale.page.read_text(encoding="utf-8")


@mark.parametrize(
    "page, links",
    [
        param(
            ".github/README.md",
            ["reference/commands.md", "reference/tasks.md"],
            id = "readme"
        ),
        param(".github/CONTRIBUTING.md", ["reference/commands.md"], id="contributing"),
        param(
            "docs/pages/index.md",
            ["reference/commands.md", "reference/tasks.md"],
            id = "index"
        ),
        param(
            "docs/pages/sources/stations.md",
            ["reference/commands.md"],
            id = "stations"
        )
    ]
)
def test_every_general_page_links_down_to_the_reference(
    links        : list[str],
    page         : str,
    pytestconfig : Config
):
    """
    Asserts each page naming a subcommand or a task links down to the
    page owning the full reference, so a reader meets the whole list from
    wherever they start rather than only what that page mentions.
    """
    text = (pytestconfig.rootpath / page).read_text(encoding="utf-8")

    assert [link for link in links if link not in text] == []


def test_check_reports_the_drift_and_leaves_the_page_alone(
    capsys : CaptureFixture[str],
    render : ModuleType,
    stale  : object
):
    """
    Asserts `--check` exits nonzero on a drifted page, names the page in an
    annotation above the lines that differ, and writes nothing.
    """
    committed = stale.page.read_text(encoding="utf-8")

    assert render.main([stale], ["--check"]) == 1
    reported = capsys.readouterr().out
    assert reported.startswith(
        f"::error file={stale.page}::the stations region has drifted"
    )
    assert "-stale" in reported
    assert stale.page.read_text(encoding="utf-8") == committed


@mark.parametrize(
    "model",
    [
        param(model, id=model.__name__)
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel) and model.__module__ == schemas.__name__
    ]
)
def test_every_record_no_other_extends_reaches_the_page_with_its_fields(
    model  : type[BaseModel],
    render : ModuleType
):
    """
    Asserts each record the catalog reads a response through has a section
    naming every one of its fields, and that a base record, which a reader
    never meets on its own, has none.
    """
    rendered = render.records()
    section  = rendered.partition(f"`{model.__name__}`\n")[2].partition("\n\n###")[0]

    if model.__subclasses__() or not model.model_fields:
        assert section == ""
    else:
        assert all(f"| `{name}` |" in section for name in model.model_fields)


def test_only_the_marked_region_is_replaced(render: ModuleType, stale: object):
    """
    Asserts the prose on either side of the markers survives a render
    unchanged while the stale table between them goes.
    """
    spliced = stale.spliced(stale.page.read_text(encoding="utf-8"))

    assert spliced.startswith("before\n\n<!-- tidemark-stations -->\n\n| **Column** |")
    assert spliced.endswith("|\n\n<!-- /tidemark-stations -->\n\nafter\n")
    assert "stale" not in spliced


def test_the_checks_table_names_every_check_with_its_hint(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts the table carries one row per check `.mise/config.toml`
    declares, in the order declared, and that no cell is empty, so a check
    added without a hint never reaches the page as a blank.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    config   = pytestconfig.rootpath / ".mise/config.toml"
    declared = from_toml(config.read_text(encoding="utf-8"))

    tabulated(
        headers  = "| **Check** | **What It Confirms** | **When It Fails** |",
        keys     = list(declared["doctor"]["checks"]),
        rendered = render.checks()
    )


def test_the_commands_page_works_an_example_for_every_subcommand(pytestconfig: Config):
    """
    Asserts the hand-written half of the command page works an example for
    every subcommand the app registers, so a subcommand added later reaches
    the page's prose rather than only the block the task renders.
    """
    page       = pytestconfig.rootpath / "docs/pages/reference/commands.md"
    examples   = page.read_text(encoding="utf-8").partition("## Worked Examples")[2]
    registered = [name for name in app if not name.startswith("-")]

    assert registered
    assert [name for name in registered if f"`tidemark {name}`" not in examples] == []


def test_the_graph_region_writes_the_steps_the_package_declares(
    data   : object,
    render : ModuleType
):
    """
    Asserts the graph region writes every step the package declares, each
    with the steps it reads and what it returns, so the site's drawing
    follows a step being added or removed without anything else changing.

    Args:
        data   : Points the cache and the manifest at this test's own
                 directory.
        render : The render task script.
    """
    written  = from_json(render.graph())
    declared = [step.name for step in Graph.over().shape]

    assert [step["name"] for step in written] == declared
    assert all(step.keys() == set(DeclaredStep.model_fields) for step in written)
    assert all(read in declared for step in written for read in step["reads"])


def test_the_palette_file_carries_every_color_the_record_declares(render: ModuleType):
    """
    Asserts the file the site imports holds the declared palette in full,
    each ramp step with its color beside its mix, so the site reads a color
    and never computes one.
    """
    written = from_json(render.palette())

    assert written == Palette.shipped().model_dump()
    assert written["ramps"]["toronto"]["deep"] == {
        "hex"    : "#37497b",
        "share"  : 22,
        "toward" : "black"
    }


def test_the_regions_carry_the_graph_the_site_reads(render: ModuleType):
    """
    Asserts the task writes the graph to the path the site imports it from,
    so a typo in either one fails the suite rather than the site build.

    Args:
        render: The render task script.
    """
    pages = {region.name: region.page for region in render.regions()}

    assert pages["graph"] == Path("docs/.vitepress/lib/shared/graph.json")


def test_the_station_table_names_every_column_with_its_prose(render: ModuleType):
    """
    Asserts the table carries one row per declared column beneath its two
    header rows, the index leading, and that no cell is empty, since an
    empty cell reads to a visitor as an omission.
    """
    declared = StationSchema.to_schema()

    tabulated(
        headers  = "| **Column** | **Holds** | **Filled From** |",
        keys     = [declared.index.name, *declared.columns],
        rendered = render.stations()
    )


def test_the_tasks_page_introduces_every_group_it_lists(
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts the hand-written half of the tasks page opens a section on every
    group the rendered half lists, so a group added later reaches the page's
    prose rather than only its table.

    The groups are read off the region the task last wrote rather than off a
    fresh rendering, since mise stops on the developer's configuration once
    the suite points `HOME` at an empty directory, and the `renders` check
    holds that region to what the task renders. A task declared inline in
    `.mise/config.toml` reaches the region without a directory of its own.
    """
    marked = render.Region(
        name     = "tasks",
        page     = pytestconfig.rootpath / "docs/pages/reference/tasks.md",
        rendered = render.tasks
    )
    written  = marked.committed
    lead_ins = written.partition("## The Groups")[2].partition("## Every Task")[0]
    region   = written.partition(marked.opens)[2].partition(marked.closes)[0]
    listed   = sorted(
        {
            line.removeprefix("## `").partition(":")[0]
            for line in region.splitlines()
            if line.startswith("## `")
        }
    )

    assert listed
    assert [group for group in listed if f"`{group}:` group" not in lead_ins] == []
