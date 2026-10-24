"""
Pins the `tidemark present` command, covering the talk it refuses, the
toolchain it needs, when it builds, and the build it serves.
"""

from common.cli        import invoke
from common.talks      import building
from pytest            import MonkeyPatch, mark
from pytest_subprocess import FakeProcess

from tidemark.docs.talks import Talk


def serving(fp: FakeProcess, talk: Talk):
    """
    Registers the `vite preview` a talk serves through, which exits zero.
    """
    fp.register([str(talk.vite), "preview", fp.any()])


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


def test_the_present_command_needs_the_site_packages(talk: Talk):
    """
    Asserts that the command exits 1 where the site's packages are not
    installed, naming the task that installs them.
    """
    talk.vite.unlink()
    result = invoke("present", "1.0")

    assert result.code == 1
    assert result.reported.endswith("is not installed · mise run site:install")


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


def test_the_present_command_stops_cleanly_from_the_keyboard(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    talk        : Talk
):
    """
    Asserts that a server stopped with Ctrl-C ends the command with a zero
    status.
    """

    def interrupted(self: Talk) -> int:
        """
        Stops the server as a press of Ctrl-C does.
        """
        raise KeyboardInterrupt

    building(fp, talk)
    monkeypatch.setattr(Talk, "serve", interrupted)

    assert invoke("present", "1.0").code == 0
