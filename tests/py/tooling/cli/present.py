"""
Pins the `tidemark present` command, covering the talk it refuses, the
toolchain it needs, when it builds, the build it serves, the stop it opens
the talk at, and the packages it loads.
"""

from common.cli          import invoke
from common.interpreters import loaded
from common.talks        import building, serving
from json                import dumps
from pathlib             import Path
from pytest              import MonkeyPatch, mark
from pytest_subprocess   import FakeProcess

from tidemark.site.docs.talks import Stop, Talk

pytestmark = mark.reads("src/tidemark")


@mark.usefixtures("talk")
def test_the_present_command_refuses_a_talk_the_package_lacks():
    """
    Asserts that the command exits 1 for a name no folder of the package
    holds, naming each talk it does hold.
    """
    result = invoke("present", "0.1")

    assert result.code == 1
    assert result.refused == (
        "0.1 is no talk under docs/classroom/presentations · name one of 1.0"
    )


def test_reading_a_talks_blob_ids_loads_no_pytest(tmp_path: Path):
    """
    Asserts that `tidemark present` reads the blob ids of a talk's files
    without loading `pytest`, which only the development group installs.
    """
    talk = Talk(name="1.0", root=tmp_path)
    read = talk.listing.relative_to(tmp_path).as_posix()
    talk.built.mkdir(parents=True)
    talk.listing.write_text(dumps([read]), encoding="utf-8")

    assert "pytest" not in loaded(
        "from pathlib import Path; from tidemark.site.docs.talks import Talk; "
        f"Talk(name='1.0', root=Path({str(tmp_path)!r})).ids"
    )


def test_the_present_command_needs_the_site_packages(talk: Talk):
    """
    Asserts that the command exits 1 where the site's packages are not
    installed, naming the task that installs them.
    """
    talk.vite.unlink()
    result = invoke("present", "1.0")

    assert result.code == 1
    assert result.reported.endswith("is not installed · mise run site:install")


@mark.parametrize(
    ("argv", "word", "builds"),
    [
        ((), "Kept", 1),
        (("--rebuild",), "Built", 2)
    ],
    ids = ["current", "rebuilt"]
)
def test_the_present_command_builds_only_where_it_must(
    argv   : tuple[str, ...],
    builds : int,
    fp     : FakeProcess,
    talk   : Talk,
    word   : str
):
    """
    Asserts that a talk built once and unchanged since is kept unless the
    command is told to build it again, closing on the word naming which, and
    is served either way.
    """
    building(fp, talk)
    building(fp, talk)
    serving(fp, talk)
    serving(fp, talk)

    assert invoke("present", "1.0").output.split()[0] == "Built"

    result = invoke("present", "1.0", *argv)

    assert result.code == 0
    assert result.output.split()[0] == word
    assert fp.call_count([str(talk.vite), "build", fp.any()]) == builds


def test_the_present_command_opens_the_talk_at_a_stop(fp: FakeProcess, talk: Talk):
    """
    Asserts that `--slide` opens the browser at the page whose hash names
    the slide and the beat.
    """
    building(fp, talk)
    serving(fp, talk)

    assert invoke("present", "1.0", "--slide", "2.2").code == 0
    assert fp.calls[-1][-2:] == ["--open", "/#2.2"]


def test_the_present_command_prints_a_failed_build(fp: FakeProcess, talk: Talk):
    """
    Asserts that a build Vite fails exits 1, printing what Vite printed
    above the failure line, and serves nothing.
    """
    building(fp, talk, returncode=1)
    result = invoke("present", "1.0")

    assert result.code == 1
    assert "a line on standard output vite: a line on standard error" in result.reported
    assert result.reported.endswith("did not build · read Vite's output above")
    assert fp.call_count([str(talk.vite), "preview", fp.any()]) == 0


@mark.parametrize(
    ("slide", "refused"),
    [
        ("3", "3 is no slide of 1.0 · name one from 1 to 2"),
        ("1.4", "1.4 is no beat of slide 1 · name one from 1.1 to 1.3"),
        ("", "is no slide of 1.0 · name one from 1 to 2")
    ],
    ids = ["slide", "beat", "empty"]
)
def test_the_present_command_refuses_a_stop_the_talk_lacks(
    fp      : FakeProcess,
    refused : str,
    slide   : str,
    talk    : Talk
):
    """
    Asserts that `--slide` naming a slide or a beat the talk does not hold
    exits 1 once the talk is built, naming what it does hold, and serves
    nothing.
    """
    building(fp, talk)
    result = invoke("present", "1.0", "--slide", slide)

    assert result.code == 1
    assert result.refused == refused
    assert fp.call_count([str(talk.vite), "preview", fp.any()]) == 0


def test_the_present_command_stops_cleanly_from_the_keyboard(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    talk        : Talk
):
    """
    Asserts that a server stopped with Ctrl-C ends the command with a zero
    status.
    """

    def interrupted(self: Talk, *_: Stop | None) -> int:
        """
        Stops the server as a press of Ctrl-C does, wherever it opens the
        talk.
        """
        raise KeyboardInterrupt

    building(fp, talk)
    monkeypatch.setattr(Talk, "serve", interrupted)

    assert invoke("present", "1.0").code == 0
