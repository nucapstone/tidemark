"""
Pins the `tidemark cite` command, covering the definitions it prints for a
pull request or an issue to take, what it prints for a key no entry holds,
and how it refuses a call naming no key.
"""

from common.cli import invoke
from pytest     import CaptureFixture

from tidemark.citations.schemas import Bibliography


def test_cite_names_each_key_no_entry_holds_and_prints_no_definition(
    capsys: CaptureFixture
):
    """
    Asserts that `tidemark cite` prints a failure line for each key naming
    no entry and exits 1, printing no definition for the key among them that
    does name one.
    """
    result = invoke("cite", "zhu2099", "lichtman2025", "abe2001")

    assert result.code == 1
    assert result.errors.splitlines() == [
        f"   Failed ▌ {key}  not in docs/references.bib  · add its entry there first"
        for key in ("zhu2099", "abe2001")
    ]
    assert capsys.readouterr().out == ""


def test_cite_prints_each_definition_on_one_line_a_blank_line_apart(
    capsys     : CaptureFixture,
    references : Bibliography
):
    """
    Asserts that `tidemark cite` prints the definition each key's entry
    takes, in the order given and a blank line apart, each whole on one line
    whatever the terminal's width, as the task writes it on a page.
    """
    studies = references.studies
    assert invoke("cite", "watson2011", "lichtman2025").code == 0
    assert capsys.readouterr().out == (
        f"{studies['watson2011'].definition}\n\n{studies['lichtman2025'].definition}\n"
    )


def test_cite_refuses_a_call_naming_no_key():
    """
    Asserts that a call naming no key exits 2, the status cyclopts gives
    a usage error, with the error that the command requires an argument,
    rather than printing an empty line and exiting 0.
    """
    ran = invoke("cite")

    assert ran.code == 2
    assert "requires an argument" in ran.errors
