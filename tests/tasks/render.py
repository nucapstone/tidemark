"""
Pins what the render task itself decides, meaning the call that writes a
drifted page, the check that reports one without writing, and the unknown
flag it refuses, beside the title of the Python coverage report and the link
from each general page to the reference.
"""

from collections.abc import Callable
from coverage        import Coverage
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from types           import ModuleType

from tidemark.docs.outputs import Region


@fixture
def render(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the render task script.
    """
    return load_task(".mise/tasks/docs/render.py")


@fixture
def stale(monkeypatch: MonkeyPatch, render: ModuleType, tmp_path: Path) -> Region:
    """
    Points the task at one region over a scratch page whose table is out of
    date, with prose on either side of the markers.
    """
    page = tmp_path / "stations.md"
    page.write_text(
        "before\n\n<!-- tidemark-stations -->\n\nstale\n\n"
        "<!-- /tidemark-stations -->\n\nafter\n",
        encoding = "utf-8"
    )
    region = Region(name="stations", page=page, rendered=lambda: "fresh")
    monkeypatch.setattr(
        render.Outputs,
        "shipped",
        classmethod(lambda cls: cls([region]))
    )
    return region


def test_a_call_writes_the_page_once_and_then_finds_it_current(
    capsys : CaptureFixture[str],
    render : ModuleType,
    stale  : Region
):
    """
    Asserts a plain call rewrites a drifted page, that the check then
    passes, and that a second call has nothing left to write.
    """
    assert render.main() == 0
    assert "Rendered" in capsys.readouterr().out
    assert render.main(check=True) == 0
    assert render.main() == 0
    assert capsys.readouterr().out == ""


def test_an_unknown_flag_is_refused(render: ModuleType, stale: Region):
    """
    Asserts a mistyped `--check` stops the task rather than falling through
    to the path that writes.
    """
    with raises(SystemExit) as stopped:
        render.app(["--chekc"])

    assert stopped.value.code == 1
    assert "stale" in stale.page.read_text(encoding="utf-8")


def test_check_reports_the_drift_and_leaves_the_page_alone(
    capsys : CaptureFixture[str],
    render : ModuleType,
    stale  : Region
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


@mark.parametrize(
    "commit, title",
    [
        param("0123456", "Python coverage of 0123456", id="a-workflow-run"),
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
