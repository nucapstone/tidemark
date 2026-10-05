"""
Pins `Page`, covering which markers cite a study, where the definitions it
writes are placed and in what order, what it leaves as the file wrote it,
and the line it reports each drifted definition at.
"""

from pytest import fixture, mark, raises

from tidemark.citations.pages   import Mismatch, Page
from tidemark.citations.schemas import Bibliography, Study


def defined(key: str) -> str:
    """
    Writes the definition the `studied` bibliography holds for `key`.
    """
    link = f"<https://doi.org/10.1/{key}>"
    return f'[^{key}]: {key.title()} 2024. "A Study." *Water* 1: 2. {link}'


@fixture(scope="module")
def studied() -> Bibliography:
    """
    Holds three studies under `ames2024`, `bell2024`, and `cole2024`, each
    by one author, so each definition is short enough to read in a case.
    """
    return Bibliography(
        studies = {
            key: Study(
                doi      = f"10.1/{key}",
                journal  = "Water",
                key      = key,
                pages    = "2",
                surnames = [key.title()],
                title    = "A Study",
                volume   = "1",
                year     = "2024"
            )
            for key in ["ames2024", "bell2024", "cole2024"]
        }
    )


def test_a_definition_no_marker_cites_is_removed_wherever_it_sits(
    studied: Bibliography
):
    """
    Asserts that a definition of a study the page no longer cites is removed
    with every line it spans, whether it sits in the middle of the page over
    two lines or at the end, leaving the prose around it in place.
    """
    page = Page(
        text =
        "One[^ames2024].\n\n[^bell2024]: Stale,\n    over two lines.\n\n"
        f"Two.\n\n{defined('ames2024')}\n\n[^cole2024]: Stale too.\n"
    )

    assert page.cited(studied) == f"One[^ames2024].\n\nTwo.\n\n{defined('ames2024')}\n"


def test_a_definition_out_of_order_is_reported_once_as_the_one_that_moved(
    studied: Bibliography
):
    """
    Asserts that two definitions written in the reverse of the order the
    page cites them are reported as one mismatch naming `ames2024`, at line
    3 where `cited` would write it, rather than once for its removal and
    again for its addition.
    """
    page = Page(
        text =
        "One[^ames2024], two[^bell2024].\n\n"
        f"{defined('bell2024')}\n\n{defined('ames2024')}\n"
    )

    assert page.drifted(studied) == [Mismatch(key="ames2024", line=3)]


def test_a_drift_names_its_problem_in_the_annotations_words():
    """
    Asserts that a drift naming a study says its definition differs from its
    entry or sits out of order, and that one naming none says only the blank
    lines around the definitions have drifted.
    """
    assert Mismatch(key="ames2024", line=3).problem == (
        "the ames2024 footnote differs from its entry in docs/references.bib "
        "or sits out of the order the file first cites it in"
    )
    assert Mismatch(
        line = 3
    ).problem == "the blank lines around the footnote definitions have drifted"


def test_a_footnote_under_another_label_stays_as_the_page_writes_it(
    studied: Bibliography
):
    """
    Asserts that a note under a label that does not take the form of a key
    keeps its definition where the page wrote it, while the definition of
    the study the page cites is written after it.
    """
    page = Page(text="One[^ames2024], a note[^note].\n\n[^note]: My own words.\n")

    assert page.cited(studied) == (
        "One[^ames2024], a note[^note].\n\n[^note]: My own words.\n\n"
        f"{defined('ames2024')}\n"
    )


@mark.parametrize(
    "text",
    [
        "No study here.\n", "A note[^note].\n\n\n[^note]: Mine.",
        "`[^ames2024]` in code.\n",
        "```markdown\nOne[^ames2024].\n\n[^ames2024]: Shown.\n```\n"
    ],
    ids = [
        "no-footnote", "own-footnote-only",
        "key-in-a-code-span", "definition-in-a-fence"
    ]
)
def test_a_page_citing_no_study_comes_back_as_it_stands(
    studied : Bibliography,
    text    : str
):
    """
    Asserts that a page with no citation and no definition of a study is
    returned byte for byte, so the task leaves every other tracked file
    alone.
    """
    assert Page(text=text).cited(studied) == text


def test_a_key_naming_no_entry_is_refused_at_its_line(studied: Bibliography):
    """
    Asserts that a marker whose key names no entry raises naming the line
    of the marker, rather than writing a page GitHub would show the bare
    label on.
    """
    page = Page(text="One[^ames2024].\n\nTwo[^zhu2099].\n")

    with raises(
        ValueError,
        match = r"^line 3: zhu2099 names no entry in docs/references\.bib$"
    ):
        page.cited(studied)


