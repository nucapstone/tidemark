"""
Holds `building`, which answers the `vite build` a talk runs through `fp`,
writing the page and the list of what the build read where it succeeds.
"""

from collections.abc   import Sequence
from json              import dumps
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen

from tidemark.docs.talks import Talk


def building(
    fp         : FakeProcess,
    talk       : Talk,
    *,
    read       : Sequence[str] = ("docs/classroom/presentations/1.0/index.html",),
    returncode : int           = 0
):
    """
    Registers one `vite build` of `talk`, which exits with `returncode`,
    printing a line of its own to each stream, and where it exits zero
    writes the built page and `read.json` listing `read`, as the package's
    Vite configuration does.
    """

    def wrote(_: FakePopen):
        """
        Writes the build's page and its list of what it read.
        """
        talk.built.mkdir(exist_ok=True, parents=True)
        (talk.built / "index.html").write_text("built\n", encoding="utf-8")
        (talk.built / "read.json").write_text(dumps(list(read)), encoding="utf-8")

    fp.register(
        [str(talk.vite), "build", fp.any()],
        callback   = None if returncode else wrote,
        returncode = returncode,
        stderr     = "vite: a line on standard error\n",
        stdout     = "vite: a line on standard output\n"
    )
