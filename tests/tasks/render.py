"""
Pins that the render task writes each table from the repository's
declarations, replaces only the region a page marks for it, and reports a
drifted page without writing to it.
"""

from collections.abc import Callable
from common.hooks    import MISE
from coverage        import Coverage
from inspect         import getmembers, isclass
from json            import loads as from_json
from pathlib         import Path
from pydantic        import BaseModel
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from re              import findall, fullmatch, search
from tomllib         import loads as from_toml
from types           import ModuleType

from tidemark.gauges         import schemas
from tidemark.pipeline.graph import DeclaredStep, Graph


def contrast(first: tuple[float, ...], second: tuple[float, ...]) -> float:
    """
    Returns the contrast ratio WCAG 2.2 defines between two sRGB colors,
    the lighter one's relative luminance over the darker one's, each raised
    by 0.05.
    """
    lighter, darker = sorted((luminance(first), luminance(second)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def luminance(color: tuple[float, ...]) -> float:
    """
    Returns the relative luminance WCAG 2.2 defines for an sRGB color whose
    channels run from 0 to 1.
    """
    red, green, blue = (
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in color
    )
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def resolved(declared: dict[str, str], name: str) -> tuple[float, ...]:
    """
    Returns the color the custom property `--tm-<name>` holds in `declared`,
    following each `var()` it reads to the palette hex behind it.
    """
    value = declared[name].strip()
    if pointed := fullmatch(r"var\(--tm-([a-z-]+)\)", value):
        return resolved(declared, pointed[1])

    return tuple(int(value[start:start + 2], 16) / 255 for start in (1, 3, 5))


@fixture
def render(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the render task script.
    """
    return load_task(".mise/tasks/docs/render.py")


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


def test_an_unknown_flag_is_refused(render: ModuleType, stale: object):
    """
    Asserts a mistyped `--check` stops the run rather than falling through
    to the path that writes.
    """
    with raises(SystemExit) as stopped:
        render.app(["--chekc"])

    assert stopped.value.code == 1
    assert "stale" in stale.page.read_text(encoding="utf-8")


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
        ".cbranch-no", ".cstat-no", ".cstat-yes", ".fstat-no"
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
    header, ruled, *rows = render.checks().splitlines()

    assert header == "| **Check** | **What It Confirms** | **When It Fails** |"
    assert ruled == "|---|---|---|"
    assert [row.split(" | ")[0] for row in rows] == [
        f"| `{name}`" for name in MISE["doctor"]["checks"]
    ]
    assert all(cell.strip(" |*") for row in rows for cell in row.split(" | "))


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
    its links, its numbers, and its strings, stands at the 4.5:1 contrast
    WCAG sets for body text against every ground the report sets it on,
    meaning the page, a raised surface, and each line tint, under either
    color scheme, reading a link on a tint in the deeper shade the report
    gives it there.
    """
    light, _, dark = render.coverage().partition("@media (prefers-color-scheme: dark)")
    declaration    = r"--tm-([a-z-]+)\s*:\s*([^;]+);"
    declared       = dict(findall(declaration, light)) | (
        dict(findall(declaration, dark)) if scheme == "dark" else {}
    )
    page    = resolved(declared, "page")
    hues    = ("apricot", "celadon", "eureka")
    tint    = float(declared["tint"].strip().removesuffix("%")) / 100
    grounds = {"page": page, "raised": resolved(declared, "raised")} | {
        hue: tuple(
            tint * channel + (1 - tint) * under
            for channel, under in zip(resolved(declared, hue), page)
        )
        for hue in hues
    }
    readings = {
        f"{text} on {ground}": contrast(resolved(declared, text), color)
        for ground, color in grounds.items()
        for text in (
            "ink", "number", "string",
            "link-tinted" if ground in hues else "link"
        )
    }

    assert {pair: ratio for pair, ratio in readings.items() if ratio < 4.5} == {}


def test_the_regions_carry_the_files_the_site_reads(render: ModuleType):
    """
    Asserts the task writes the graph and the records' fields to the paths
    the site imports them from, and the coverage stylesheet to the path
    coverage.py's report reads it from, so a typo in any of them fails the
    suite rather than the site build or an unstyled report.
    """
    pages = {region.name: region.page for region in render.regions()}

    assert pages["fields"] == Path("docs/.vitepress/lib/shared/records.json")
    assert pages["graph"] == Path("docs/.vitepress/lib/shared/graph.json")
    assert pages["coverage"] == Path(Coverage().get_option("html:extra_css"))