def test_a_line_separator_inside_a_line_leaves_the_definitions_in_place(
    studied: Bibliography
):
    """
    Asserts that a Unicode line separator inside a line of prose, which
    markdown-it reads as text rather than as a line break, leaves the lines
    counted as markdown-it counts them, so the stale definition is the line
    replaced and the blank line above it stays.
    """
    page = Page(text="One\u2028two[^ames2024].\n\n[^ames2024]: Stale.\n")

    assert page.cited(studied) == f"One\u2028two[^ames2024].\n\n{defined('ames2024')}\n"


@mark.parametrize(
    ("text", "drifted"),
    [
        (
            "One[^ames2024].\n\n[^ames2024]: A retyped title.\n",
            [Mismatch(key="ames2024", line=3)]
        ),
        (
            "One[^ames2024], two[^bell2024].\n\n"
            f"{defined('ames2024')}\n",
            [Mismatch(key="bell2024", line=3)]
        ),
        (
            f"One[^ames2024].\n\n{defined('ames2024')}\n\n{defined('cole2024')}\n",
            [Mismatch(key="cole2024", line=5)]
        ),
        (
            f"One[^ames2024].\n\n\n{defined('ames2024')}\n",
            [Mismatch(line=3)]
        )
    ],
    ids = ["retyped", "missing", "uncited", "blank-lines"]
)
def test_each_drifted_definition_is_reported_at_its_line(
    drifted : list[Mismatch],
    studied : Bibliography,
    text    : str
):
    """
    Asserts that `drifted` reports each of these under its key:

    - A definition that differs from its entry, at the line it sits at
    - A definition the page lacks, at the page's last line
    - A definition no marker cites, at the line it sits at

    A change to the blank lines alone is reported with no key.
    """
    assert Page(text=text).drifted(studied) == drifted


@mark.parametrize(
    "text",
    [
        "One[^ames2024].\n",
        "One[^ames2024].\n\n[^bell2024]: Stale,\n    over two lines.\n\nTwo.\n",
        "One[^ames2024], a note[^note].\n\n[^note]: My own words.\n",
        "Two[^cole2024], one[^ames2024].\n\n[^cole2024]: A stale title.\n"
    ],
    ids = ["marker-alone", "stale-in-the-middle", "other-label", "out-of-order"]
)
def test_a_page_written_once_is_already_in_the_form_it_is_written_in(
    studied : Bibliography,
    text    : str
):
    """
    Asserts that writing a page a second time changes nothing and reports no
    drift, so the check passes straight after the task has run.
    """
    written = Page(text=Page(text=text).cited(studied))

    assert written.cited(studied) == written.text
    assert written.drifted(studied) == []


def test_a_marker_in_code_an_inline_note_or_another_label_cites_nothing():
    """
    Asserts that only a marker whose label takes the form of a key cites a
    study, whether in running prose or in a table cell, while a marker in a
    code span or a fenced block, an inline note, and a label such as `note`
    cite nothing.
    """
    page = Page(
        text =
        "One[^bell2024] and `[^ames2024]`, a note[^note], and ^[an aside].\n\n"
        "```markdown\n[^cole2024]\n```\n\n"
        "| **Study** |\n|---|\n| [^ames2024] |\n"
    )

    assert page.citations == [(1, "bell2024"), (9, "ames2024")]


def test_a_page_whose_last_citation_went_keeps_its_prose_alone(studied: Bibliography):
    """
    Asserts that a page citing no study any longer, while it still defines
    one, comes back as its prose with the stale definition removed and no
    definitions written after it.
    """
    assert Page(text="Prose.\n\n[^ames2024]: Stale.\n").cited(studied) == "Prose.\n"


def test_the_definitions_land_at_the_end_in_the_order_the_page_first_cites_each(
    studied: Bibliography
):
    """
    Asserts that each study's definition is written once at the end of the
    page in the order its first marker appears, a blank line between two of
    them, whatever order the page wrote them in.
    """
    page = Page(
        text =
        f"Two[^cole2024], one[^ames2024], again[^cole2024].\n\n"
        f"{defined('ames2024')}\n\n[^cole2024]: A stale title.\n"
    )

    assert page.cited(studied) == (
        "Two[^cole2024], one[^ames2024], again[^cole2024].\n\n"
        f"{defined('cole2024')}\n\n{defined('ames2024')}\n"
    )
