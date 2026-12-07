"""
Pins `Talk`, covering which folders the package holds a talk in, when a talk
needs building, the blob ids a build records, the Vite commands it runs, and
the stop it opens at, beside `Stop`, covering the forms a stop is written
in.
"""

from common.talks      import building, serving
from pytest            import fixture, mark
from pytest_subprocess import FakeProcess

from tidemark.site.docs.talks        import Stop, Talk
from tidemark.site.identity.terminal import Failure

pytestmark = mark.reads()


@fixture
def built(fp: FakeProcess, talk: Talk) -> Talk:
    """
    Builds the talk once through a `vite build` that succeeds, as `building`
    answers it.
    """
    building(fp, talk)
    talk.build()

    return talk


def test_a_build_hands_vite_the_configuration_the_package_holds():
    """
    Asserts that the Vite configuration a build names is a file the
    repository holds.
    """
    assert Talk(name="1.0").configuration.is_file()


def test_a_build_runs_vite_over_the_talk_into_its_build(built: Talk, fp: FakeProcess):
    """
    Asserts that a build runs Vite from `docs/` over the talk's folder
    under the package's configuration, into the talk's folder under
    `.cache/presentations/`, and that its ledger counts the files the build
    read.
    """
    assert list(map(str, fp.calls[0])) == [
        str(built.vite),
        "build",
        str(built.folder),
        "--config",
        str(built.root / Talk.package / "config" / "vite.config.ts"),
        "--outDir",
        str(built.root / ".cache" / "presentations" / "1.0")
    ]
    assert built.ledger.items[0].count == 1


def test_a_build_that_fails_records_no_ids(fp: FakeProcess, talk: Talk):
    """
    Asserts that a build Vite fails records nothing, so the talk still needs
    building, and hands back what Vite printed.
    """
    building(fp, talk, returncode=1)
    built = talk.build()

    assert built.returncode == 1
    assert "a line on standard error" in built.stderr
    assert not talk.stamp.exists()
    assert talk.stale


def test_a_build_with_unreadable_blob_ids_needs_building(built: Talk):
    """
    Asserts that a build whose recorded blob ids are not valid JSON needs
    building again rather than failing.
    """
    built.stamp.write_text("{", encoding="utf-8")

    assert built.stale


@mark.parametrize("gone", ["index.html", "read.ids.json", "read.json", "slides.json"])
def test_a_build_missing_a_part_needs_building(built: Talk, gone: str):
    """
    Asserts that a build whose page, whose list of files read, whose
    recorded blob ids, or whose beats of each slide have gone needs building
    again, however current the files it read.
    """
    assert not built.stale

    (built.built / gone).unlink()

    assert built.stale


def test_a_file_gone_since_the_build_makes_the_talk_stale(fp: FakeProcess, talk: Talk):
    """
    Asserts that a file the last build read and that has gone since makes
    the talk stale, that the file returning as it was makes it current
    again, and that a talk no build has listed needs building.
    """
    building(
        fp,
        talk,
        read = ["docs/classroom/presentations/1.0/index.html", "docs/gone.ts"]
    )
    gone  = talk.root / "docs" / "gone.ts"
    moved = gone.with_suffix(".junk")
    gone.write_bytes(b"export {}\n")
    talk.build()

    assert not talk.stale

    gone.rename(moved)

    assert talk.stale

    moved.rename(gone)

    assert not talk.stale
    assert Talk(name="0.9").stale


def test_a_talk_needs_building_until_a_build_records_what_it_read(
    fp   : FakeProcess,
    talk : Talk
):
    """
    Asserts that a talk with no build needs building, that a build which
    succeeds records the blob id of each file it read, so the talk no longer
    needs it, and that a change to any file it read makes it stale again.
    """
    assert talk.stale
    building(fp, talk)

    assert talk.build().returncode == 0
    assert not talk.stale

    (talk.folder / "index.html").write_text("changed\n", encoding="utf-8")

    assert talk.stale


