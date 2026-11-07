"""
Holds `building`, which answers the `vite build` a talk runs through `fp`,
writing the page, the list of what the build read, and the beats of each
slide where it succeeds, beside `serving`, which answers the `vite preview`
a talk serves through.
"""

from collections.abc   import Sequence
from json              import dumps
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen

from tidemark.site.docs.talks import Talk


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
    writes the built page, `read.json` listing `read`, and `slides.json`
    listing the beats of a talk of two slides, the first in three beats and
    the second in two, as the package's Vite configuration does.
    """

    def wrote(_: FakePopen):
        """
        Writes the build's page, its list of what it read, and the beats of
        each slide.
        """
        talk.built.mkdir(exist_ok=True, parents=True)
        (talk.built / "index.html").write_text("built\n", encoding="utf-8")
        talk.listing.write_text(dumps(list(read)), encoding="utf-8")
        talk.outline.write_text(
            dumps([["The coast", "A pass", "The team"], ["Thank you", "Credits"]]),
            encoding = "utf-8"
        )

    fp.register(
        [str(talk.vite), "build", fp.any()],
        callback   = None if returncode else wrote,
        returncode = returncode,
        stderr     = "vite: a line on standard error\n",
        stdout     = "vite: a line on standard output\n"
    )


def serving(fp: FakeProcess, talk: Talk, *, returncode: int = 0):
    """
    Registers one `vite preview` of `talk`, which exits with `returncode`.
    """
    fp.register([str(talk.vite), "preview", fp.any()], returncode=returncode)
