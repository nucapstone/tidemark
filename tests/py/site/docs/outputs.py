"""
Pins the kinds of file `docs:render` writes, covering a region spliced
between its markers and refused where they do not enclose it exactly once,
a region keeping the notes written by hand on its page, a document written
whole, the footnotes of a Markdown file, the form every table the task
writes shares, which `Table.read` reads back, and the form every list it
writes shares.
"""

from common.docs   import StaleRegion
from json          import dumps
from pathlib       import Path
from pydantic_core import from_json
from pytest        import mark, param, raises
from subprocess    import CalledProcessError

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.docs.outputs      import Bullets, Document, Footnotes, Layout, Noted, Region, Table

pytestmark = mark.reads("pyproject.toml")


def test_a_document_is_written_into_a_folder_it_makes(tmp_path: Path):
    """
    Asserts a file the task writes whole under a folder that does not stand
    yet is written there, the folder made around it.
    """
    document = Document.json(
        name  = "pane",
        page  = tmp_path / "start" / "pane.json",
        value = lambda: {"a": 1}
    )

    assert document.write() is True
    assert document.page.read_text(encoding="utf-8") == '{"a": 1}\n'


def test_a_document_is_written_whole_and_then_found_in_step(tmp_path: Path):
    """
    Asserts a file the task writes whole is created on the first run, drifts
    once it is edited by hand, and is rewritten to its rendered form, since
    a JSON file has no comment to hold a pair of markers.
    """
    document = Document.json(
        name  = "palette",
        page  = tmp_path / "palette.json",
        value = lambda: {"a": 1, "b": 2}
    )

    assert document.write() is True
    assert document.drift == []
    assert document.page.read_text(encoding="utf-8") == '{"a": 1, "b": 2}\n'

    document.page.write_text("{}\n", encoding="utf-8")

    assert document.drift
    assert document.write() is True
    assert document.drift == []


@mark.parametrize(
    ("kept", "written"),
    [
        param(True, "{}\n", id="kept"),
        param(False, '{"a": 1}\n', id="rendered")
    ]
)
def test_a_document_kept_as_it_stands_neither_drifts_nor_is_rewritten(
    kept     : bool,
    tmp_path : Path,
    written  : str
):
    """
    Asserts a file the task writes whole stays as it stands, and reads as in
    step, wherever `kept` reads so, and is rendered afresh otherwise.
    """
    document = Document.json(
        kept  = lambda: kept,
        name  = "pass",
        page  = tmp_path / "pass.json",
        value = lambda: {"a": 1}
    )
    document.page.write_text("{}\n", encoding="utf-8")
    document.write()

    assert (document.page.read_text(encoding="utf-8"), document.drift) == (written, [])


@mark.parametrize(
    ("kept", "written"),
    [
        param(True, "held", id="kept"),
        param(False, "afresh", id="rendered")
    ]
)
def test_a_region_kept_as_it_stands_is_not_rewritten(kept: bool, written: str):
    """
    Asserts a region leaves what its page holds between its markers wherever
    `kept` reads so, and renders it afresh otherwise.
    """
    page = "<!-- tidemark-pass -->\n\n{}\n\n<!-- /tidemark-pass -->\n"

    assert Region(
        kept     = lambda: kept,
        name     = "pass",
        page     = Path("pass.md"),
        rendered = lambda: "afresh"
    ).spliced(page.format("held")) == page.format(written)


def test_a_file_missing_its_closing_newline_reads_as_drifted(tmp_path: Path):
    """
    Asserts that a written file lacking only its closing newline counts
    as drifted, so `--check` fails exactly where `write` would rewrite the
    file.
    """
    page = tmp_path / "palette.json"
    page.write_text("{}", encoding="utf-8")
    document = Document(name="palette", page=page, rendered=lambda: "{}\n")

    assert document.drift
    assert document.write() is True


def test_a_hand_written_json_file_is_laid_out_in_place(tmp_path: Path):
    """
    Asserts a JSON file written by hand drifts while its keys are out of
    order, names the layout it misses, and reads in step once written.
    """
    layout = Layout(name="layout", page=tmp_path / "settings.json")
    layout.page.write_text('{"b": 1, "a": 2}\n', encoding="utf-8")

    assert layout.drift
    assert "the way Prose lays out a literal" in layout.findings[0].message
    assert layout.write() is True
    assert layout.page.read_text(encoding="utf-8") == '{"a": 2, "b": 1}\n'
    assert layout.drift == []


def test_a_hand_written_json_file_removed_from_the_tree_has_not_drifted(tmp_path: Path):
    """
    Asserts a tracked JSON file missing from the working tree reads as no
    drift, so the task passes over it rather than laying out nothing.
    """
    assert Layout(name="layout", page=tmp_path / "removed.json").drift == []


