"""
Pins that the render task writes each table from the repository's
declarations, replaces only the region a page marks for it, and reports a
drifted page without writing to it.
"""

from collections.abc   import Callable
from common.hooks      import MISE
from coverage          import Coverage
from inspect           import getmembers, isclass
from json              import loads as from_json
from matplotlib.colors import to_rgb
from pathlib           import Path
from pydantic          import BaseModel
from pytest            import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from re                import findall, search
from tomllib           import loads as from_toml
from types             import ModuleType

from tidemark.cli              import app
from tidemark.gauges           import schemas
from tidemark.gauges.frames    import StationSchema
from tidemark.identity.schemas import Mix, Pair, Palette
from tidemark.pipeline.graph   import DeclaredStep, Graph


def contrast(first: tuple[float, ...], second: tuple[float, ...]) -> float:
    """
    Measures the contrast ratio WCAG 2.2 defines between two sRGB colors,
    the lighter one's relative luminance over the darker one's, each raised
    by 0.05.
    """
    lighter, darker = sorted((luminance(first), luminance(second)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def identity(*, name: str, render: ModuleType) -> list[str]:
    """
    Reads the lines the render task writes into the identity page's region
    named `name`.

    Args:
        name   : The region's name after its `identity-` prefix.
        render : The render task, loaded as a module.
    """
    return named(name=f"identity-{name}", render=render).rendered().splitlines()


def luminance(color: tuple[float, ...]) -> float:
    """
    Measures the relative luminance WCAG 2.2 defines for an sRGB color whose
    channels run from 0 to 1.
    """
    red, green, blue = (
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in color
    )
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def named(*, name: str, render: ModuleType) -> object:
    """
    Returns the region the render task declares under `name`, so a test
    reaches a page through that declaration rather than by naming the path a
    second time.

    Args:
        name   : The region to return.
        render : The render task, loaded as a module.
    """
    return next(region for region in render.regions() if region.name == name)


@fixture
def palette() -> Palette:
    """
    Builds the palette every identity table is written from.
    """
    return Palette.shipped()


@fixture
def render(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the render task script.
    """
    return load_task(".mise/tasks/docs/render.py")


def tabling(render: ModuleType) -> list[object]:
    """
    Returns the task reference's own regions, one per group, so a test
    reaches that page through what the render task declares rather than by
    naming the path a second time.

    Args:
        render: The render task, loaded as a module.
    """
    return [region for region in render.regions() if region.name.startswith("tasks-")]


@fixture
def stale(monkeypatch: MonkeyPatch, render: ModuleType, tmp_path: Path) -> object:
    """
    Returns the stations region pointed at a scratch page whose table is out
    of date, with prose on either side of the markers, as the one region the
    task renders.
    """
    page = tmp_path / "stations.md"
    page.write_text(
        "before\n\n<!-- tidemark-stations -->\n\nstale\n\n"
        "<!-- /tidemark-stations -->\n\nafter\n",
        encoding = "utf-8"
    )
    region = render.Region(name="stations", page=page, rendered=render.stations)
    monkeypatch.setattr(render, "regions", lambda: [region])
    return region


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


def test_a_hidden_task_reaches_neither_the_list_nor_the_page(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts a task declaring `hide = true` stays off the page, which is what
    the page's own prose promises, so a task existing for a workflow or a
    hook never reads to a visitor as one to run.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    written = tabling(render)[0].committed
    hidden  = [name for name, task in MISE["tasks"].items() if task.get("hide")]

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
    assert render.main() == 0
    assert "Rendered" in capsys.readouterr().out
    assert render.main(check=True) == 0
    assert render.main() == 0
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
        render.app(["--chekc"])

    assert stopped.value.code == 1
    assert "stale" in stale.page.read_text(encoding="utf-8")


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

    assert render.main(check=True) == 1
    reported = capsys.readouterr().out
    assert reported.startswith(
        f"::error file={stale.page}::the stations region has drifted"
    )
    assert "-stale" in reported
    assert stale.page.read_text(encoding="utf-8") == committed


def test_code_inside_a_coverage_mark_takes_the_marks_ink(render: ModuleType):
    """
    Asserts every token inside a statement, function, or branch the site's
    report marks takes the mark's own ink rather than its syntax color.
    """
    rule = search(
        r":is\(([^)]+)\) \* \{\s*color\s*: inherit !important;\s*\}",
        render.coverage()
    )

    assert rule and set(rule.group(1).split(", ")) == {
        ".cbranch-no", ".cstat-no", ".fstat-no"
    }


def test_every_record_no_other_extends_reaches_the_page_with_its_fields(
    render: ModuleType
):
    """
    Asserts each record the catalog reads a response through has a section
    naming every one of its fields, and that a base record, which a reader
    never meets on its own, has none.
    """
    rendered = render.records()
    records  = [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel) and model.__module__ == schemas.__name__
    ]

    for model in records:
        section = rendered.partition(f"`{model.__name__}`\n")[2].partition("\n\n###")[0]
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
    tabulated(
        headers  = "| **Check** | **What It Confirms** | **When It Fails** |",
        keys     = list(MISE["doctor"]["checks"]),
        rendered = render.checks()
    )


def test_the_commands_page_works_an_example_for_every_subcommand(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts the hand-written half of the command page works an example for
    every subcommand the app registers, so a subcommand added later reaches
    the page's prose rather than only the block the task renders.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    examples = named(name="commands", render=render).committed.partition(
        "## Worked Examples"
    )[2]
    registered = [name for name in app if not name.startswith("-")]

    assert registered
    assert [name for name in registered if f"`tidemark {name}`" not in examples] == []


def test_the_coverage_sheet_declares_each_role_as_switched_writes_it(
    render: ModuleType
):
    """
    Asserts each role the coverage stylesheet declares holds the value
    `switched` writes for it from the shared roles and the report's own
    colors, so the sheet cannot drift from the records the contrast test
    reads.
    """
    palette = Palette.shipped()
    report  = render.Report.shipped()
    roles   = palette.roles.pairs | report.pairs | report.mixes | {
        "rule": palette.roles.rule
    }
    declared = dict(findall(r"--tm-([a-z-]+)\s*:\s*([^;]+);", render.coverage()))
    written  = {name: render.switched(
        palette.colors,
        roles[name]
    ) for name in declared.keys() & roles.keys()}

    assert written
    assert {name: declared[name] for name in written} == written


@mark.parametrize(
    "role, value",
    [
        param(Pair(dark="light", light="light"), "#ffffff", id="one-color"),
        param(
            Pair(dark="dark", light="light"),
            "light-dark(#ffffff, #000000)",
            id = "light-first"
        ),
        param(
            Mix(color="dark", dark=30, light=40),
            "light-dark(color-mix(in srgb, #000000 40%, transparent), "
            "color-mix(in srgb, #000000 30%, transparent))",
            id = "mix-light-first"
        ),
        param(
            Mix(color="dark", dark=20, light=20),
            "color-mix(in srgb, #000000 20%, transparent)",
            id = "one-mix"
        )
    ]
)
def test_switched_writes_the_light_scheme_first(
    render : ModuleType,
    role   : object,
    value  : str
):
    """
    Asserts `switched` writes one color where both schemes agree and a
    `light-dark()` naming the light scheme's color first where they differ,
    which is the order `light-dark()` reads its two colors in.
    """
    assert render.switched({"dark": "#000000", "light": "#ffffff"}, role) == value


def test_the_coverage_stylesheet_declares_every_property_its_rules_read(
    render: ModuleType
):
    """
    Asserts every custom property the coverage stylesheet reads, a palette
    color or a role such as the page or the ink, is one the sheet declares,
    so a color renamed in the palette or a role left unset in either scheme
    fails here rather than leaving a report's rule to fall back unseen.
    """
    sheet = render.coverage()

    assert set(findall(r"var\(--tm-([a-z-]+)\)", sheet)) <= set(
        findall(r"--tm-([a-z-]+)\s*:", sheet)
    )


def test_the_fields_name_each_documented_record_beside_its_types(render: ModuleType):
    """
    Asserts the file the site reads names every record the records region
    documents, each beside every field it declares and the type that region
    gives it, so the table and the front page read one declaration.
    """
    written = from_json(render.fields())
    records = render.documented()

    assert list(written) == [model.__name__ for model in records]
    assert all(
        written[model.__name__].keys() == model.model_fields.keys() for model in records
    )
    assert all(
        f"| `{name}` | {kind} |" in render.records() for name, kind in written["CoopsStation"].items()
    )


def test_the_graph_region_writes_the_steps_the_package_declares(
    data   : object,
    render : ModuleType
):
    """
    Asserts the graph region writes every step the package declares, each
    with the steps it reads and what it returns, so the site's drawing
    follows a step being added or removed without anything else changing.

    Args:
        data: Points the cache and the manifest at this test's own
              directory.
    """
    written  = from_json(render.graph())
    declared = [step.name for step in Graph.over().shape]

    assert [step["name"] for step in written] == declared
    assert all(step.keys() == set(DeclaredStep.model_fields) for step in written)
    assert all(read in declared for step in written for read in step["reads"])


def test_the_identity_page_carries_every_region_the_task_writes_for_it(
    render: ModuleType
):
    """
    Asserts every identity region sits on the one page in the Reference
    section, so each table stands beside the prose that explains it.
    """
    assert {
        region.page for region in render.regions() if region.name.startswith(
            "identity-"
        )
    } == {Path("docs/pages/reference/identity.md")}


@mark.parametrize(
    "commit, title",
    [
        param("0123456", "Python coverage of 0123456", id="a-run"),
        param(None, "Python coverage of the working tree", id="a-laptop")
    ]
)
def test_the_python_report_names_the_commit_it_measured(
    commit      : str | None,
    monkeypatch : MonkeyPatch,
    title       : str
):
    """
    Asserts the Python suite's HTML report takes the commit `COMMIT` names
    as its title, and names the working tree where no commit is set.
    """
    if commit:
        monkeypatch.setenv("COMMIT", commit)

    assert Coverage().get_option("html:title") == title


@mark.parametrize("scheme", ["light", "dark"])
def test_every_reading_in_a_coverage_report_stands_at_four_and_a_half_to_one(
    render : ModuleType,
    scheme : str
):
    """
    Asserts every color text takes in a coverage report, meaning its ink,
    its quiet text, its links, its numbers, and its strings, stands at the
    4.5:1 contrast WCAG sets for body text against every ground the report
    sets it on, meaning the page, a raised surface, and each level's wash,
    under either color scheme, reading a link on a wash in the deeper link
    color and the ink on a solid mark against the mark itself.
    """
    palette = Palette.shipped()
    report  = render.Report.shipped()
    shade   = palette.scheme(scheme) | {
        name: palette.colors[getattr(
            pair,
            scheme
        )] for name, pair in report.pairs.items()
    }
    page   = to_rgb(shade["page"])
    washes = {
        name: tuple(
            share * channel + (1 - share) * under
            for share in [getattr(mix, scheme) / 100]
            for channel, under in zip(to_rgb(palette.colors[mix.color]), page)
        )
        for name, mix in report.mixes.items()
    }
    grounds = {"page": page, "raised": to_rgb(shade["raised"])} | {
        name: washes[name] for name in (
            "covered-wash", "missed-wash", "partial-wash", "skipped"
        )
    }
    links = {"page": "link", "raised": "link"} | dict.fromkeys(
        ("covered-wash", "missed-wash", "partial-wash"),
        "deep"
    )
    readings = {
        f"{text} on {ground}": contrast(to_rgb(shade[text]), color)
        for ground, color in grounds.items()
        for text in ("ink", "quiet", "string", "ube-text")
    } | {
        f"{link} on {ground}": contrast(to_rgb(shade[link]), grounds[ground])
        for ground, link in links.items()
    } | {
        f"on-mark on {level}": contrast(to_rgb(shade["on-mark"]), to_rgb(shade[level]))
        for level in ("missed", "partial")
    } | {"ink on missed-fill": contrast(to_rgb(shade["ink"]), washes["missed-fill"])}

    assert {pair: ratio for pair, ratio in readings.items() if ratio < 4.5} == {}


@mark.parametrize(
    "page, links",
    [
        param(
            ".github/README.md",
            ["reference/commands", "reference/tasks"],
            id = "readme"
        ),
        param(".github/CONTRIBUTING.md", ["reference/commands"], id="contributing"),
        param(
            "docs/pages/index.md",
            ["reference/commands", "reference/tasks"],
            id = "index"
        ),
        param("docs/pages/sources/stations.md", ["reference/commands"], id="stations")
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


def test_the_label_table_names_every_label_in_the_order_declared(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts the label table carries one row per label the registry at
    `.github/labels.toml` declares, in the order declared, so a label added
    there reaches `.github/CONTRIBUTING.md` without a second edit.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    registry             = pytestconfig.rootpath / ".github/labels.toml"
    declared             = from_toml(registry.read_text(encoding="utf-8"))["labels"]
    header, ruled, *rows = render.labels().splitlines()

    assert (header, ruled) == ("| **Label** | **Covers** |", "|---|---|")
    assert rows == [
        f"| `{label['name']}` | {label['description']} |" for label in declared
    ]


@mark.parametrize(
    "name, fields",
    [
        param("hues", ["hues", "labels"], id="hues"),
        param("neutrals", ["neutrals"], id="neutrals")
    ]
)
def test_each_color_table_names_its_colors_beside_their_purpose(
    fields  : list[str],
    name    : str,
    palette : Palette,
    render  : ModuleType
):
    """
    Asserts a table of declared colors holds one row per color in the order
    the palette declares them, each giving its token, its hex, its name, and
    its purpose, so a reader copies the hex the palette holds.
    """
    header, _, *rows = identity(name=name, render=render)

    assert header == "| **Token** | **Hex** | **Name** | **Purpose** |"
    assert rows == [
        f"| `{key}` | `{palette.colors[key]}` | {palette.names[key]} | "
        f"*{palette.declared[key].purpose}* |"
        for field in fields
        for key in getattr(palette, field)
    ]


def test_the_marks_table_names_each_mark_beside_the_colors_it_sets(render: ModuleType):
    """
    Asserts the marks table gives each mark's file, what it draws, and each
    color its fills take as the token beside the hex, which the title's
    letters read from as Toronto Haze.
    """
    rendered = named(name="identity-emblems", render=render).rendered()

    assert "| `docs/assets/title.svg` | The name, with the monogram" in rendered
    assert "`toronto` `#5069ad`, `toronto-haze` `#8792ac` |" in rendered


def test_the_palette_file_carries_every_color_the_record_declares(render: ModuleType):
    """
    Asserts the file the site imports holds the declared palette in full,
    each ramp step with its color beside its mix, so the site reads a color
    and never computes one.
    """
    written = from_json(render.palette())

    assert written == Palette.shipped().model_dump()
    assert written["ramps"]["toronto"]["deep"] == {
        "chroma" : 1,
        "hex"    : "#37497b",
        "share"  : 22,
        "toward" : "black"
    }


def test_the_ramp_table_writes_each_step_beside_the_css_deriving_it(
    palette : Palette,
    render  : ModuleType
):
    """
    Asserts the ramp table carries one row per step, each with its hex and
    its name beside the expression that derives it from its color.
    """
    header, _, *rows = identity(name="ramps", render=render)

    assert header == "| **Token** | **Hex** | **Name** | **Mix** |"
    assert rows == [
        f"| `{step}` | `{palette.colors[step]}` | {palette.names[step]} | `{mix}` |"
        for step, mix in palette.mixes.items()
    ]


def test_the_regions_carry_the_files_the_site_reads(render: ModuleType):
    """
    Asserts the task writes the graph and the records' fields to the paths
    the site imports them from, so a typo in either one fails the suite
    rather than the site build.
    """
    pages = {region.name: region.page for region in render.regions()}

    assert pages["fields"] == Path("docs/.vitepress/lib/shared/records.json")
    assert pages["graph"] == Path("docs/.vitepress/lib/shared/graph.json")


def test_the_roles_table_writes_each_role_under_each_scheme(render: ModuleType):
    """
    Asserts the roles table names each role that holds one color per scheme
    beside its meaning and its color under the light and the dark scheme,
    with the rule written as the share of its color each scheme lays down.
    """
    rows = identity(name="roles", render=render)

    assert [row for row in rows if row.startswith("| `link` |")] == [
        "| `link` | *A link at rest* | `toronto` `#5069ad` | "
        "`toronto-mid` `#7c91c4` |"
    ]
    assert rows[-2].endswith("| `muted` `#999999` at 40% | `muted` `#999999` at 30% |")
    assert [row for row in rows if "celadon-shown" in row] == []


def test_the_series_list_numbers_each_hue_in_the_order_a_chart_takes_it(
    palette : Palette,
    render  : ModuleType
):
    """
    Asserts the series list numbers each hue from one in the order the
    palette gives a chart, naming it beside its token and its hex.
    """
    assert identity(name="series", render=render) == [
        f"{number}. {palette.names[hue]} `{hue}` `{palette.colors[hue]}`"
        for number, hue in enumerate(palette.series, start=1)
    ]


@mark.parametrize("name", ["shown", "text"])
def test_each_step_table_names_every_color_under_both_schemes(
    name    : str,
    palette : Palette,
    render  : ModuleType
):
    """
    Asserts a step table carries one row per color its roles name, each
    giving the step the color takes on the light and then the dark ground.
    """
    header, _, *rows = identity(name=name, render=render)

    assert header == "| **Color** | **Light** | **Dark** |"
    assert rows == [
        f"| `{color}` | `{pair.light}` `{palette.colors[pair.light]}` | "
        f"`{pair.dark}` `{palette.colors[pair.dark]}` |"
        for color, pair in getattr(palette.roles, name).items()
    ]


def test_the_station_table_names_every_column_with_its_prose(render: ModuleType):
    """
    Asserts the table carries one row per declared column beneath its two
    header rows, in the order the table writes them, and that no cell is
    empty, since an empty cell reads to a visitor as an omission.
    """
    tabulated(
        headers  = "| **Column** | **Holds** | **Filled From** |",
        keys     = StationSchema.columns(),
        rendered = render.stations()
    )


def test_the_tasks_page_opens_a_section_on_every_group_it_tables(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    render       : ModuleType
):
    """
    Asserts every group a task belongs to is one the page tables, and that
    each of those sits under a heading of its own, so a group reaches the
    page's prose rather than only its table and no group is left off it.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    regions = tabling(render)
    written = regions[0].committed
    reading = render.Tasks(page=regions[0].page)
    tabled  = [region.name.removeprefix("tasks-") for region in regions]

    assert tabled
    assert {task["name"].partition(":")[0] for task in reading.declared} <= set(tabled)

    for group in tabled:
        opened   = written.partition(render.Region.marker(f"tasks-{group}"))[0]
        headings = [line for line in opened.splitlines() if line.startswith("### ")]

        assert headings, f"{group} carries no section of its own"
        assert f"`{group}:` group" in opened.rpartition(headings[-1])[2]