@mark.parametrize(
    ("stop", "opened"),
    [
        (None, ["--open"]),
        (Stop(beat=2, slide=7), ["--open", "/#7.2"])
    ],
    ids = ["start", "stop"]
)
def test_serving_previews_the_build_and_opens_the_browser(
    fp     : FakeProcess,
    opened : list[str],
    stop   : Stop | None,
    talk   : Talk
):
    """
    Asserts that serving runs Vite's preview of the build with `--open`,
    naming the page at the hash of the stop where one is given, and hands
    back the status it exits with.
    """
    serving(fp, talk, returncode=3)

    assert talk.serve(stop) == 3
    assert fp.calls[0][-len(opened) :] == opened


def test_the_package_holds_a_talk_in_each_folder_holding_a_page(talk: Talk):
    """
    Asserts that every folder of the package holding a page is a talk, in
    order of name, and a folder holding none, such as the stage the talks
    share, is not.
    """
    for folder, page in (("0.9", "index.html"), ("stage", "stage.css")):
        (talk.root / Talk.package / folder).mkdir()
        (talk.root / Talk.package / folder / page).touch()

    assert [named.name for named in Talk.named()] == ["0.9", "1.0"]


def test_the_vite_command_sits_in_the_node_modules_at_the_repository_root(talk: Talk):
    """
    Asserts that the Vite command a build runs is the launcher the site's
    install places under the repository root.
    """
    assert talk.vite == talk.root / "node_modules" / ".bin" / "vite"


@mark.parametrize(
    ("written", "read"),
    [
        ("7", Stop(beat=1, slide=7)),
        ("7.2", Stop(beat=2, slide=7)),
        ("07.10", Stop(beat=10, slide=7)),
        ("7.", None),
        (".2", None),
        ("7.2.1", None),
        ("-7", None),
        (" 7", None),
        ("seven", None),
        ("\u0667", None)
    ],
    ids = [
        "slide", "beat", "padded", "open-beat", "no-slide",
        "three-parts", "signed", "spaced", "word", "non-ascii-digit"
    ]
)
def test_a_stop_reads_a_slide_and_a_beat(read: Stop | None, written: str):
    """
    Asserts that a stop reads `<slide>.<beat>` or a slide alone at its first
    beat, each in the digits 0 to 9, and reads nothing else.
    """
    assert Stop.read(written) == read


@mark.parametrize(
    ("written", "stop"),
    [
        ("1", Stop(beat=1, slide=1)),
        ("2.2", Stop(beat=2, slide=2))
    ],
    ids = ["first", "last"]
)
def test_a_talk_opens_at_a_stop_it_holds(built: Talk, stop: Stop, written: str):
    """
    Asserts that a talk reads a stop naming a slide its build wrote and a
    beat that slide holds.
    """
    assert built.stop(written) == stop


@mark.parametrize(
    ("written", "problem", "remedy"),
    [
        ("3", "is no slide of 1.0", "name one from 1 to 2"),
        ("0.1", "is no slide of 1.0", "name one from 1 to 2"),
        ("one", "is no slide of 1.0", "name one from 1 to 2"),
        ("1.4", "is no beat of slide 1", "name one from 1.1 to 1.3"),
        ("2.0", "is no beat of slide 2", "name one from 2.1 to 2.2")
    ],
    ids = ["past-the-slides", "slide-zero", "unread", "past-the-beats", "beat-zero"]
)
def test_a_talk_refuses_a_stop_it_lacks(
    built   : Talk,
    problem : str,
    remedy  : str,
    written : str
):
    """
    Asserts that a talk refuses a stop that names no slide its build wrote,
    or that is not written as a stop, by naming the slides it holds. It
    refuses a stop that names a beat its slide does not hold by naming that
    slide's beats.
    """
    assert built.stop(written) == Failure(item=written, problem=problem, remedy=remedy)