def test_a_json_file_prose_cannot_read_is_named_in_the_error(tmp_path: Path):
    """
    Asserts a JSON file carrying a comment, which Prose cannot read as a
    literal, stops the task with a note naming the file.
    """
    layout = Layout(name="layout", page=tmp_path / "tsconfig.json")
    layout.page.write_text('{\n  // strict\n  "a": 1\n}\n', encoding="utf-8")

    with raises(CalledProcessError) as error:
        layout.drift

    assert error.value.__notes__[0].startswith(f"in {layout.page}: ")


@mark.parametrize(
    "text, expected",
    [
        param("Who runs the gauge.", "Who runs the gauge", id="closing-period"),
        param(
            "One line\n    wrapped onto two.",
            "One line wrapped onto two",
            id = "wrapped"
        ),
        param("Spelled `id`", "Spelled `id`", id="already-a-cell"),
        param(
            "Run `curl -fsSL https://mise.run/zsh | sh`.",
            r"Run `curl -fsSL https://mise.run/zsh \| sh`",
            id = "piped"
        )
    ]
)
def test_a_description_enters_a_cell_on_one_line_without_its_period(
    expected : str,
    text     : str
):
    """
    Asserts a wrapped docstring becomes one line, because a newline inside
    a cell ends the table row, that the closing period goes, so the cells
    a docstring fills match the cells a `Field` description fills, and that
    each pipe is escaped, because a bare one ends the cell even inside a
    code span.
    """
    assert Table.cell(text) == expected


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
def test_a_page_without_one_ordered_pair_of_markers_raises(
    page  : str,
    stale : StaleRegion
):
    """
    Asserts a page the markers do not bracket exactly once raises rather
    than being rewritten, since a reversed pair would otherwise grow the
    page on every run, a second pair would be left stale unnoticed, and a
    marker named in the prose would split the page there and lose the text
    between that mention and the real one.
    """
    with raises(ValueError, match="no single ordered pair of stations markers"):
        stale("| **Column** |\n|---|").spliced(page)


@mark.parametrize(
    "rows, notes",
    [
        param(
            [["`gh`", "`2.101.0`", "The CLI"], ["`uv`", "`0.12.13`", "The runner"]],
            {"`gh`": "The CLI", "`uv`": "The runner"},
            id = "rows"
        ),
        param([], {}, id="no row"),
        param(
            [["`gh`", "`2.101.0`", r"Run `gh \| sh`"]],
            {"`gh`": r"Run `gh \| sh`"},
            id = "an escaped pipe"
        )
    ]
)
def test_a_noted_region_renders_from_the_last_cell_beside_each_first_cell(
    notes : dict[str, str],
    rows  : list[list[str]]
):
    """
    Asserts a noted region hands its render the last cell of each row the
    page holds between its markers, keyed by the row's first cell and kept
    as the Markdown it holds, and replaces only that text.
    """
    page = (
        "before\n\n<!-- tidemark-pins -->\n\n{}\n\n"
        "<!-- /tidemark-pins -->\n\nafter\n"
    )

    assert Noted(name="pins", page=Path("pins.md"), rendered=dumps).spliced(
        page.format(Table(headers=["Pin", "Value", "Note"], rows=rows))
    ) == page.format(dumps(notes))


def test_a_region_is_named_for_the_markers_its_page_carries(tmp_path: Path):
    """
    Asserts that `Region.named` returns the part after `tasks-` in the name
    of each opening marker on the page, once each and in alphabetical order,
    leaving out a closing marker and a marker with nothing after the prefix.
    """
    page = tmp_path / "tasks.md"
    page.write_text(
        "<!-- tidemark-tasks-site -->\n<!-- /tidemark-tasks-site -->\n"
        "<!-- tidemark-tasks-data -->\n<!-- /tidemark-tasks-data -->\n"
        "<!-- /tidemark-tasks-gone -->\n"
        "Prose naming <!-- tidemark-tasks- --> with nothing after it.\n",
        encoding = "utf-8"
    )

    assert Region.named(page, "tasks-") == ["data", "site"]


@mark.parametrize(
    "items, written",
    [
        param(["a", "b"], "- a\n- b", id="two items"),
        param(["a", "b", "a"], "- a\n- b", id="an item named twice"),
        param([], "", id="no item")
    ]
)
def test_a_list_names_each_item_once_on_a_line_of_its_own(
    items   : list[str],
    written : str
):
    """
    Asserts a list writes each item once on a line of its own opening on a
    dash, in the order the items first appear, so two gauges under one name
    share a line.
    """
    assert str(Bullets(items=items)) == written


@mark.parametrize(
    "table",
    [
        param(
            Table(headers=["Check", "Hint"], rows=[["`a`", "b"], ["`c`", "d"]]),
            id = "rows"
        ),
        param(Table(headers=["Check"], rows=[]), id="no row"),
        param(
            Table(headers=["Pin", "Note"], rows=[["`a`", Table.cell("Run `a | b`.")]]),
            id = "an escaped pipe"
        )
    ]
)
def test_a_table_reads_back_as_it_was_written(table: Table):
    """
    Asserts a table read from the Markdown it writes holds the same headers
    and cells, a pipe `Table.cell` escaped among them, so a region can keep
    a column written by hand.
    """
    assert Table.read(str(table)) == table


