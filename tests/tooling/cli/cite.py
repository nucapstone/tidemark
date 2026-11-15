"""
Pins the `tidemark cite` command, covering the definitions it prints for a
pull request or an issue to take, what it prints for a key no entry holds,
how it refuses a call naming no key, and the drift its `--check` prints.
"""

from collections.abc import Callable
from common.cli      import invoke
from pytest          import CaptureFixture, MonkeyPatch, mark, param

from tidemark.site.citations.schemas import Bibliography

pytestmark = mark.usefixtures("shelved")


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


def test_cite_refuses_a_call_naming_no_key_and_no_check(capsys: CaptureFixture):
    """
    Asserts that a call naming no key and passing no `--check` prints a
    failure line naming both and exits 1, rather than printing an empty line
    and exiting 0.
    """
    ran = invoke("cite")

    assert (ran.code, ran.errors.splitlines()) == (
        1,
        ["   Failed ▌ names no entry  · name a key to cite, or pass --check"]
    )
    assert capsys.readouterr().out == ""


@mark.parametrize(
    "keys, drift, code",
    [
        param((), [], 0, id="every-entry-clean"),
        param(
            ("lichtman2025",),
            ["lichtman2025 carries title as 'A' where doi.org reads 'B'"],
            1,
            id = "one-entry-drifted"
        )
    ]
)
def test_cite_check_prints_each_line_the_bibliography_drifts_by(
    code        : int,
    drift       : list[str],
    keys        : tuple[str, ...],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark cite --check` holds the entries the call names,
    or every entry where it names none, to their resolvers, through a bar
    counting the entries, and prints each line of drift whole, exiting 1
    where anything differs and 0 otherwise.
    """
    asked: list[tuple[str, ...]] = []

    def drifted(self: Bibliography, *named: str, track: Callable) -> list[str]:
        asked.append(named)
        return drift

    monkeypatch.setattr(Bibliography, "drift", drifted)
    ran = invoke("cite", "--check", *keys)

    assert (
        ran.code, asked,
        ran.output.splitlines()
    ) == (code, [keys], drift)