def test_a_table_bolds_its_headers_and_rules_them_off_from_its_rows():
    """
    Asserts a table writes its header cells in bold, a rule of one dash
    run per column beneath them, and one line per row, the form every table
    under `docs/` takes.
    """
    assert str(Table(headers=["Check", "Hint"], rows=[["`a`", "b"], ["`c`", "d"]])) == (
        "| **Check** | **Hint** |\n|---|---|\n| `a` | b |\n| `c` | d |"
    )


def test_footnotes_annotate_each_drifted_definition_at_its_line(
    references : Bibliography,
    tmp_path   : Path
):
    """
    Asserts that a page holding a hand-edited definition of a study it
    cites, and a definition of a study it no longer cites, is annotated once
    for each definition at the line it sits at, and that writing the page
    leaves nothing drifted.
    """
    page = tmp_path / "cited.md"
    page.write_text(
        "Against the gauges[^lichtman2025].\n\n[^lichtman2025]: Retyped.\n\n"
        "[^hay2025]: No longer cited.\n",
        encoding = "utf-8"
    )
    notes = Footnotes(bibliography=references, name="footnotes", page=page)

    drifted = (
        "footnote differs from its entry in "
        "src/tidemark/site/citations/tables/references.bib or sits out of the order "
        "the file first cites it in, so run `mise run docs:render`"
    )

    assert [finding.annotation for finding in notes.findings] == [
        f"::error file={page},line=3::the lichtman2025 {drifted}",
        f"::error file={page},line=5::the hay2025 {drifted}"
    ]
    assert notes.write() is True
    assert notes.drift == []


def test_footnotes_in_step_but_for_the_closing_newline_read_as_drifted(
    references : Bibliography,
    tmp_path   : Path
):
    """
    Asserts that a page whose definitions all match the bibliography but
    which lacks its closing newline is still reported as drifted, in one
    finding on the whole file, so the audit fails on every page `write`
    would rewrite.
    """
    page  = tmp_path / "cited.md"
    notes = Footnotes(bibliography=references, name="footnotes", page=page)
    page.write_text("Against the gauges[^lichtman2025].\n", encoding="utf-8")
    notes.write()
    page.write_text(
        page.read_text(encoding="utf-8").removesuffix("\n"),
        encoding = "utf-8"
    )

    assert [finding.annotation for finding in notes.findings] == [
        f"::error file={page}::the footnotes region has drifted from the "
        "declaration it is rendered from, so run `mise run docs:render`"
    ]


@mark.parametrize(
    ("rows", "columns"),
    [
        param(
            [{"b": 1, "a": [2]}, {"b": 3, "a": []}],
            {"a": [[2], []], "b": [1, 3]},
            id = "rows"
        ),
        param([], {}, id="empty")
    ]
)
def test_a_document_writes_the_rows_under_each_key_as_one_list_per_field(
    rows    : list[dict[str, object]],
    columns : dict[str, list[object]]
):
    """
    Asserts each key named takes one list per field the rows name, each list
    holding that field of every row in order, and none where the key holds
    no row, while every other entry stays as it stands.
    """
    document = {"radius": 2, "rows": rows, "kept": [{"c": 1}]}

    assert Document.columned(document, "rows") == {**document, "rows": columns}


def test_json_is_laid_out_as_prose_lays_out_a_dictionary():
    """
    Asserts an object's plain values come first in alphabetical order with
    their colons aligned, ahead of the collections, that a list keeps its
    order, and that each string, `null`, and `true` reads back unchanged.
    """
    text = (
        '{"zone": 1, "id": {"b": [3, 1, 2], "aa": []}, "flag": true, '
        '"note": "say \\"hi\\" ⚓", "none": null}\n'
    )
    laid = Document.laid(text)

    assert laid == (
        '{\n    "flag" : true,\n    "none" : null,\n    "note" : "say \\"hi\\" ⚓",\n'
        '    "zone" : 1,\n    "id"   : {"aa": [], "b": [3, 1, 2]}\n}\n'
    )
    assert from_json(laid) == from_json(text)


def test_only_the_marked_region_is_replaced(stale: StaleRegion):
    """
    Asserts the prose on either side of the markers survives a render
    unchanged while the stale table between them goes.
    """
    region = stale("| **Column** |\n|---|")

    assert region.spliced(region.page.read_text(encoding="utf-8")) == (
        "before\n\n<!-- tidemark-stations -->\n\n| **Column** |\n|---|\n\n"
        "<!-- /tidemark-stations -->\n\nafter\n"
    )
