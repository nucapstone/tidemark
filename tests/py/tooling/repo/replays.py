"""
Pins `Replay`, one replay of a release's data and site, covering where it
keeps its clone, the update and the checks it runs inside the clone and what
it writes of them, the fetches it seeds the clone through, the release it
compares the rebuild with, and the file-by-file comparison it writes beside
the rebuild, with every command answered by `pytest-subprocess`, so no test
reaches GitHub, beside a real clone of a tag from each side of the move of
the shipped files, which a replay finds by name.
"""

from asyncio            import Event, run as awaited
from collections.abc    import Callable, Mapping
from common.clones      import ambiguous_checkout, tagging
from common.granules    import aviso_path
from common.releases    import Releasing, tarred, viewed
from common.repo        import ROOT
from common.services    import taped
from common.snapshots   import snapshotted
from compression.zstd   import ZstdFile
from concurrent.futures import ThreadPoolExecutor
from contextlib         import ExitStack, nullcontext
from datetime           import UTC, datetime
from errno              import EACCES, EADDRINUSE
from io                 import BytesIO
from json               import dumps, loads
from os                 import getpid, strerror
from pathlib            import Path
from polars             import DataFrame
from pytest             import CaptureFixture, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess  import FakeProcess
from shlex              import join
from shutil             import copytree
from socket             import create_server, socket
from subprocess         import run
from sys                import executable
from tarfile            import ReadError, TarInfo, open as opened
from tempfile           import TemporaryDirectory
from unittest.mock      import Mock

from tidemark.analysis.pipeline.graph   import Graph
from tidemark.sources.storage.oci       import (
    ArchivedSnapshot, LayerDescriptor, OciLayout, OciPuller, Provenance, SAMPLES_LAYER_MEDIA_TYPE,
    SAMPLES_LAYER_TITLE
)
from tidemark.sources.storage.releases  import Credit, Pack, Release
from tidemark.sources.storage.shipped   import Worktrees
from tidemark.sources.storage.store     import Fingerprint, Store
from tidemark.sources.swot.origins      import Origins
from tidemark.tooling.repo              import replays
from tidemark.tooling.repo.clones       import Clone
from tidemark.tooling.repo.replays      import Check, Checked, Compared, Replay
from tidemark.tooling.repo.verification import OBSERVER, RULES

pytestmark = [mark.reads(), mark.usefixtures("cataloged")]
EXPERT     = "SWOT_L2_LR_SSH_Expert_001_009_20250601T000000_20250601T005112_PIC2_01.nc"
MONTH      = "20250101T000000Z--20250201T000000Z.parquet"
ORIGINAL   = "swot/SWOT_L2_LR_SSH_D/Expert"
COOPS      = f"gauges/NWLON_8418150/{MONTH}"
LEVEL3     = Path(aviso_path(1, 9)).name


@fixture
def tagged(monkeypatch: MonkeyPatch) -> Callable[[Mapping[str, bytes]], Replay]:
    """
    Makes the factory of a replay of tag `1.1.0`, which tags the files it
    is given in an origin, clones it, and holds two Level 2 parts in the
    replay's clone, with its release carrying no tar.

    Returns:
        The function taking the files the tag holds.
    """
    def replaying(files: Mapping[str, bytes]) -> Replay:
        root             = Store.repository()
        origin, checkout = root / "origin", root / "checkout"
        tagging(origin, files, "1.1.0")
        run(["git", "clone", "--quiet", str(origin), str(checkout)], check=True)
        monkeypatch.chdir(checkout)
        monkeypatch.setattr(Store, "repository", classmethod(lambda cls: checkout))
        replay = Replay(tag="1.1.0")
        replay.directory.mkdir(parents=True)
        Clone.tagged(replay.clone.path, "1.1.0")
        folder = replay.clone.path / "data" / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"
        folder.mkdir(parents=True)

        for began in ("20261010T000000", "20261011T000000"):
            name = f"SWOT_L2_LR_SSH_Expert_057_009_{began}_{began}_PGD0_01.nc"
            (folder / name).write_bytes(b"part")

        monkeypatch.setattr(
            Release,
            "tagged",
            classmethod(lambda cls, tag: Release.model_construct(assets=[], tag=tag))
        )

        return replay

    return replaying


def archived_pin(
    *,
    provenance : Provenance,
    published  : bool,
    snapshot   : replays.SnapshotManifest,
    through    : datetime | None = None
) -> ArchivedSnapshot:
    """
    Store the native manifest carrying the archive's recovery metadata.
    """
    digest, _ = OciLayout().assemble(
        snapshot.layers,
        provenance = provenance,
        through    = through.isoformat().replace("+00:00", "Z") if through else None
    )
    return ArchivedSnapshot(
        digest     = digest,
        provenance = provenance,
        published  = published,
        through    = through
    )


def carried(fp: FakeProcess, root: Path, *, carrying: bool):
    """
    Answers `gh release view` for release `1.1.0`, carrying the NOAA
    stations' tar beside `site.tar` where `carrying` is set, each file
    written under `root`.
    """
    tar, kept = root / Pack.COOPS.asset, root / Release.site
    tar.write_bytes(b"tar")
    kept.write_bytes(b"site")
    fp.register(
        ["gh", "release", "view", "1.1.0", fp.any()],
        stdout = viewed(
            {Pack.COOPS: [tar, *([kept] if carrying else [])]},
            days = 1,
            tag  = "1.1.0"
        )
    )


def gathered(count: int, meeting: socket):
    """
    Answers every connection once `count` of them have reached `meeting`,
    each with one byte, so no one leaves before the last has arrived.
    """
    with ExitStack() as arrivals:
        for each in [arrivals.enter_context(meeting.accept()[0]) for _ in range(count)]:
            each.sendall(b".")


def releasing(fp: FakeProcess, monkeypatch: MonkeyPatch, *tars: Path):
    """
    Answers each comparison of release `1.1.0` with the next of `tars` as
    the `site.tar` the download cache holds, the release listing the last,
    beside the commit `abc123` the clone heads.
    """
    taken = iter(tars)
    monkeypatch.setattr(
        Release,
        "downloaded",
        lambda release, names: iter([next(taken)])
    )
    fp.register(
        ["gh", "release", "view", "1.1.0", fp.any()],
        occurrences = len(tars),
        stdout      = viewed({Pack.COOPS: [tars[-1]]}, days=1, tag="1.1.0")
    )
    fp.register(
        ["git", "-C", fp.any(max=1, min=1), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )


def site(root: Path, *, files: dict[str, bytes]) -> Path:
    """
    Writes each of `files` under `root` at its path below the site's root.

    Returns:
        `root`.
    """
    for name, data in files.items():
        (root / name).parent.mkdir(exist_ok=True, parents=True)
        (root / name).write_bytes(data)

    return root


def started(replay: Replay) -> list[str]:
    """
    Lists when each Level 2 part left in the clone of `replay` begins.
    """
    return sorted(
        path.name.split("_")[7]
        for path in (replay.clone.path / "data" / "swot").rglob("*.nc")
    )


@mark.parametrize(
    "tag, kept",
    [param("1.1.0", "1.1.0", id="tag"), param(None, "working", id="working tree")]
)
@mark.usefixtures("data")
def test_a_replay_keeps_its_clone_under_the_cache_one_per_tag(
    kept : str,
    tag  : str | None
):
    """
    Asserts that a replay keeps its clone, the release's site, and what
    it found under `.cache/replay/`, one directory per tag and one for the
    working tree, and builds the rebuild inside the clone.
    """
    replay = Replay(tag=tag)
    within = Store.repository() / ".cache" / "replay" / kept

    assert (replay.directory, replay.clone.path, replay.rebuilt, replay.released) == (
        within,
        within / "repo",
        within / "repo" / "docs" / ".vitepress" / "dist",
        within / "released"
    )


@mark.parametrize(
    "tag, previews",
    [
        param("1.1.0", ("previews", "1.1.0"), id="tag"),
        param(None, ("previews",), id="working tree")
    ]
)
@mark.usefixtures("data")
def test_a_replay_keeps_the_preview_cards_of_its_tag_beside_the_checkout(
    monkeypatch : MonkeyPatch,
    previews    : tuple[str, ...],
    tag         : str | None,
    tmp_path    : Path
):
    """
    Asserts that a replay of a tag shares a preview cache of that tag's own
    under the checkout's, so a later clone of the tag reads the cards an
    earlier one drew while its own code empties no other build's, and that
    a replay of the working tree shares the checkout's own. Both reuse the
    files a seed downloads across worktrees.
    """
    monkeypatch.delenv("ORAS_CACHE", raising=False)
    monkeypatch.setattr(
        Worktrees,
        "read",
        classmethod(
            lambda cls, checkout: Worktrees(
                paths = (checkout,),
                root  = tmp_path / "project"
            )
        )
    )
    assert Replay(tag=tag).caches == {
        "oci"      : tmp_path / "project" / ".cache" / "oci",
        "previews" : Store.repository().joinpath(".cache", *previews),
        "releases" : tmp_path / "project" / ".cache" / "releases"
    }


@mark.usefixtures("data")
def test_replay_shares_the_bun_downloads_that_1_5_0_keeps_in_the_clone():
    """
    The 1.5.0 checkout still overrides Bun's default cache directory.
    """
    assert Replay(tag="1.5.0").caches["bun"] == Store.repository() / ".cache" / "bun"


@mark.parametrize("tag", ["1.1.0", ""], ids=["tag", "working tree"])
def test_each_step_reads_the_replay_its_task_set_off_the_environment(
    monkeypatch : MonkeyPatch,
    tag         : str
):
    """
    Asserts that a step reads the tag the task set in `REPLAYED_TAG`, and
    the working tree where the task set it empty.
    """
    monkeypatch.setenv("REPLAYED_TAG", tag)

    assert Replay.from_environment().tag == (tag or None)


def test_a_bind_refused_for_another_reason_raises(monkeypatch: MonkeyPatch):
    """
    Asserts that a bind on 127.0.0.1 refused for any reason but the port
    being in use raises rather than reading as a port another process holds.
    """
    def binding(*_: object):
        raise OSError(EACCES, strerror(EACCES))

    monkeypatch.setattr(replays, "create_server", binding)

    with raises(OSError, match=strerror(EACCES)):
        Replay.holding(4173)


def test_a_check_runs_with_mise_quiet_so_its_lines_hold_only_the_task_s_own(
    tmp_path: Path
):
    """
    Asserts that a check runs under `MISE_QUIET`, which keeps the line mise
    prints naming each task it starts out of the lines the check records.
    """
    checked = awaited(
        replays.Check.ran(
            tmp_path / "cache",
            Clone(path=tmp_path),
            [executable, "-c", "import os; print(os.environ.get('MISE_QUIET'))"],
            Clone(path=tmp_path).environment
        )
    )

    assert checked.lines == ["1"]


@fixture
def checking(monkeypatch: MonkeyPatch) -> Callable[[str], Replay]:
    """
    Makes the factory of a replay of tag `1.1.0` whose update and every
    check run the Python program it is given in this interpreter, under
    the name of each as its one argument, inside a clone directory of
    the replay's own holding the `data:measure` task. Each runs a real
    interpreter, since pytest-subprocess 1.6.0 fakes an asyncio process with
    a pipe transport Python 3.15 cannot finalize.

    Returns:
        The function taking the program.
    """
    def replaying(program: str) -> Replay:
        """
        Makes the clone directory and points the update and every check
        at `program`.

        Returns:
            The replay.
        """
        replay  = Replay(tag="1.1.0")
        measure = replay.clone.path / ".mise" / "tasks" / "data" / "measure"
        measure.parent.mkdir(parents=True)
        measure.touch()

        for named in ("checks", "updates"):
            monkeypatch.setattr(
                Replay,
                named,
                {
                    name: (executable, "-c", program, name)
                    for name in getattr(Replay, named)
                }
            )

        return replay

    return replaying


@fixture
def pinned_head(monkeypatch: MonkeyPatch):
    """
    Answers the commit a stand-in clone heads, one that holds no Git
    repository to read it from.
    """
    monkeypatch.setattr(Clone, "head", property(lambda clone: "abc123"))


@mark.usefixtures("data")
def test_a_replay_runs_every_check_and_writes_what_each_found(
    checking: Callable[[str], Replay]
):
    """
    Asserts that a replay writes beside the clone whether the update and
    each check passed and every line it printed, to stdout and to stderr
    alike, the update first and the checks in the order they are named, each
    computing into a cache of its own named for it.
    """
    replay = checking(
        "from os import environ\n"
        "from sys import argv, exit, stderr\n"
        "print('warned', file=stderr)\n"
        "print(environ['HAMILTON_CACHE_DIR'], end='\\n\\n')\n"
        "exit(argv[1] in {'compare', 'schedule'})\n"
    )

    assert {name: each.passed for name, each in replay.check().items()} == {
        "catalog"   : True,
        "compare"   : False,
        "measure"   : True,
        "render"    : True,
        "samples"   : True,
        "schedule"  : False,
        "snapshots" : True
    }

    written = loads(replay.results.read_text(encoding="utf-8"))

    assert list(written) == [*Replay.updates, *Replay.checks]
    assert written["schedule"] == {
        "command" : join(Replay.checks[Checked.SCHEDULE]),
        "passed"  : False,
        "lines"   : [
            "warned",
            str(
                replay.clone.path / ".cache" / "hamilton" / "schedule"
            )
        ]
    }
    assert {name: each["lines"] for name, each in written.items()} == {
        name: ["warned", str(replay.clone.path / ".cache" / "hamilton" / name)]
        for name in Checked
    }


@mark.enable_socket
@mark.usefixtures("data")
def test_a_replay_runs_its_checks_at_once_after_the_update(
    checking: Callable[[str], Replay]
):
    """
    Asserts that the update ends before any check starts, passing only where
    it reads no check's mark, that every check but the measurement starts
    before any of them ends, each passing only once the others have joined
    it at one meeting, and that the measurement starts once the comparison
    has ended.
    """
    # A check passes once every check due at the meeting has connected and the
    # meeting answers, which it does the moment the last one arrives, and one
    # that no other joins fails after 30 s.
    with create_server(("127.0.0.1", 0)) as meeting, ThreadPoolExecutor(1) as pool:
        meeting.settimeout(30)
        port = meeting.getsockname()[1]
        pool.submit(gathered, len(Replay.checks) - 1, meeting)
        replay = checking(
            "from pathlib import Path\n"
            "from socket import create_connection\n"
            "from sys import argv, exit\n"
            f"names = {[str(name) for name in Replay.checks]}\n"
            "marks = [Path(name) for name in names if name != 'measure']\n"
            "Path(argv[1]).touch()\n"
            "if argv[1] == 'samples':\n"
            "    exit(any(map(Path.exists, marks)))\n"
            "if argv[1] == 'measure':\n"
            "    exit(not Path('compared').exists())\n"
            f"with create_connection(('127.0.0.1', {port}), timeout=30) as other:\n"
            "    missed = other.recv(1) != b'.' or not all(map(Path.exists, marks))\n"
            "if argv[1] == 'compare':\n"
            "    Path('compared').touch()\n"
            "exit(missed)\n"
        )
        failed = [name for name, each in replay.check().items() if not each.passed]

    assert failed == []


@mark.usefixtures("data")
def test_a_replay_whose_update_fails_starts_no_check(checking: Callable[[str], Replay]):
    """
    Asserts that a replay whose update of the samples table fails starts no
    check, and writes the update alone beside the clone as a failed check
    naming its command and each line it printed, which `failed` reads.
    """
    replay = checking(
        "from pathlib import Path\n"
        "from sys import argv, exit, stderr\n"
        "Path(argv[1]).touch()\n"
        "print('read no part', file=stderr)\n"
        "print('stopped')\n"
        "exit(1)\n"
    )
    replay.check()

    assert loads(replay.results.read_text(encoding="utf-8")) == {
        "samples": {
            "command" : join(Replay.updates[Checked.SAMPLES]),
            "passed"  : False,
            "lines"   : ["read no part", "stopped"]
        }
    }
    assert replay.failed == [Checked.SAMPLES]
    assert [name for name in Checked if (replay.clone.path / name).exists()] == [
        Checked.SAMPLES
    ]


@mark.usefixtures("data")
def test_a_replay_of_a_tag_without_the_measure_task_runs_the_checks_alone(
    checking: Callable[[str], Replay]
):
    """
    Asserts that a replay whose clone holds no `data:measure` task, as a tag
    through 1.2.0 holds none, runs every check with no update before them.
    """
    replay = checking("print('checked')")
    (replay.clone.path / ".mise" / "tasks" / "data" / "measure").unlink()

    assert list(replay.check()) == list(Replay.checks)


@mark.parametrize(
    "failing",
    [
        param((), id="every check passing"),
        param(("render", "schedule"), id="two failing")
    ]
)
@mark.usefixtures("data")
def test_a_replay_names_each_check_that_failed_in_the_order_it_ran(
    failing: tuple[str, ...]
):
    """
    Asserts that a replay reads each check `checks.json` records as failing,
    in the order the checks run, and none where every check passed.
    """
    replay = Replay(tag="1.1.0")
    replay.directory.mkdir(parents=True)
    replay.results.write_text(
        dumps(
            {
                name: {"command": "", "passed": name not in failing, "lines": []}
                for name in reversed(Replay.checks)
            }
        ),
        encoding = "utf-8"
    )

    assert replay.failed == list(failing)


@mark.parametrize(
    "evidence, passed, added",
    [
        param(
            {"compare": {"exact_exit": 1, "verdict": "numerical"}},
            True,
            [],
            id = "within limits"
        ),
        param(
            {
                "compare": {
                    "exact_exit" : 1,
                    "reason"     : "Unexplained differences in traces",
                    "verdict"    : "failed"
                }
            },
            False,
            ["Unexplained differences in traces"],
            id = "unexplained"
        ),
        param({}, False, ["Missing verification"], id="no verdict")
    ]
)
@mark.usefixtures("data")
def test_a_replay_reads_each_observed_check_by_its_verdict(
    added    : list[str],
    evidence : dict[str, dict],
    fp       : FakeProcess,
    passed   : bool
):
    """
    Asserts that an observed check passes where its verdict does, whatever
    it exited with, fails where the replay holds no verdict for it, and
    refuses a verdict written for other check results.
    """
    replay = Replay(tag="1.4.0")
    replay.directory.mkdir(parents=True)
    check = {"command": "python observer.py", "passed": False, "lines": ["drifted"]}
    replay.results.write_text(dumps({"compare": check}), encoding="utf-8")
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        occurrences = 2,
        stdout      = "abc123\n"
    )
    if evidence:
        (replay.directory / "verification.json").write_text(
            dumps(
                {
                    "checks"          : evidence,
                    "checks_sha256"   : Fingerprint.digest(replay.results),
                    "commit"          : "abc123",
                    "observer_sha256" : Fingerprint.digest(OBSERVER),
                    "rules_sha256"    : Fingerprint.digest(RULES),
                    "tag"             : "1.4.0"
                }
            ),
            encoding = "utf-8"
        )

    assert replay.effective_checks()["compare"] == check | {
        "passed" : passed,
        "lines"  : ["drifted", *added]
    }

    if evidence:
        replay.results.write_text(dumps({}), encoding="utf-8")
        with raises(ValueError, match="Stale"):
            replay.effective_checks()


@mark.parametrize(
    ("tag", "observable"),
    [
        param(None, True, id="working-tree"),
        param("1.2.0", False, id="an-earlier-release"),
        param("1.3.0", True, id="the-first-observed"),
        param("2.1.0", True, id="a-later-release"),
        param("staged", False, id="not-a-version")
    ]
)
def test_the_table_checks_are_observed_from_1_3_0_on(
    observable : bool,
    tag        : str | None
):
    """
    Asserts that every release from 1.3.0 on, and the working tree, has its
    table checks observed, whereas an earlier release keeps the exit alone.
    """
    assert Replay(tag=tag).observable is observable


def test_a_comparison_reports_the_files_each_site_holds_alone(tmp_path: Path):
    """
    The Pages reports, recording, and both names of a hashed chunk differ.
    """
    released = site(
        files = {
            "assets/theme.aaaa1111.js" : b"theme",
            "coverage-history.json"    : b"[]",
            "coverage.json"            : b"{}",
            "recording/talk-2.0.webm"  : b"talk",
            "suite.json"               : b"{}"
        },
        root = tmp_path / "released"
    )
    rebuilt  = site(tmp_path / "rebuilt", files={"assets/theme.bbbb2222.js": b"theme"})
    compared = Compared.read(rebuilt=rebuilt, released=released)

    assert compared.same == 0
    assert [(item.file, item.held) for item in compared.differ] == [
        ("assets/theme.aaaa1111.js", "released"),
        ("assets/theme.bbbb2222.js", "rebuilt"),
        ("coverage-history.json", "released"),
        ("coverage.json", "released"),
        ("recording/talk-2.0.webm", "released"),
        ("suite.json", "released")
    ]


def test_a_comparison_stops_on_an_unreadable_chunk(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A chunk listed by one site alone must still be readable.
    """
    released = tmp_path / "released"
    released.mkdir()
    rebuilt = site(tmp_path / "rebuilt", files={"new.js": b"theme"})
    monkeypatch.setattr(Fingerprint, "digest", Mock(side_effect=PermissionError))

    with raises(OSError, match="Unreadable or vanished files: new.js"):
        Compared.read(rebuilt=rebuilt, released=released)


@mark.usefixtures("data")
def test_a_replay_seeds_its_clone_with_every_tar_its_release_carries(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    subtests    : Subtests,
    tmp_path    : Path
):
    """
    Asserts that a replay of a tag moves each file of every tar its release
    carries beneath the clone's `data/`, under whichever manifest it records
    and through no command of the tag's own, unpacking every pack at once.
    """
    root   = tmp_path / "root"
    folder = root / "gauges" / "NWLON_8418150"
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text('{"recorded": "by the tag"}')
    (folder / MONTH).write_bytes(b"levels")
    (root / "swot" / "l3" / "unsmoothed").mkdir(parents=True)
    (root / "swot" / "l3" / "unsmoothed" / LEVEL3).write_bytes(b"part")

    snapshot = released.snapshot(
        carried = {
            Pack.COOPS: tarred(
                Pack.COOPS,
                folder,
                directory = tmp_path / "tars",
                root      = root
            ),

            Pack.SWOT_L3_UNSMOOTHED: tarred(
                Pack.SWOT_L3_UNSMOOTHED,
                root / "swot",
                directory = tmp_path / "tars",
                root      = root
            )
        }
    )
    released()
    monkeypatch.setattr(
        Replay,
        "selected_packs",
        property(lambda self: (Pack.COOPS, Pack.SWOT_L3_UNSMOOTHED))
    )
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 0

    data = replay.clone.path / "data"

    assert Store.manifest(data / "gauges" / "NWLON_8418150").read_text() == (
        '{"recorded": "by the tag"}'
    )
    assert (data / "swot" / "l3" / "unsmoothed" / LEVEL3).read_bytes() == b"part"

    for command in released.calls:
        with subtests.test(command=command):
            assert command[:2] != ["mise", "run"]

    assert capsys.readouterr().out.strip().endswith(
        f"Seeded coops.tar.zst, swot-l3-unsmoothed.tar.zst from {snapshot.reference}"
    )


@mark.parametrize(
    "system, cloning",
    [
        param("darwin", ["cp", "-c", "-R"], id="macOS"),
        param("linux", ["cp", "-R", "--reflink=always"], id="Linux")
    ]
)
@mark.usefixtures("data")
def test_a_second_seed_of_a_tag_lays_in_the_store_the_first_kept(
    cloning     : list[str],
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    system      : str,
    tmp_path    : Path
):
    """
    Asserts that a second seed of a tag lays the store the first one
    kept into a fresh clone's `data/` through the system's cloning `cp`,
    downloading no tar again.
    """
    root = tmp_path / "root"
    (root / "swot" / "l3" / "unsmoothed").mkdir(parents=True)
    (root / "swot" / "l3" / "unsmoothed" / LEVEL3).write_bytes(b"part")
    written = tarred(
        Pack.SWOT_L3_UNSMOOTHED,
        root / "swot",
        directory = tmp_path / "tars",
        root      = root
    )
    released.snapshot({Pack.SWOT_L3_UNSMOOTHED: written})
    released(carried={Pack.SWOT_L3_UNSMOOTHED: written})
    monkeypatch.setattr(replays, "platform", system)
    released.contexts[-1].register(
        [*cloning, released.fp.any(max=2, min=2)],
        callback = lambda process: copytree(
            process.args[-2],
            process.args[-1],
            dirs_exist_ok = True
        ),
        occurrences = 2
    )
    monkeypatch.setattr(
        Replay,
        "selected_packs",
        property(lambda self: (Pack.SWOT_L3_UNSMOOTHED,))
    )
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 0

    downloads = sum(call[2] == "download" for call in released.calls)
    part      = replay.clone.path / "data" / "swot" / "l3" / "unsmoothed" / LEVEL3
    part.unlink()

    assert replay.seed() == 0
    assert part.read_bytes() == b"part"
    assert sum(call[2] == "download" for call in released.calls) == downloads
    assert [list(each[:-2]) for each in released.calls if each[0] == "cp"] == [
        cloning, cloning
    ]


@mark.usefixtures("data")
def test_a_seed_where_one_pack_fails_to_download_exits_1_keeping_no_store(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that where one pack of a seed fails to download, the seed exits
    1 after a line naming the piece and why, keeping no store, so a later
    seed downloads every pack again rather than laying in part of one.
    """
    root = tmp_path / "root"

    for folder in ("gauges/NWLON_8418150", "swot/l3/unsmoothed"):
        (root / folder).mkdir(parents=True)
        (root / folder / "kept.nc").write_bytes(b"part")

    released.snapshot(
        carried = {
            pack: tarred(pack, root / folder, directory=tmp_path / "tars", root=root)
            for pack, folder in (
                (Pack.COOPS, "gauges"),
                (Pack.SWOT_L3_UNSMOOTHED, "swot")
            )
        }
    )
    monkeypatch.setattr(
        OciPuller,
        "pull_layers",
        Mock(side_effect=replays.Unseeded("missing layer"))
    )
    monkeypatch.setattr(
        Replay,
        "selected_packs",
        property(lambda self: (Pack.COOPS, Pack.SWOT_L3_UNSMOOTHED))
    )
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 1
    assert capsys.readouterr().out == "0.4.0 seeded no store, since missing layer\n"
    assert not replay.store.exists()
    assert not list(replay.directory.glob(".store-*"))


@mark.usefixtures("data")
def test_a_replay_copies_its_store_into_the_clone_where_it_cannot_clone(
    fp: FakeProcess
):
    """
    Asserts that where `cp` cannot clone the store a seed kept, the replay
    copies each file of the store into the clone's `data/`, keeping the
    store.
    """
    replay = Replay(tag="0.4.0")
    (replay.store / "swot").mkdir(parents=True)
    (replay.store / "swot" / "pass.nc").write_bytes(b"part")
    fp.register(["cp", fp.any()], returncode=1)

    replay.lay()

    assert (replay.clone.path / "data" / "swot" / "pass.nc").read_bytes() == b"part"
    assert (replay.store / "swot" / "pass.nc").read_bytes() == b"part"


@mark.parametrize(
    "tables, manifests",
    [
        param("src/tidemark/swot", "src/tidemark/swot", id="before the move"),
        param(
            "src/tidemark/sources/swot/tables",
            "src/tidemark/sources/swot/manifests",
            id = "after the move"
        )
    ]
)
@mark.parametrize(
    "recorded, kept",
    [
        param(False, ["20261010T000000"], id="no record of parts"),
        param(True, ["20261010T000000", "20261011T000000"], id="a record of parts")
    ]
)
@mark.usefixtures("data")
def test_a_replay_seeds_a_tag_from_either_side_of_the_move(
    kept      : list[str],
    manifests : str,
    recorded  : bool,
    tables    : str,
    tagged    : Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a replay clones a tag from either side of the move, finds
    its `looks.parquet` and its `parts.json` at the paths that tag holds,
    and so drops each Level 2 part of a pass beginning after the last pass
    its schedule saw only where the tag holds no `parts.json`, whichever
    directory the tag keeps the parts in.
    """
    looks = BytesIO()
    DataFrame(
        {
            "seen" : [True, False],
            "time" : [
                datetime(2026, 10, 10, 6, tzinfo=UTC),
                datetime(2026, 10, 31, 6, tzinfo=UTC)
            ]
        }
    ).write_parquet(looks)
    replay = tagged(
        {
            f"{tables}/looks.parquet": looks.getvalue(),
            **(
                {f"{manifests}/parts.json": Origins().model_dump_json().encode()}
                if recorded
                else {}
            )
        }
    )

    replay.trim()
    assert started(replay) == kept


@mark.usefixtures("data")
def test_recovered_schedules_keep_the_pass_after_the_last_gauge_crossing(
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch
):
    """
    Pins the inclusive cutoff, including the pass that sets the archived
    cycle starts but crosses no gauge.
    """
    cataloged["0.2.0"] = replays.DataPins.parse(
        replays.SnapshotManifest.destination().read_bytes()
    ).archive["0.2.0"]
    replay = Replay(tag="0.2.0")
    monkeypatch.setattr(
        replays.Shipped,
        "paths",
        property(lambda self: {"looks.parquet": "looks.parquet"})
    )
    swot = replay.clone.path / "data" / "swot"
    swot.mkdir(parents=True)
    starts = ["20260921T222519", "20260922T222604", "20260925T213512"]
    for start in starts:
        (swot / f"SWOT_L2_LR_SSH_Expert_056_341_{start}_end.nc").touch()

    replay.trim()

    assert started(replay) == starts[:2]


@mark.usefixtures("data")
def test_a_replay_of_a_tag_shipping_no_schedule_keeps_every_part(
    tagged: Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a tag holding no `looks.parquet` keeps each Level 2 part.
    """
    replay = tagged({"src/tidemark/swot/schemas.py": b""})

    replay.trim()
    assert started(replay) == ["20261010T000000", "20261011T000000"]


@mark.usefixtures("data", "unshared")
def test_a_historical_seed_uses_every_pinned_pack_before_predictions(
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Restore a historical inventory without requiring newer predictions.
    """
    files = {
        Pack.CATALOG            : "gauges/catalog/answers.json",
        Pack.COAST              : "coast/coastline.parquet",
        Pack.COOPS              : f"gauges/8419317/{MONTH}",
        Pack.ERDDAP             : f"gauges/Hohonu_tide_Bath_ME/{MONTH}",
        Pack.GEOID              : "geoid/us_noaa_g2018u0.tif",
        Pack.GNSS               : "gnss/midas.IGS.txt",
        Pack.SWOT_EXPERT        : f"swot/l2/expert/{EXPERT}",
        Pack.SWOT_L3_UNSMOOTHED : f"swot/l3/unsmoothed/{LEVEL3}",
        Pack.SWOT_UNSMOOTHED    : "swot/l2/unsmoothed/" + EXPERT.replace(
            "Expert",
            "Unsmoothed"
        ),
        Pack.USGS               : f"gauges/USGS_tide_Augusta_ME/{MONTH}"
    }

    tape                = taped(tmp_path / "catalog", ("https://example.test", b"body"))
    packs               = {pack: {name: b"data"} for pack, name in files.items()}
    packs[Pack.CATALOG] = {
        f"gauges/catalog/{path.name}": path.read_bytes() for path in tape.files()
    }
    cataloged["1.4.0"] = archived_pin(
        provenance = Provenance.PACKS,
        published  = False,
        snapshot   = snapshotted(
            OciLayout(),
            packs,
            root = tmp_path / "archive"
        )
    )
    monkeypatch.setattr(Replay, "trim", lambda self: None)
    replay = Replay(tag="1.4.0")
    replay.clone.path.mkdir(parents=True)
    assert replay.seed() == 0
    assert set(replays.SeededRecord.read(replay.seeded_path).packs) == set(files)
    assert replay.model_copy(update={"only": replays.ReplayScope.DATA}).seed() == 0


@mark.usefixtures("data", "unshared")
def test_a_seed_lays_a_snapshot_s_samples_in_the_clone_and_not_the_store(
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the samples layer of a snapshot lands in the clone's
    `data/swot/samples/`, which the store a later replay reuses never holds,
    and that a layer holding a file outside that folder seeds nothing.
    """
    snapshot = snapshotted(
        OciLayout(),
        {Pack.GNSS: {"gnss/midas.IGS.txt": b"data"}},
        root = tmp_path / "built"
    )

    def sampled(name: str) -> ArchivedSnapshot:
        built = tmp_path / "samples.tar.zst"
        with ZstdFile(built, "w") as packed, opened(fileobj=packed, mode="w|") as tar:
            member      = TarInfo(name)
            member.size = 4
            tar.addfile(member, BytesIO(b"data"))
        digest, size = OciLayout().put_file(built)
        layer        = LayerDescriptor(
            digest            = digest,
            media_type        = SAMPLES_LAYER_MEDIA_TYPE,
            size              = size,
            title             = SAMPLES_LAYER_TITLE,
            uncompressed_size = 4
        )
        return archived_pin(
            provenance = Provenance.PACKS,
            published  = False,
            snapshot   = snapshot.model_copy(
                update = {"layers": (*snapshot.layers, layer)}
            )
        )

    cataloged["1.4.0"] = sampled("swot/samples/part.parquet")
    monkeypatch.setattr(Replay, "trim", lambda self: None)
    replay = Replay(tag="1.4.0")
    replay.clone.path.mkdir(parents=True)

    assert replay.seed() == 0
    assert (replay.clone.path / "data/swot/samples/part.parquet").is_file()
    assert not (replay.store / "swot").exists()

    cataloged["1.4.0"] = sampled("coast/part.parquet")

    assert replay.seed() == 1


@mark.parametrize("tag", ["1.0.0", "1.1.0", "1.2.0"])
@mark.usefixtures("data", "pins")
def test_unpinned_replay_never_uses_release_archives(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    tag         : str
):
    """
    A tag without an OCI pin cannot seed data from GitHub.
    """
    lookup = Mock()
    monkeypatch.setattr(Release, "tagged_public", lookup)
    replay = Replay(tag=tag)
    assert replay.seed() == 1
    assert "no pinned OCI snapshot" in capsys.readouterr().out
    assert not replay.seeded_path.exists()
    lookup.assert_not_called()


@mark.usefixtures("data")
def test_a_legacy_release_missing_the_requested_pack_cannot_seed(
    tagged: Callable[[Mapping[str, bytes]], Replay]
):
    """
    A tag without a catalog archive cannot produce a catalog receipt.
    """
    replay = tagged({"src/tidemark/swot/schemas.py": b""})
    scoped = replay.model_copy(update={"only": replays.ReplayScope.CATALOG})
    assert scoped.seed() == 1
    assert not scoped.seeded_path.exists()


@mark.usefixtures("data")
def test_a_replay_of_a_release_it_cannot_read_exits_1_naming_why(
    capsys   : CaptureFixture[str],
    released : Releasing
):
    """
    Asserts that a replay of a tag `gh` cannot read fails on a line naming
    the tag and why, seeding nothing.
    """
    released(refused="HTTP 404")

    assert Replay(tag="9.9.9").seed() == 1
    assert "9.9.9 seeded no store" in capsys.readouterr().out


@mark.usefixtures("data")
def test_a_replay_of_the_working_tree_seeds_nothing(fp: FakeProcess):
    """
    Asserts that a replay of the working tree reads the local store, asking
    `gh` for nothing.
    """
    assert Replay(tag=None).seed() == 0
    assert not fp.calls


@mark.usefixtures("data", "dated")
def test_a_replay_writes_what_it_found_beside_the_rebuild(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay compares the rebuild with the release's site it
    already unpacked, leaving out the `replay.json` an earlier comparison
    wrote beside a rebuild it kept, and writes beside the rebuild the tag,
    the commit the clone holds, the release, each check, and the comparison.
    """
    replay = Replay(tag="1.1.0")
    carried(fp, tmp_path, carrying=True)
    site(
        root = replay.released_for(
            digest = Fingerprint.digest(tmp_path / Release.site),
            tag    = "1.1.0"
        ),
        files = {"index.html": b"front", "visuals.json": b"{}"}
    )
    site(
        files = {"index.html": b"front", "replay.json": b"{}", "visuals.json": b"{}"},
        root  = replay.rebuilt
    )
    (replay.directory / "checks.json").write_text("{}", encoding="utf-8")
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    replay.compare()

    assert loads(replay.found.read_text(encoding="utf-8")) == {
        "commit"   : "abc123",
        "release"  : "1.1.0",
        "tag"      : "1.1.0",
        "checks"   : {},
        "compared" : {
            "same"   : 2,
            "differ" : []
        }
    }


@mark.parametrize(
    "carrying, compared",
    [param(True, "0.5.0", id="carried"), param(False, None, id="none carried")]
)
@mark.usefixtures("dated")
def test_the_working_tree_is_compared_with_the_newest_release_carrying_a_site(
    carrying : bool,
    compared : str | None,
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of the working tree compares its rebuild with the
    newest published release carrying a site, and with none where no release
    does.
    """
    tar = tmp_path / Pack.COOPS.asset
    tar.write_bytes(b"tar")
    (tmp_path / Release.site).write_bytes(b"site")
    fp.register(
        ["gh", "release", "list", fp.any()],
        stdout = dumps(
            [
                {"publishedAt": "2026-10-28T05:00:00Z", "tagName": "0.6.0"},
                {"publishedAt": "2026-10-21T05:00:00Z", "tagName": "0.5.0"}
            ]
        )
    )
    fp.register(
        ["gh", "release", "view", "0.6.0", fp.any()],
        stdout = viewed({Pack.COOPS: [tar]}, days=1, tag="0.6.0")
    )
    fp.register(
        ["gh", "release", "view", "0.5.0", fp.any()],
        stdout = viewed(
            {Pack.COOPS: [tar, *([tmp_path / Release.site] if carrying else [])]},
            days = 8,
            tag  = "0.5.0"
        )
    )

    assert getattr(Replay(tag=None).compared_with, "tag", None) == compared


@mark.parametrize(
    "carrying, compared",
    [param(True, "1.1.0", id="carried"), param(False, None, id="none carried")]
)
@mark.usefixtures("dated")
def test_a_tag_is_compared_with_its_own_release_where_it_carries_a_site(
    carrying : bool,
    compared : str | None,
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of a tag compares its rebuild with that release
    alone, and with none where that release carries no site.
    """
    carried(fp, tmp_path, carrying=carrying)

    assert getattr(Replay(tag="1.1.0").compared_with, "tag", None) == compared


@mark.usefixtures("data", "dated")
def test_a_release_carrying_no_site_leaves_the_replay_nothing_to_compare(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of a release carrying no site downloads nothing,
    unpacks nothing, and writes beside the rebuild that it compared nothing.
    """
    replay = Replay(tag="1.1.0")
    site(replay.rebuilt, files={"index.html": b"front"})
    replay.results.write_text("{}", encoding="utf-8")
    carried(fp, tmp_path, carrying=False)
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    assert (
        replay.compare(),
        replay.released.exists(),
        loads(replay.found.read_text(encoding="utf-8"))
    ) == (
        None, False,
        {
            "commit"   : "abc123",
            "compared" : None,
            "release"  : None,
            "tag"      : "1.1.0",
            "checks"   : {}
        }
    )


@mark.usefixtures("data", "pinned_head")
def test_a_replay_of_the_working_tree_reads_the_local_store_through_links(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a replay of the working tree links each entry of the local
    store but its `runs/` into its clone's `data/`, dropping a link to
    `runs/` the clone already holds, and installs the clone's toolchain and
    packages with neither `mise` nor `uv` held offline, so a clone whose
    lockfiles pin what the caches lack downloads it.
    """
    replay = Replay(tag=None)
    store  = Store()
    (store.root / "swot" / "l2").mkdir(parents=True)
    (store.root / "swot" / "l3").mkdir(parents=True)
    (store.root / "swot" / "samples").mkdir(parents=True)
    (store.root / "gauges").mkdir()
    (store.root / ".scratch").mkdir()
    store.runs.mkdir()
    (replay.clone.path / "data").mkdir(parents=True)
    (replay.clone.path / "data" / "runs").symlink_to(store.runs)
    (replay.clone.path / "data" / "swot").symlink_to(store.root / "swot")
    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(lambda cls, path: cls(path=path))
    )
    offline = []
    shared  = []
    monkeypatch.setattr(Clone, "shared", lambda clone, caches: shared.extend(caches))
    fp.register(
        ["mise", fp.any()],
        callback = lambda process: offline.append(
            {process.kwargs["env"].get(key) for key in ("MISE_OFFLINE", "UV_OFFLINE")}
        ),
        occurrences = 3
    )

    replay.prepare()
    replay.install()

    clone_swot = replay.clone.path / "data" / "swot"
    assert not clone_swot.is_symlink()
    assert (clone_swot / "l2").is_symlink()
    assert (clone_swot / "l2").resolve() == (store.root / "swot" / "l2").resolve()
    assert (clone_swot / "l3").is_symlink()
    assert (clone_swot / "l3").resolve() == (store.root / "swot" / "l3").resolve()
    assert not (clone_swot / "samples").exists()
    assert not (replay.clone.path / "data" / ".scratch").exists()
    assert (replay.clone.path / "data" / "gauges").is_symlink()
    assert not (replay.clone.path / "data" / "runs").exists()
    assert [call[:3] for call in fp.calls] == [
        ["mise", "install", "--quiet"],
        ["mise", "x", "--"],
        ["mise", "run", "site:install"]
    ]
    assert (shared, offline) == (["oci", "previews", "releases"], [{None}] * 3)

    # A second preparation keeps existing links and leaves local samples alone.
    (clone_swot / "samples").mkdir()
    replay.prepare()
    assert (clone_swot / "samples").is_dir()
    assert (clone_swot / "l2").samefile(store.root / "swot" / "l2")
    assert (replay.clone.path / "data" / "gauges").samefile(store.root / "gauges")


@mark.usefixtures("data")
def test_preparation_records_the_commit_its_clone_heads_for_the_steps_reading_it(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that preparing a replay writes the commit its clone heads into
    `commit.json`, rewriting it only once the clone heads another, so the
    steps listing it run again after a commit and are skipped otherwise.
    """
    replay = Replay(tag=None)
    replay.clone.path.mkdir(parents=True)
    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(lambda cls, path: cls(path=path))
    )
    monkeypatch.setattr(Clone, "shared", lambda clone, caches: None)
    recorded = replay.directory / "commit.json"
    written  = []

    for commit in ("abc123", "abc123", "def456"):
        monkeypatch.setattr(
            Clone,
            "head",
            property(lambda clone, commit=commit: commit)
        )
        replay.prepare()
        written.append((loads(recorded.read_bytes()), recorded.stat().st_mtime_ns))

    assert [read for read, _ in written] == [
        {"commit": "abc123"},
        {"commit": "abc123"},
        {"commit": "def456"}
    ]
    assert written[0][1] == written[1][1]


@mark.usefixtures("data", "pinned_head")
def test_a_replay_of_the_working_tree_makes_the_data_folder_neither_holds(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a replay of the working tree prepares its clone over a
    checkout holding no `data/`, making the clone's.
    """
    replay = Replay(tag=None)
    Store().root.rmdir()
    replay.clone.path.mkdir(parents=True)
    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(lambda cls, path: cls(path=path))
    )
    monkeypatch.setattr(Clone, "shared", lambda clone, caches: None)

    replay.prepare()

    assert (replay.clone.path / "data").is_dir()


@mark.usefixtures("data", "dated")
def test_a_replay_stopped_while_unpacking_unpacks_the_whole_site_again(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a replay whose unpack of the release's `site.tar` stops
    after the first file, as a `site.tar` cut short in its second file stops
    it, leaves no release's site beside its clone, so a rerun unpacks every
    file and compares the rebuild with the whole site rather than naming
    each file the stopped unpack left out as held by the rebuild alone.
    """
    files  = {"index.html": b"front", "reproduce/clone.html": b"clone"}
    replay = Replay(tag="1.1.0")
    built  = site(tmp_path / "built", files=files)
    tar    = tmp_path / Release.site
    cut    = tmp_path / "cut.tar"
    site(replay.rebuilt, files=files)
    replay.results.write_text("{}", encoding="utf-8")

    with opened(tar, "w") as packed:
        for name in files:
            packed.add(built / name, arcname=name)

    with opened(tar) as packed:
        cut.write_bytes(tar.read_bytes()[: packed.getmembers()[1].offset_data + 2])

    releasing(fp, monkeypatch, cut, tar)
    landed = []
    monkeypatch.setattr(
        replays,
        "TemporaryDirectory",
        lambda **kwargs: landed.append(kwargs["dir"]) or TemporaryDirectory(**kwargs)
    )

    with raises(ReadError):
        replay.compare()

    left     = sorted(path.name for path in replay.directory.iterdir())
    compared = replay.compare()

    assert (left, compared.same, compared.differ, landed) == (
        ["checks.json", "repo"],
        2,
        [],
        [replay.directory] * 2
    )


@mark.parametrize(
    ("listed", "found", "holder"),
    [
        param(None, True, None, id="free"),
        param("p4821\ncnode\nf23\n", True, "node (PID 4821)", id="taken"),
        param(
            "p4821\ncnode\nf23\np4822\ncnode\nf24\n",
            True,
            "node (PID 4821) and node (PID 4822)",
            id = "shared"
        ),
        param("", True, "a process `lsof` cannot name", id="unlisted"),
        param("", False, "a process that installing `lsof` would name", id="no lsof")
    ]
)
def test_a_port_taken_names_each_process_listening_on_it(
    found       : bool,
    fp          : FakeProcess,
    holder      : str | None,
    listed      : str | None,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a port a server can bind on 127.0.0.1 names no holder,
    whereas a taken one names each process `lsof` lists listening on it by
    its command and PID, a process `lsof` cannot name where it lists none,
    or a process installing `lsof` would name where it is not installed.
    """
    def binding(*_: object) -> nullcontext[None]:

        if listed is not None:
            raise OSError(EADDRINUSE, strerror(EADDRINUSE))

        return nullcontext()

    monkeypatch.setattr(replays, "create_server", binding)
    monkeypatch.setattr(
        replays,
        "which",
        lambda name: f"/usr/sbin/{name}" if found else None
    )

    if found:
        fp.register(
            ["lsof", "-nP", "-iTCP:4173", "-sTCP:LISTEN", "-Fc"],
            returncode = int(not listed),
            stdout     = listed or ""
        )

    assert Replay.holding(4173) == holder


@mark.enable_socket
def test_a_port_a_socket_listens_on_reads_as_taken_until_it_closes(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a port a socket listens on at 127.0.0.1 reads as taken by
    the process `lsof` lists for it, and as free once that socket closes.
    """
    monkeypatch.setattr(replays, "which", lambda name: name)

    with create_server((Replay.host, 0)) as listening:
        port = listening.getsockname()[1]
        fp.register(
            ["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-Fc"],
            stdout = f"p{getpid()}\ncpython\nf3\n"
        )
        held = Replay.holding(port)

    assert (held, Replay.holding(port)) == (f"python (PID {getpid()})", None)


@mark.parametrize(
    ("made", "stopped", "ports", "printed"),
    [
        param(
            ("released", "rebuilt"),
            False,
            Replay.ports,
            "The release's site at {0}, the rebuild at {1}",
            id = "served"
        ),
        param(
            ("released", "rebuilt"),
            True,
            Replay.ports,
            "The release's site at {0}, the rebuild at {1}",
            id = "stopped"
        ),
        param(
            ("rebuilt",),
            False,
            Replay.ports[1:],
            "The rebuild at {0}, since this replay has no release's site to serve "
                "beside it",
            id = "alone"
        )
    ]
)
@mark.usefixtures("data")
def test_a_replay_serves_the_release_s_site_beside_the_rebuild(
    capsys      : CaptureFixture[str],
    made        : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    ports       : tuple[int, ...],
    printed     : str,
    stopped     : bool
):
    """
    Asserts that a replay serves the rebuild through the clone's own `vite
    preview` beside the release's site where one was unpacked, each on its
    own port, prints where each stands or why the rebuild stands alone,
    and stops each where the reader interrupts it, a rebuild served alone
    reading no port but its own, so another process holding the release's
    port leaves it served, and each server logging only its warnings.
    """
    started = []

    class Served:
        """
        Stands in for one server, interrupted where the case says so.
        """

        def __init__(self, argv: list[str], **kwargs: object):
            started.append(argv)
            self.stopped = False

        def terminate(self):
            self.stopped = True

        def wait(self):

            if stopped:
                raise KeyboardInterrupt

    replay = Replay(tag="1.1.0")

    for site in made:
        getattr(replay, site).mkdir(parents=True)

    monkeypatch.setattr("tidemark.tooling.repo.replays.Popen", Served)
    monkeypatch.setattr(
        Replay,
        "holding",
        staticmethod(
            {port: "node (PID 4821)" for port in Replay.ports if port not in ports}.get
        )
    )
    addresses = replay.serve()

    assert addresses == [f"http://127.0.0.1:{port}/" for port in ports]
    assert [argv[argv.index("--port") + 1] for argv in started] == list(map(str, ports))
    assert {argv[argv.index("--logLevel") + 1] for argv in started} <= {"warn"}
    assert {argv[0] for argv in started} == {str(replay.vite)}
    assert capsys.readouterr().out == f"{printed.format(*addresses)}\n"


@mark.parametrize(
    "placed",
    [Path("node_modules"), Path("docs") / "node_modules"],
    ids = ["root", "docs"]
)
@mark.usefixtures("data")
def test_a_replay_serves_through_the_vite_launcher_the_clone_installed(placed: Path):
    """
    Asserts that a replay starts the `vite` launcher in the `node_modules`
    its clone's install made, at the root for a release holding the root
    manifest and under `docs/` for one tagged before the manifest moved.
    """
    replay   = Replay(tag="1.1.0")
    launcher = replay.clone.path / placed / ".bin" / "vite"

    launcher.parent.mkdir(parents=True)
    launcher.touch()

    assert replay.vite == launcher


def test_a_rebuild_compared_with_the_release_s_site_names_each_file_by_its_visuals(
    tmp_path: Path
):
    """
    Asserts that a comparison counts the files both sites hold alike, names
    each file that differs beside each visual the rebuild's `visuals.json`
    says it feeds and leaves out the hidden files the Pages artifact leaves
    out.
    """
    weighed = {
        "calendar" : {"data": [], "files": ["methods/schedule.html"]},
        "front"    : {"data": [], "files": ["index.html"]},
        "ring"     : {"data": [], "files": ["methods/schedule.html", "assets/map.js"]}
    }
    released = site(
        files = {
            ".nojekyll"             : b"",
            "visuals.json"          : dumps(weighed).encode(),
            "index.html"            : b"front",
            "methods/schedule.html" : b"old"
        },
        root = tmp_path / "released"
    )
    rebuilt = site(
        root  = tmp_path / "rebuilt",
        files = {
            "index.html"            : b"front",
            "methods/schedule.html" : b"new",
            "visuals.json"          : dumps(weighed).encode()
        }
    )

    assert Compared.read(rebuilt=rebuilt, released=released).model_dump() == {
        "same"   : 2,
        "differ" : [
            {
                "file"    : "methods/schedule.html",
                "held"    : "both",
                "visuals" : ["calendar", "ring"]
            }
        ]
    }


def test_replay_active_checks_matches_py_tasks_and_nested_snapshot_tests(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts against real git clones that `Replay.active_checks` matches
    `.py` tasks (such as `.mise/tasks/docs/render.py`) and nested snapshot
    test files beneath both `tests/site/` and `docs/.vitepress/tests/`.
    """
    origin_modern = tmp_path / "origin_modern"
    clone_modern  = tmp_path / "clone_modern"
    tagging(
        origin_modern,
        {
            ".mise/tasks/data/catalog"   : b"#!/bin/sh\n",
            ".mise/tasks/data/compare"   : b"#!/bin/sh\n",
            ".mise/tasks/data/measure"   : b"#!/bin/sh\n",
            ".mise/tasks/data/schedule"  : b"#!/bin/sh\n",
            ".mise/tasks/docs/render.py" : b"#!/usr/bin/env python\n",
            ".mise/tasks/site/test"      : b"#!/bin/sh\n",
            "src/tidemark/sources/swot/manifests/parts.json": b'{"catalog":{"c":{}}}\n',
            "tests/site/config/figures.test.ts"       : b"test\n",
            "tests/site/shared/preview/seals.test.ts" : b"test\n",
            "tests/site/shared/reel/terrain.test.ts"  : b"test\n"
        },
        "2.0.0"
    )
    run(["git", "clone", "--quiet", str(origin_modern), str(clone_modern)], check=True)

    origin_legacy = tmp_path / "origin_legacy"
    clone_legacy  = tmp_path / "clone_legacy"
    tagging(
        origin_legacy,
        {
            ".mise/tasks/site/test": b"#!/bin/sh\n",
            "docs/.vitepress/tests/config/figures.test.ts": b"test\n"
        },
        "1.1.0"
    )
    run(["git", "clone", "--quiet", str(origin_legacy), str(clone_legacy)], check=True)

    monkeypatch.setattr(
        Replay,
        "clone",
        property(
            lambda self: Clone(
                path = clone_modern if self.tag == "2.0.0" else clone_legacy
            )
        )
    )

    modern = Replay(tag="2.0.0").active_checks()
    assert set(modern) == {
        Checked.CATALOG, Checked.COMPARE, Checked.MEASURE,
        Checked.RENDER, Checked.SCHEDULE, Checked.SNAPSHOTS
    }
    assert modern[Checked.SNAPSHOTS][-3:] == (
        "config/figures.test.ts", "preview/seals.test.ts", "reel/terrain.test.ts"
    )

    legacy = Replay(tag="1.1.0").active_checks()
    assert set(legacy) == {Checked.SNAPSHOTS}
    assert legacy[Checked.SNAPSHOTS][-1] == "config/figures.test.ts"


def test_replay_capability_gates_catalog_on_historical_tags(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Replay.active_checks` skips `data:catalog -- --check` on
    historical tags whose `parts.json` lacks a `catalog` entry and includes
    it on tags that record `catalog`.
    """
    origin    = tmp_path / "origin"
    old_clone = tmp_path / "old"
    new_clone = tmp_path / "new"

    tagging(
        origin,
        {
            ".mise/tasks/data/catalog"  : b"#!/bin/sh\n",
            ".mise/tasks/data/schedule" : b"#!/bin/sh\n",
            "src/tidemark/sources/swot/manifests/parts.json": b'{"schedule":{}}\n'
        },
        "1.0.0"
    )
    run(["git", "clone", "--quiet", str(origin), str(old_clone)], check=True)
    replay_old = Replay(tag="1.0.0")
    monkeypatch.setattr(
        Replay,
        "clone",
        property(
            lambda self: Clone(path=old_clone if self.tag == "1.0.0" else new_clone)
        )
    )
    assert Checked.CATALOG not in replay_old.active_checks()
    assert Checked.SCHEDULE in replay_old.active_checks()

    origin2 = tmp_path / "origin2"
    tagging(
        origin2,
        {
            ".mise/tasks/data/catalog"  : b"#!/bin/sh\n",
            ".mise/tasks/data/schedule" : b"#!/bin/sh\n",
            "src/tidemark/sources/swot/manifests/parts.json": b'{"catalog":{"x":{}}}\n'
        },
        "2.0.0"
    )
    run(["git", "clone", "--quiet", str(origin2), str(new_clone)], check=True)
    assert Checked.CATALOG in Replay(tag="2.0.0").active_checks()


@mark.parametrize(
    ("held", "printed"),
    [
        param(
            {4173: "node (PID 4821)"},
            ["4173 is taken by node (PID 4821)"],
            id = "one"
        ),
        param(
            {4173: "node (PID 4821)", 4174: "python3 (PID 4822)"},
            [
                "4173 is taken by node (PID 4821)",
                "4174 is taken by python3 (PID 4822)"
            ],
            id = "both"
        )
    ]
)
@mark.usefixtures("data")
def test_a_replay_serves_neither_site_where_a_port_is_taken(
    capsys      : CaptureFixture[str],
    held        : dict[int, str],
    monkeypatch : MonkeyPatch,
    printed     : list[str]
):
    """
    Asserts that a replay starts no server where another process holds
    either port it serves on, printing a line naming each such port and the
    process holding it, rather than an address another server answers.
    """
    started = []
    replay  = Replay(tag="1.1.0")
    replay.released.mkdir(parents=True)
    replay.rebuilt.mkdir(parents=True)
    monkeypatch.setattr(
        replays,
        "Popen",
        lambda argv, **kwargs: started.append(argv)
    )
    monkeypatch.setattr(Replay, "holding", staticmethod(held.get))

    assert (replay.serve(), started, capsys.readouterr().out) == (
        [],
        [],
        "".join(
            f"Port {line}, so stop it and run the replay again\n" for line in printed
        )
    )


@mark.usefixtures("data")
@mark.parametrize(
    "compared, unfed",
    [
        param(None, 0, id="no release"),
        param(
            {
                "same"   : 9,
                "differ" : [
                    {"file": "a.js", "held": "both", "visuals": []},
                    {"file": "b.js", "held": "rebuilt", "visuals": ["heights"]},
                    {"file": "c.json", "held": "released", "visuals": []}
                ]
            },
            2,
            id = "two feeding none"
        )
    ]
)
def test_a_replay_counts_the_differing_files_that_feed_no_visual(
    compared : dict[str, object] | None,
    unfed    : int
):
    """
    Asserts that a replay counts each file `replay.json` records as
    differing while feeding no visual, and none where it compared with no
    release.
    """
    replay = Replay(tag="1.1.0")
    replay.found.parent.mkdir(parents=True)
    replay.found.write_text(dumps({"compared": compared}), encoding="utf-8")

    assert replay.unfed == unfed


def test_replay_capability_gates_snapshot_tests_present_in_clone(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Replay.active_checks` filters `Checked.SNAPSHOTS` to only
    the snapshot test files present under `tests/site/` in the clone, and
    omits `Checked.SNAPSHOTS` when none exist.
    """
    origin    = tmp_path / "origin"
    partial   = tmp_path / "partial"
    empty_org = tmp_path / "empty_origin"
    empty     = tmp_path / "empty"

    tagging(
        origin,
        {
            ".mise/tasks/site/test"             : b"#!/bin/sh\n",
            "tests/site/config/figures.test.ts" : b"test\n"
        },
        "1.2.0"
    )
    run(["git", "clone", "--quiet", str(origin), str(partial)], check=True)
    monkeypatch.setattr(
        Replay,
        "clone",
        property(lambda self: Clone(path=partial if self.tag == "1.2.0" else empty))
    )

    checks = Replay(tag="1.2.0").active_checks()
    assert Checked.SNAPSHOTS in checks
    assert checks[Checked.SNAPSHOTS][-1] == "config/figures.test.ts"
    assert "reel/terrain.test.ts" not in checks[Checked.SNAPSHOTS]

    tagging(empty_org, {".mise/tasks/site/test": b"#!/bin/sh\n"}, "1.0.0")
    run(["git", "clone", "--quiet", str(empty_org), str(empty)], check=True)
    assert Checked.SNAPSHOTS not in Replay(tag="1.0.0").active_checks()


@mark.parametrize(
    "pack, filename, modern, original, alias",
    [
        (
            Pack.SWOT_EXPERT, EXPERT, "swot/l2/expert",
            "swot/SWOT_L2_LR_SSH_D/Expert", "swot/lr-expert"
        ),
        (
            Pack.SWOT_UNSMOOTHED,
            EXPERT.replace("Expert", "Unsmoothed"),
            "swot/l2/unsmoothed", "swot/SWOT_L2_LR_SSH_D/Unsmoothed",
            "swot/lr-unsmoothed"
        ),
        (
            Pack.SWOT_L3_UNSMOOTHED, LEVEL3, "swot/l3/unsmoothed",
            "swot/SWOT_L3_LR_SSH/Unsmoothed", "swot/hr-pixc"
        )
    ]
)
@mark.parametrize("collection", [True, False])
@mark.usefixtures("data", "unshared")
def test_swot_snapshot_and_receipt_must_match_the_replayed_layout(
    pack        : Pack,
    filename    : str,
    modern      : str,
    original    : str,
    alias       : str,
    collection  : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A manifest and pass together in the wrong directory cannot seed a
    current replay, even with an intact receipt for the same snapshot.
    """
    from tidemark.sources.storage.oci import (
        LayerDescriptor, OciLayout, PACK_LAYER_MEDIA_TYPE, SnapshotManifest
    )
    from tidemark.tooling.repo.replays import SeededRecord

    source = tmp_path / "source"
    stored = source / (original if collection else alias)
    stored.mkdir(parents=True)
    Store.manifest(stored).write_text("{}")
    (stored / filename).write_bytes(b"part")
    tar = pack.tar.write_measured(
        sorted(stored.iterdir()),
        directory = tmp_path / "built",
        root      = source
    )
    layout = OciLayout(root=tmp_path / "staging")
    layout.put_file(tar.path)
    layer = LayerDescriptor(
        digest            = tar.digest,
        files             = tar.files,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(pack),
        size              = tar.size,
        title             = pack.asset,
        uncompressed_size = tar.uncompressed_size
    )
    notice = tmp_path / "NOTICE.md"
    parts  = tmp_path / "parts.json"
    notice.write_text("notice")
    parts.write_text("{}")
    snapshot = SnapshotManifest.assembled(
        [layer],
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
    monkeypatch.setattr(Replay, "lay", lambda self: None)
    monkeypatch.setattr(Replay, "trim", lambda self: None)
    if collection:
        historical = Replay(source=layout.root, tag="1.0.0")
        assert historical._seed_snapshot([pack], snapshot) == 0
        assert (historical.store / original / filename).read_bytes() == b"part"

    failure = "Missing data" if collection else "Incorrect extracted inventory"
    for tag in (None, "1.1.0"):
        replay = Replay(source=layout.root, tag=tag)
        with raises(replays.Unseeded, match=failure):
            replay._seed_snapshot([pack], snapshot)
        assert not replay.seeded_path.exists()

        copytree(source, replay.store)
        receipt = SeededRecord(
            digest    = snapshot.digest,
            inventory = SeededRecord.inspect(replay.store),
            packs     = (str(pack),)
        )
        receipt.write(replay.seeded_path)
        assert receipt.intact(replay.store)
        assert not list((replay.store / modern).glob("*.nc"))
        with raises(replays.Unseeded, match=failure):
            replay._seed_snapshot([pack], snapshot)


@mark.parametrize("mixed", [False, True])
@mark.usefixtures("data", "unshared")
def test_replay_seed_from_oci_staging_and_incremental_only_then_full(
    mixed       : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Replay.seed()` replays offline from `--from <oci-layout>`,
    records `seeded.json`, and when followed by a full replay unpacks only
    the packs not yet recorded in `seeded.json`.
    """
    from tidemark.sources.storage.oci import (
        LayerDescriptor, OciLayout, PACK_LAYER_MEDIA_TYPE, SnapshotManifest
    )
    from tidemark.tooling.repo.replays import ReplayScope, SeededRecord

    staging = tmp_path / "staging"
    layout  = OciLayout(root=staging)
    src     = tmp_path / "src_data"
    (src / "gauges" / "catalog").mkdir(parents=True)
    catalog = src / "gauges" / "catalog"
    taped(catalog, ("https://example.test/", b"station"))
    (src / "swot" / "l2" / "expert").mkdir(parents=True)
    (src / "swot" / "l2" / "expert" / "manifest.json").write_text(
        "{}",
        encoding = "utf-8"
    )

    built = tmp_path / "built"
    cat_w = Pack.CATALOG.tar.write_measured(
        sorted(catalog.iterdir()),
        directory = built,
        root      = src
    )
    swot_w = Pack.SWOT_EXPERT.tar.write_measured(
        [src / "swot" / "l2" / "expert" / "manifest.json"],
        directory = built,
        root      = src
    )
    folder = "swot/SWOT_L2_LR_SSH_D/Expert" if mixed else "swot/l2/expert"
    part   = src / folder / EXPERT
    part.parent.mkdir(exist_ok=True, parents=True)
    part.write_bytes(b"part")
    segment = replays.Pack.SWOT_EXPERT.tar.model_copy(
        update = {"cycle": "001"}
    ).write_measured(
        [part], directory=built, root=src
    )
    layout.put_file(segment.path)
    layout.put_file(cat_w.path)
    layout.put_file(swot_w.path)
    notice = built / "NOTICE.md"
    notice.write_text("notice\n", encoding="utf-8")
    parts = built / "parts.json"
    parts.write_text("{}\n", encoding="utf-8")

    layers = [
        LayerDescriptor(
            digest            = cat_w.digest,
            files             = cat_w.files,
            media_type        = PACK_LAYER_MEDIA_TYPE,
            pack              = str(Pack.CATALOG),
            size              = cat_w.size,
            title             = Pack.CATALOG.asset,
            uncompressed_size = cat_w.uncompressed_size
        ),
        LayerDescriptor(
            digest            = swot_w.digest,
            files             = swot_w.files,
            media_type        = PACK_LAYER_MEDIA_TYPE,
            pack              = str(Pack.SWOT_EXPERT),
            size              = swot_w.size,
            title             = Pack.SWOT_EXPERT.asset,
            uncompressed_size = swot_w.uncompressed_size
        ),
        LayerDescriptor(
            digest            = segment.digest,
            files             = segment.files,
            media_type        = PACK_LAYER_MEDIA_TYPE,
            pack              = str(Pack.SWOT_EXPERT),
            segment           = "001",
            size              = segment.size,
            title             = segment.path.name,
            uncompressed_size = segment.uncompressed_size
        )
    ]
    snap = SnapshotManifest.assembled(
        layers,
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
    snap.write(staging / "data.toml")
    monkeypatch.setattr(
        replays.DataPins,
        "at",
        classmethod(
            lambda cls, tag: cls.parse((staging / "data.toml").read_bytes())
        )
    )

    # Keep the store even on filesystems where cp cannot clone a file.
    monkeypatch.setattr(
        Replay,
        "lay",
        lambda self: copytree(self.store, self.clone.path / "data", dirs_exist_ok=True)
    )
    partial = Replay(only=ReplayScope.CATALOG, source=staging, tag="2.0.0")
    partial.clone.path.mkdir(parents=True)
    assert partial.seed() == 0
    assert (
        partial.clone.path / "data" / "gauges" / "catalog" / "answers.json"
    ).is_file()
    assert not (
        partial.clone.path / "data" / "swot" / "l2" / "expert" / "manifest.json"
    ).exists()
    assert SeededRecord.read(partial.seeded_path).packs == ("catalog",)

    full = Replay(only=None, source=staging, tag="2.0.0")
    if mixed:
        with raises(replays.Unseeded, match="Incorrect extracted inventory"):
            full._seed_snapshot([Pack.SWOT_EXPERT], snap)
        assert SeededRecord.read(full.seeded_path).packs == ("catalog",)
        assert not (full.store / "swot").exists()
        return

    with raises(ValueError, match="Duplicate layer title"):
        SnapshotManifest.model_validate(
            snap.model_dump() | {"layers": [*snap.layers, layers[0]]}
        )
    meta   = (snap.notice, snap.by_title["parts.json"])
    broken = snap.model_copy(
        update = {
            "layers": (layers[1].model_copy(update={"files": 2}), layers[0], *meta)
        }
    )
    with raises(replays.Unseeded, match="inventory"):
        full._seed_snapshot([Pack.SWOT_EXPERT], broken)
    metadata = snap.model_copy(update={"layers": (layers[1], layers[0], *meta)})
    with raises(replays.Unseeded, match="Missing data"):
        full._seed_snapshot([Pack.SWOT_EXPERT], metadata)
    layout.blob(swot_w.digest).unlink()
    with raises(replays.Unseeded, match="lacks verified blob"):
        full._seed_snapshot([Pack.SWOT_EXPERT], snap)
    assert full.seed() == 1
    assert SeededRecord.read(full.seeded_path).packs == ("catalog",)

    # A full replay needs only the missing pack, even if the first blob is gone.
    layout.put_file(swot_w.path)
    layout.blob(cat_w.digest).unlink()
    assert full.seed() == 1
    assert full._seed_snapshot([Pack.CATALOG, Pack.SWOT_EXPERT], snap) == 0
    assert (full.store / "gauges" / "catalog" / "answers.json").is_file()
    assert (
        full.clone.path / "data" / "swot" / "l2" / "expert" / "manifest.json"
    ).is_file()
    assert set(SeededRecord.read(full.seeded_path).packs) == {"catalog", "swot-expert"}
    held = full.store / "gauges" / "catalog" / "answers.json"
    held.unlink()
    assert partial.seed() == 1
    layout.put_file(cat_w.path)
    assert partial.seed() == 0
    assert held.read_bytes() == (catalog / "answers.json").read_bytes()


def test_replay_check_disk_space_fails_when_insufficient(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Replay.check_disk_space` raises `Unseeded` before
    unpacking when free volume space falls short of uncompressed bytes.
    """
    from collections import namedtuple
    from tidemark.sources.storage.exceptions import Unseeded

    Usage = namedtuple("Usage", ["total", "used", "free"])
    monkeypatch.setattr(replays, "disk_usage", lambda path: Usage(100, 90, 10))

    with raises(Unseeded, match="insufficient disk space"):
        Replay.check_disk_space(1024, tmp_path)


def test_site_index_and_compare_index_match_byte_parity_and_visuals(tmp_path: Path):
    """
    Asserts that `SiteIndex.build` and `Compared.compare_index` verify exact
    SHA-256 byte parity and map differing files to visuals from both sites
    without unpacking `site.tar`.
    """
    from tidemark.tooling.repo.replays import SiteIndex

    released = tmp_path / "released"
    rebuilt  = tmp_path / "rebuilt"
    released.mkdir()
    rebuilt.mkdir()

    (released / "index.html").write_bytes(b"same")
    (released / "changed.js").write_bytes(b"v1")
    (released / "old.js").write_bytes(b"only-released")
    (released / ".hidden").write_bytes(b"ignored")
    (released / "visuals.json").write_text(
        dumps({"old_vis": {"files": ["old.js", "changed.js", "new.js"]}}),
        encoding = "utf-8"
    )

    (rebuilt / "index.html").write_bytes(b"same")
    (rebuilt / "changed.js").write_bytes(b"v2")
    (rebuilt / "new.js").write_bytes(b"only-rebuilt")
    (rebuilt / "visuals.json").write_text(
        dumps({"new_vis": {"files": ["new.js", "changed.js"]}}),
        encoding = "utf-8"
    )

    idx_path = tmp_path / SiteIndex.filename
    SiteIndex.build(released).write(idx_path)

    compared = Compared.compare_index(index=SiteIndex.read(idx_path), rebuilt=rebuilt)
    assert compared.same == 1
    assert [(d.file, d.held, d.visuals) for d in compared.differ] == [
        ("changed.js", "both", ["new_vis", "old_vis"]),
        ("new.js", "rebuilt", ["new_vis"]),
        ("old.js", "released", ["old_vis"]),
        ("visuals.json", "both", [])
    ]


@mark.parametrize(
    "scope, checks",
    [
        ("catalog", {Checked.CATALOG}),
        ("schedule", {Checked.SCHEDULE}),
        ("site", {Checked.RENDER, Checked.SNAPSHOTS}),
        ("data", {Checked.CATALOG, Checked.COMPARE, Checked.MEASURE, Checked.SCHEDULE})
    ]
)
@mark.usefixtures("data")
def test_a_scoped_replay_runs_only_its_own_checks(scope: str, checks: set[Checked]):
    """
    Asserts that each choice of `--only` selects just its own checks.
    """
    replay = Replay(only=replays.ReplayScope(scope), tag=None)

    assert set(replay.active_checks()) == checks


@mark.usefixtures("data")
def test_replay_only_data_skips_site_install(fp: FakeProcess):
    """
    Asserts that `Replay.install` skips `mise run site:install` for
    data-only `--only` subsets (`schedule`, `catalog`, `data`).
    """
    from tidemark.tooling.repo.replays import ReplayScope

    replay = Replay(only=ReplayScope.SCHEDULE, tag="2.0.0")
    replay.clone.path.mkdir(parents=True)
    fp.register(["mise", fp.any()], occurrences=2)

    replay.install()

    assert [call[:3] for call in fp.calls] == [
        ["mise", "install", "--quiet"],
        ["mise", "x", "--"]
    ]


def test_the_snapshot_check_names_every_test_the_draw_task_writes_a_file_from():
    """
    Asserts that the snapshot check a replay runs names each test file
    `site:draw` writes a committed file from, the Reproduce walkthrough's
    stills aside, and names no file that task leaves out.
    """
    drawn = [
        word.removeprefix("tests/site/")
        for word in (ROOT / ".mise" / "tasks" / "site" / "draw").read_text(
            encoding = "utf-8"
        ).split()
        if word.endswith(".test.ts")
    ]
    snapshots = Replay.checks["snapshots"]
    named     = snapshots[snapshots.index("--update=none") + 1 :]
    checked   = [
        path
        for path in drawn
        if path != "theme/components/reproduce/stills.test.ts"
    ]

    assert [
        *(path for path in checked if not path.endswith(named)),
        *(name for name in named if not any(path.endswith(name) for path in checked))
    ] == []


def test_the_two_table_computations_never_run_at_once(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Pins that compare and measure wait for one another, since both write the
    samples folder, while another check runs beside them.
    """
    rendering = Event()
    running   = set()
    together  = []

    async def ran(cache: Path, *given: object) -> str:
        running.add(cache.name)
        together.append(frozenset(running))
        if cache.name == Checked.RENDER:
            rendering.set()
        await rendering.wait()
        running.remove(cache.name)
        return cache.name

    monkeypatch.setattr(Check, "ran", ran)
    named = (Checked.COMPARE, Checked.MEASURE, Checked.RENDER)
    found = Check.every(
        Mock(),
        dict.fromkeys(named, ()),
        caches      = tmp_path,
        environment = {}
    )

    assert list(found) == list(named)
    assert frozenset({Checked.COMPARE, Checked.RENDER}) in together
    assert not any({Checked.COMPARE, Checked.MEASURE} <= seen for seen in together)


@mark.parametrize(
    "tag, published, expected",
    [
        param("1.2.0", False, None, id="archived unpublished"),
        param("1.4.0", True, "1.4.0", id="archived published"),
        param("2.0.0", None, None, id="not archived"),
        param(None, None, "inherited", id="working tree")
    ]
)
@mark.usefixtures("data")
def test_a_build_sets_published_as_the_release_s_archived_site_was_built(
    archiving   : Callable[[str], None],
    cataloged   : dict[str, ArchivedSnapshot],
    expected    : str | None,
    monkeypatch : MonkeyPatch,
    published   : bool | None,
    tag         : str | None
):
    """
    Asserts that a tagged replay's build sets `PUBLISHED` to its tag only
    where the catalog of archived snapshots records its site as built
    published, dropping any it inherits otherwise, while the working tree's
    build keeps the one it inherits.
    """
    monkeypatch.setenv("PUBLISHED", "inherited")
    if published is not None:
        assert tag is not None
        archiving(tag)
        cataloged[tag] = cataloged[tag].model_copy(update={"published": published})

    assert Replay(tag=tag).build_environment().get("PUBLISHED") == expected


@mark.parametrize(
    "tag, expected",
    [
        param(
            "0.1.0",
            {"HAMILTON_AUTOLOAD_EXTENSIONS": "1", "NO_COLOR": "1", "TERM": "dumb"},
            id = "0.1.0"
        ),
        param(
            "0.2.0",
            {"HAMILTON_AUTOLOAD_EXTENSIONS": "0", "NO_COLOR": "1", "TERM": "dumb"},
            id = "0.2.0"
        ),
        param(
            "1.0.0",
            {
                "HAMILTON_AUTOLOAD_EXTENSIONS": "0",
                "NO_COLOR" : None,
                "TERM"     : "xterm-256color"
            },
            id = "1.0.0"
        ),
        param(
            "1.2.0",
            {
                "HAMILTON_AUTOLOAD_EXTENSIONS": "0",
                "NO_COLOR" : None,
                "TERM"     : "xterm-256color"
            },
            id = "1.2.0"
        ),
        param(
            "1.3.0",
            {"HAMILTON_AUTOLOAD_EXTENSIONS": "0", "NO_COLOR": "1", "TERM": "dumb"},
            id = "1.3.0"
        ),
        param(
            None,
            {"HAMILTON_AUTOLOAD_EXTENSIONS": "0", "NO_COLOR": "1", "TERM": "dumb"},
            id = "working tree"
        )
    ]
)
@mark.usefixtures("data")
def test_each_historical_release_runs_under_the_environment_its_checks_ran_under(
    expected    : dict[str, str | None],
    monkeypatch : MonkeyPatch,
    tag         : str | None
):
    """
    Asserts that a replay turns Hamilton's autoload back on before `0.2.0`
    and colors the terminal from `1.0.0` through `1.2.0`, and that its
    checks and its build read that one environment.
    """
    for name, value in {
        "HAMILTON_AUTOLOAD_EXTENSIONS": "0",
        "NO_COLOR" : "1",
        "TERM"     : "dumb"
    }.items():
        monkeypatch.setenv(name, value)
    replay = Replay(tag=tag)

    assert [
        {name: environment.get(name) for name in expected}
        for environment in (replay.environment, replay.build_environment())
    ] == [expected, expected]


@mark.usefixtures("data")
def test_a_check_runs_under_the_replay_s_environment(checking: Callable[[str], Replay]):
    """
    Asserts that each check of a replay of `1.1.0` runs under the colored
    terminal `Replay.environment` sets for it, without `NO_COLOR`.
    """
    replay = checking(
        "from os import environ\n"
        "print(environ.get('TERM'), environ.get('NO_COLOR'))\n"
    )

    checked = replay.check()

    assert {each.lines[0] for each in checked.values()} == {"xterm-256color None"}


@mark.usefixtures("data")
def test_replay_build_environment_injects_a_hermetic_gh_shim(tmp_path: Path):
    """
    Asserts that `Replay.build_environment` injects an executable
    hermetic `gh` shim backed by `releases.json` that answers `gh api
    repos/<slug>/releases` in the NDJSON shape `visuals.ts:replayable()`
    expects.
    """
    staging = tmp_path / "staging"
    staging.mkdir()
    (staging / "releases.json").write_text(
        dumps(
            [
                {
                    "bytes"     : 12345,
                    "has_site"  : True,
                    "published" : "2026-10-10T00:00:00Z",
                    "tag"       : "1.4.0"
                },
                {
                    "bytes"     : 0,
                    "has_site"  : False,
                    "published" : "2026-09-01T00:00:00Z",
                    "tag"       : "0.1.0"
                }
            ]
        ),
        encoding = "utf-8"
    )

    replay_15 = Replay(source=staging, tag="1.5.0")
    shim      = replay_15.directory / ".shim-bin" / "gh"
    assert replay_15.build_environment()["PATH"].startswith(str(shim.parent))
    assert shim.is_file()

    ran = run(
        [
            str(shim),
            "api", "repos/nucapstone/tidemark/releases", "--paginate", "--jq", ".[]"
        ],
        capture_output = True,
        check          = True,
        encoding       = "utf-8"
    )
    assert [loads(line) for line in ran.stdout.splitlines() if line.strip()] == [
        {
            "draft"      : False,
            "prerelease" : False,
            "published"  : "2026-10-10T00:00:00Z",
            "tag"        : "1.4.0",
            "assets"     : [{"name": "site.tar", "size": 12345}]
        },
        {
            "draft"      : False,
            "prerelease" : False,
            "published"  : "2026-09-01T00:00:00Z",
            "tag"        : "0.1.0",
            "assets"     : []
        }
    ]


def test_the_update_computes_a_step_the_analysis_graph_declares():
    """
    Asserts that the update of the samples table runs `tidemark run` through
    `mise x` on a step the analysis graph declares.
    """
    *launched, step = Replay.updates[Checked.SAMPLES]

    assert launched == ["mise", "x", "--", "tidemark", "run"]
    assert step in Graph.over().declared


@mark.usefixtures("data", "pinned_head")
def test_replay_from_without_tag_isolates_host_data_and_clears_symlinks(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that an untagged `--from <staging>` replay uses its own staging
    directory, never symlinks host `data/`, clears any pre-existing symlinks
    in the clone's `data/`, leaves host `data/` untouched, and does not
    expose unshipped host files inside the clone.
    """
    store      = Store()
    host_extra = store.root / "gnss" / "unshipped.txt"
    host_extra.parent.mkdir(exist_ok=True, parents=True)
    host_extra.write_bytes(b"host-secret")

    staging = tmp_path / "staging"
    (staging / "data" / "gnss").mkdir(parents=True)
    (staging / "data" / "gnss" / "shipped.txt").write_bytes(b"staged-data")

    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(
            lambda cls, path: (
                path.mkdir(exist_ok=True, parents=True),
                Clone(path=path)
            )[1]
        )
    )
    monkeypatch.setattr(Clone, "shared", lambda self, caches: None)

    replayed = Replay(source=staging, tag=None)
    assert replayed.directory.name == "staging"

    # Plant pre-existing symlinks in clone/data before prepare().
    stale_data = replayed.clone.path / "data"
    (stale_data / "swot").mkdir(parents=True)
    (stale_data / "swot" / "local.txt").write_bytes(b"local")
    (stale_data / "gnss").symlink_to(store.root / "gnss", target_is_directory=True)
    (stale_data / "swot" / "l2").symlink_to(store.root, target_is_directory=True)

    replayed.prepare()

    assert not (stale_data / "gnss").is_symlink()
    assert not (stale_data / "swot" / "l2").is_symlink()
    assert (stale_data / "swot" / "local.txt").read_bytes() == b"local"
    replayed.store.mkdir(parents=True)
    (replayed.store / "obsolete.txt").touch()
    assert replayed.seed() == 1
    assert not replayed.seeded_path.exists()
    expert = staging / "data" / "swot" / "l2" / "expert"
    expert.mkdir(parents=True)
    (expert / "manifest.json").write_bytes(b"{}")
    replayed = replayed.model_copy(update={"only": replays.ReplayScope.SCHEDULE})
    assert replayed.seed() == 1
    (expert / EXPERT).touch()
    assert replayed.seed() == 1
    (expert / EXPERT).write_bytes(b"part")
    assert replayed.seed() == 0
    assert not (stale_data / "swot" / "local.txt").exists()
    assert not (stale_data / "obsolete.txt").exists()
    (expert / EXPERT).rename(expert / EXPERT.replace("_01.nc", "_02.nc"))
    assert replayed.seed() == 0
    assert not (stale_data / "swot" / "l2" / "expert" / EXPERT).exists()
    assert (stale_data / "gnss" / "shipped.txt").read_bytes() == b"staged-data"
    assert not (stale_data / "gnss" / "unshipped.txt").exists()
    assert host_extra.read_bytes() == b"host-secret"


@mark.usefixtures("data", "pinned_head")
def test_replay_prepare_writes_deterministic_options_stamp_listed_by_tasks(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Replay.prepare` writes `options.json` recording `only`,
    `source`, `oci`, and `check`, updates it whenever any flag changes
    (without rewriting unchanged content), and that `seed.py`, `check.py`,
    and `compare.py` all list `options.json` in `# MISE sources`.
    """
    from tidemark.tooling.repo.replays import ReplayScope

    monkeypatch.setattr(
        Clone,
        "tagged",
        classmethod(
            lambda cls, path, tag: (
                path.mkdir(exist_ok=True, parents=True),
                Clone(path=path)
            )[1]
        )
    )
    monkeypatch.setattr(Clone, "shared", lambda self, caches: None)

    first = Replay(
        checking = True,
        only     = ReplayScope.CATALOG,
        source   = tmp_path,
        tag      = "2.0.0"
    )
    first.prepare()
    stamp = first.options_path
    assert loads(stamp.read_text(encoding="utf-8")) == {
        "check"  : True,
        "oci"    : False,
        "only"   : "catalog",
        "source" : str(tmp_path.resolve())
    }
    before_mtime = stamp.stat().st_mtime_ns
    assert before_mtime > 0

    # Identical flags do not rewrite options.json.
    first.prepare()
    assert stamp.stat().st_mtime_ns == before_mtime

    manifest = tmp_path / "data.toml"
    manifest.write_bytes(b"{}")
    first.prepare()
    assert loads(stamp.read_bytes())["snapshot"] == Fingerprint.digest(manifest)
    manifest.write_bytes(b'{"layers":[]}')
    first.prepare()
    assert loads(stamp.read_bytes())["snapshot"] == Fingerprint.digest(manifest)

    Replay(
        checking = False,
        oci      = True,
        only     = ReplayScope.SITE,
        source   = None,
        tag      = "2.0.0"
    ).prepare()
    assert loads(stamp.read_text(encoding="utf-8")) == {
        "check"  : False,
        "oci"    : True,
        "only"   : "site",
        "source" : None
    }

    for task in ("seed.py", "check.py", "build.py", "compare.py"):
        text = (ROOT / ".mise" / "tasks" / "site" / "replay" / task).read_text(
            encoding = "utf-8"
        )
        assert '"options.json"' in text


@mark.usefixtures("data")
def test_unpack_site_tar_removes_stale_sibling_released_directories(tmp_path: Path):
    """
    Asserts that `_unpack_site_tar` removes stale sibling `released-*`
    directories after unpacking a new digest so `Replay.released` never
    returns a lexicographically greater stale site.
    """
    replay = Replay(tag="2.0.0")
    stale  = replay.released_for(digest="f" * 64, tag="2.0.0")
    site(stale, files={"index.html": b"stale"})

    built = site(tmp_path / "built", files={"index.html": b"fresh"})
    tar   = tmp_path / Release.site
    with opened(tar, "w") as packed:
        packed.add(built / "index.html", arcname="index.html")

    dest = replay._unpack_site_tar(tar, digest="0" * 64, tag="2.0.0")
    assert not stale.exists()
    assert replay.released == dest
    assert (dest / "index.html").read_bytes() == b"fresh"
    tar.unlink()
    assert replay._unpack_site_tar(tar, digest="0" * 64, tag="2.0.0") == dest


@mark.usefixtures("data")
def test_replay_compare_works_anonymously_without_gh(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Compare a released site through the public REST API when gh fails.
    """
    from hashlib import sha256
    from tidemark.sources.services.schemas import Fetched
    from tidemark.tooling.repo.replays     import SiteIndex

    replay = Replay(checking=True, tag="2.0.0")
    site(replay.rebuilt, files={"index.html": b"front", "visuals.json": b"{}"})
    replay.results.write_text("{}", encoding="utf-8")

    idx_bytes = (
        SiteIndex.build(replay.rebuilt)
                 .model_dump_json()
                 .encode("utf-8")
    )

    class _FakeResp:

        def __enter__(self) -> _FakeResp:
            return self

        def __exit__(self, *args: object) -> bool:
            return False

        def __init__(self, body: bytes | object):
            self._body = body

        def iter_content(self, chunk_size: int = 1024):
            yield self._body

        def json(self) -> object:
            return self._body

    rest_release = {
        "assets"       : [
            {
                "digest"         : f"sha256:{sha256(idx_bytes).hexdigest()}",
                "download_count" : 1,
                "name"           : SiteIndex.filename,
                "state"          : "uploaded"
            }
        ],
        "draft"        : False,
        "prerelease"   : False,
        "published_at" : "2026-11-01T00:00:00Z",
        "tag_name"     : "2.0.0"
    }

    def fake_answered(
        url  : str,
        *,
        read : Callable[[_FakeResp], object] | None = None,
        **kw : object
    ) -> object:

        if url.endswith("/releases"):
            return read(_FakeResp([rest_release]))
        if url.endswith("/releases/tags/2.0.0"):
            return read(_FakeResp(rest_release))
        if "/releases/download/2.0.0/site-index.json" in url:
            return read(_FakeResp(idx_bytes))
        raise RuntimeError(f"unexpected {url}")

    monkeypatch.setattr(Fetched, "answered", staticmethod(fake_answered))
    fp.register(["gh", fp.any()], occurrences=4, returncode=1, stderr="not logged in\n")
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    compared = replay.compare()
    assert compared is not None
    assert (compared.same, compared.differ) == (2, [])
    assert Replay(tag=None).compared_with.tag == "2.0.0"


@mark.usefixtures("data")
def test_replay_covers_staging_compare_puller_seed_install_abort_and_scopes(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Covers `ReplayScope` properties, `SeededRecord` edge cases,
    `Replay.failed_checks`, `Replay.unfed` without `replay.json`,
    `_resolve_staging_blob` flat-dir & traversal checks, `_seed_snapshot`
    cache hit / `OciPuller` / store replacement / `ReplayScope.SITE`,
    `Replay.compare` `--from` modes (`site-index.json`, `site/`,
    `site.tar`), `Replay.install(abort=...)`, `Replay.build`, and
    `Replay.from_environment`.
    """
    from subprocess import CalledProcessError
    from threading  import Event
    from tidemark.sources.storage.oci   import (
        LayerDescriptor, NOTICE_LAYER_MEDIA_TYPE, OciLayout, OciPuller,
        PACK_LAYER_MEDIA_TYPE, PARTS_LAYER_MEDIA_TYPE, SnapshotManifest
    )
    from tidemark.tooling.repo.replays  import ReplayScope, SeededRecord, SiteIndex

    # ReplayScope properties for all four scopes.
    assert ReplayScope.SITE.needs_site is True
    assert ReplayScope.SITE.needs_samples is False
    assert ReplayScope.SITE.packs == ()
    assert ReplayScope.SITE.checks == frozenset({Checked.RENDER, Checked.SNAPSHOTS})
    assert ReplayScope.CATALOG.packs == (Pack.CATALOG,)
    assert ReplayScope.SCHEDULE.packs == (Pack.SWOT_EXPERT,)
    assert ReplayScope.DATA.needs_site is False
    assert ReplayScope.DATA.needs_samples is True
    assert ReplayScope.DATA.packs == tuple(Pack)

    # SeededRecord read edge cases.
    bad_seeded = tmp_path / "seeded.json"
    assert SeededRecord.read(bad_seeded) is None
    bad_seeded.write_text("{broken", encoding="utf-8")
    assert SeededRecord.read(bad_seeded) is None

    # Replay.from_environment, failed_checks, and unfed without found.
    monkeypatch.setenv("REPLAYED_CHECK", "1")
    monkeypatch.setenv("REPLAYED_ONLY", "site")
    monkeypatch.setenv("REPLAYED_FROM", str(tmp_path))
    monkeypatch.setenv("REPLAYED_TAG", "2.0.0")
    from_env = Replay.from_environment()
    assert (from_env.checking, from_env.only, from_env.source, from_env.tag) == (
        True, ReplayScope.SITE, tmp_path, "2.0.0"
    )
    assert from_env.unfed == 0
    assert from_env.seed() == 0

    from_env.results.write_text(
        dumps(
            {
                "render": {
                    "command" : "mise run docs:render -- --check",
                    "passed"  : False,
                    "lines"   : ["stale"]
                },

                "snapshots": {
                    "command" : "mise run site:test",
                    "passed"  : True,
                    "lines"   : []
                }
            }
        ),
        encoding = "utf-8"
    )
    assert list(from_env.failed_checks) == [Checked.RENDER]

    # Flat staging directory resolution (ok, missing, mismatch, traversal).
    flat = tmp_path / "flat"
    flat.mkdir()
    src_data = tmp_path / "src_data"
    (src_data / "gnss").mkdir(parents=True)
    (src_data / "gnss" / "midas.IGS.txt").write_bytes(b"midas")
    (tar_path,) = tarred(
        Pack.GNSS,
        src_data / "gnss",
        directory = flat,
        root      = src_data
    )
    gnss_digest = f"sha256:{Fingerprint.digest(tar_path)}"
    gnss_layer  = LayerDescriptor(
        digest            = gnss_digest,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.GNSS),
        size              = tar_path.stat().st_size,
        title             = Pack.GNSS.asset,
        uncompressed_size = 5
    )
    flat_replay = Replay(source=flat, tag="2.0.0")
    assert flat_replay._resolve_staging_blob(gnss_layer) == tar_path.resolve()

    missing_layer = gnss_layer.model_copy(update={"title": "missing.tar.zst"})
    with raises(replays.Unseeded, match="lacks missing.tar.zst"):
        flat_replay._resolve_staging_blob(missing_layer)

    bad_hash_layer = gnss_layer.model_copy(update={"digest": "sha256:" + "0" * 64})
    with raises(replays.Unseeded, match="where snapshot pins"):
        flat_replay._resolve_staging_blob(bad_hash_layer)

    escaped = LayerDescriptor.model_construct(
        digest            = gnss_digest,
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "gnss",
        segment           = None,
        size              = 1,
        title             = "../escape.tar.zst",
        uncompressed_size = 1
    )
    with raises(replays.Unseeded, match="escapes staging directory"):
        flat_replay._resolve_staging_blob(escaped)

    # _seed_snapshot via OciPuller, cache hit, and digest replacement.
    notice = LayerDescriptor(
        digest            = "sha256:" + "1" * 64,
        media_type        = NOTICE_LAYER_MEDIA_TYPE,
        size              = 1,
        title             = Release.notice,
        uncompressed_size = 1
    )
    snap = SnapshotManifest(
        digest = "sha256:" + "a" * 64,
        layers = (
            gnss_layer, notice,
            notice.model_copy(
                update = {"media_type": PARTS_LAYER_MEDIA_TYPE,"title": "parts.json"}
            )
        )
    )
    monkeypatch.setattr(
        SnapshotManifest,
        "resolved",
        classmethod(lambda cls, ref, **kw: snap if ref == "2.1.0" else None)
    )
    monkeypatch.setattr(
        OciPuller,
        "pull_layers",
        lambda self, layers, **kw: ({gnss_layer.title: tar_path}, 0)
    )
    monkeypatch.setattr(Replay, "trim", lambda self: None)
    fp.register(["cp", fp.any()], occurrences=3, returncode=1)
    oci_replay = Replay(only=ReplayScope.DATA, tag="2.1.0")
    oci_replay.clone.path.mkdir(parents=True)
    assert oci_replay.seed() == 1
    assert oci_replay._seed_snapshot([Pack.GNSS], snap) == 0
    # Second seed hits SeededRecord cache (rebuild store after move).
    oci_replay.store.mkdir(exist_ok=True, parents=True)
    assert oci_replay.seed() == 1
    assert oci_replay._seed_snapshot([Pack.GNSS], snap) == 0
    # Different snapshot digest replaces existing self.store cleanly.
    oci_replay.store.mkdir(exist_ok=True, parents=True)
    snap2 = snap.model_copy(update={"digest": "sha256:" + "c" * 64})
    assert oci_replay._seed_snapshot([Pack.GNSS], snap2) == 0

    # Empty staging directory with no snapshot/data raises Unseeded -> seed returns 1.
    empty_staging = tmp_path / "empty-staging"
    empty_staging.mkdir()
    assert Replay(source=empty_staging, tag="9.9.9").seed() == 1

    # Replay.compare with --from: site-index.json, site/, and site.tar.
    staging_cmp = tmp_path / "staging-cmp"
    staging_cmp.mkdir()
    cmp_replay = Replay(checking=True, source=staging_cmp, tag=None)
    site(cmp_replay.rebuilt, files={"index.html": b"same", "visuals.json": b"{}"})
    cmp_replay.results.write_text("{}", encoding="utf-8")
    fp.register(
        ["git", "-C", str(cmp_replay.clone.path), "rev-parse", "HEAD"],
        occurrences = 6,
        stdout      = "deadbeef\n"
    )
    assert cmp_replay.compare() is None
    cmp_replay.found.unlink()
    SiteIndex.build(cmp_replay.rebuilt).write(staging_cmp / SiteIndex.filename)
    assert cmp_replay.compare().same == 2

    (staging_cmp / SiteIndex.filename).unlink()
    site(staging_cmp / "site", files={"index.html": b"same", "visuals.json": b"{}"})
    assert cmp_replay.compare().same == 2

    from shutil import rmtree
    rmtree(staging_cmp / "site")
    with opened(staging_cmp / Release.site, "w") as packed:
        packed.add(cmp_replay.rebuilt / "index.html", arcname="index.html")
        packed.add(cmp_replay.rebuilt / "visuals.json", arcname="visuals.json")
    assert cmp_replay.compare().same == 2
    assert cmp_replay.released.parent == cmp_replay.directory
    current = site(
        files = {"index.html": b"same", "visuals.json": b"{}"},
        root  = staging_cmp / "site"
    )
    assert cmp_replay.compare().same == 2
    assert cmp_replay.sites[Replay.ports[0]] == current.resolve()
    SiteIndex.build(current).write(staging_cmp / SiteIndex.filename)
    assert cmp_replay.compare().same == 2
    assert Replay.ports[0] not in cmp_replay.sites

    # Replay.install(abort=...) paths, check_disk_space, build, and non-semver tag.
    inst_replay = Replay(only=ReplayScope.CATALOG, tag="not-a-version")
    inst_replay.clone.path.mkdir(parents=True)
    assert "PUBLISHED" not in inst_replay.build_environment()
    Replay.check_disk_space(0, tmp_path / "missing" / "deep")
    Replay.check_disk_space(1024, tmp_path / "missing" / "deep")

    # Pre-set abort returns immediately.
    preset = Event()
    preset.set()
    inst_replay.install(abort=preset)

    # Normal abort-aware install, mid-process abort, and non-zero exit.
    terminated: list[list[str]] = []
    mode = "ok"

    class _FakeProc:

        def __enter__(self) -> _FakeProc:
            return self

        def __exit__(self, *args: object) -> bool:
            return False

        def __init__(self, argv: list[str], **kw: object):
            self.argv  = argv
            self.polls = 0
            self.returncode: int | None = None

        def poll(self) -> int | None:
            self.polls += 1
            if mode == "abort":
                return None
            self.returncode = 0 if mode == "ok" else 2
            return self.returncode

        def terminate(self):
            terminated.append(self.argv)

        def wait(self) -> int:
            return self.returncode or 0

    monkeypatch.setattr(replays, "Popen", _FakeProc)

    inst_replay.install(abort=Event())

    mode       = "abort"
    live_abort = Event()
    monkeypatch.setattr(
        live_abort,
        "wait",
        lambda timeout=None: (live_abort.set(), True)[1]
    )
    inst_replay.install(abort=live_abort)
    assert terminated == [["mise", "install", "--quiet"]]

    mode = "fail"
    with raises(CalledProcessError):
        inst_replay.install(abort=Event())

    # Replay.build runs mise run --skip-deps site:build.
    fp.register(["mise", "run", "--skip-deps", "site:build"], returncode=0)
    assert inst_replay.build() == 0

    # compared_with returns None when both gh and anonymous REST fail.
    fp.register(["gh", fp.any()], occurrences=2, returncode=1, stderr="offline\n")
    monkeypatch.setattr(
        Release,
        "listed_anonymous",
        classmethod(lambda cls: (_ for _ in ()).throw(replays.Unseeded("offline")))
    )
    monkeypatch.setattr(
        Release,
        "tagged_anonymous",
        classmethod(lambda cls, tag: (_ for _ in ()).throw(replays.Unseeded("offline")))
    )
    assert Replay(tag=None).compared_with is None
    assert Replay(tag="9.9.9").compared_with is None

    # _clear_data_symlinks removes a top-level symlink data directory.
    top_link = tmp_path / "data-link"
    top_link.symlink_to(tmp_path, target_is_directory=True)
    Replay._clear_data_symlinks(top_link)
    assert not top_link.is_symlink()

    # _clone_has_catalog_parts returns False for invalid JSON in parts.json.
    invalid = inst_replay.clone.path / "src/tidemark/sources/swot/manifests/parts.json"
    invalid.parent.mkdir(exist_ok=True, parents=True)
    invalid.write_bytes(b"{not-json")
    assert inst_replay._clone_has_catalog_parts() is False


def test_the_update_waits_on_a_task_the_checkout_holds():
    """
    Asserts that the checkout holds the `data:measure` task file a replay
    looks for in its clone before it runs the update.
    """
    assert (ROOT / ".mise" / "tasks" / "data" / "measure").is_file()


@fixture
def archiving(
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    unshared    : None
) -> Callable[[str], None]:
    """
    Makes the factory entering a snapshot of the NOAA stations' tar, its
    blob held in the shared OCI layout, as the catalog entry of the tag it
    is given, the tag itself pinning no `data.toml`, with each replay laying
    its store into its clone by a plain copy.

    Returns:
        The function taking the tag.
    """
    monkeypatch.setattr(
        replays.SnapshotManifest,
        "at",
        classmethod(lambda cls, ref: None)
    )
    monkeypatch.setattr(
        Replay,
        "lay",
        lambda self: copytree(self.store, self.clone.path / "data", dirs_exist_ok=True)
    )
    monkeypatch.setattr(Replay, "trim", lambda self: None)

    def archive(tag: str):
        """
        Enters the snapshot under `tag`.
        """
        cataloged[tag] = archived_pin(
            provenance = Provenance.PARTS,
            published  = False,
            snapshot   = snapshotted(
                OciLayout(),
                {Pack.COOPS: {COOPS: b"archived", Credit.path: b"credit"}},
                root = tmp_path / "archived"
            )
        )

    return archive


@mark.usefixtures("data")
def test_from_oci_seeds_a_tag_from_its_catalog_snapshot_reaching_no_release(
    archiving : Callable[[str], None],
    fp        : FakeProcess
):
    """
    Asserts that a `--from-oci` replay of a tag predating `data.toml` seeds
    its clone from the snapshot the catalog of archived snapshots pins, read
    from the shared OCI layout, without running `gh` or any other command.
    """
    archiving("1.2.0")
    replay = Replay(oci=True, tag="1.2.0")

    assert replay.seed() == 0
    assert not fp.calls
    assert replays.SeededRecord.read(replay.seeded_path).packs == ("coops",)
    assert (replay.clone.path / "data" / COOPS).read_bytes() == b"archived"


@mark.usefixtures("data")
def test_archive_credits_are_counted_per_layer_and_never_copied(
    archiving   : Callable[[str], None],
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A second seed can reuse the combined ERDDAP pack and the other packs
    once each layer's credits have been removed.
    """
    archiving("1.0.0")
    gauge              = f"gauges/USGS_tide_Saco_ME/{MONTH}"
    cataloged["1.0.0"] = archived_pin(
        provenance = Provenance.ASSETS,
        published  = False,
        snapshot   = snapshotted(
            OciLayout(),
            {
                Pack.COOPS       : {COOPS: b"levels", Credit.path: b"gauge"},
                Pack.ERDDAP      : {Credit.path: b"credit", gauge: b"levels"},
                Pack.SWOT_EXPERT : {
                    Credit.path            : b"pass",
                    f"{ORIGINAL}/{EXPERT}" : b"part"
                }
            },
            root = tmp_path / "assets"
        )
    )
    replay = Replay(oci=True, tag="1.0.0")
    assert replay.seed() == 0
    record = replays.SeededRecord.read(replay.seeded_path)
    assert set(record.inventory) == {COOPS, f"{ORIGINAL}/{EXPERT}", gauge}
    assert Pack.ERDDAP in record.packs and Pack.USGS not in record.packs
    assert record.intact(replay.store)
    assert not (replay.clone.path / "data" / Credit.path).exists()
    pull = Mock(side_effect=replays.Unseeded("offline"))
    monkeypatch.setattr(OciPuller, "pull_layers", pull)
    assert replay.seed() == 0
    pull.assert_not_called()

    snapshot = replay.snapshot
    layers   = [snapshot.payload(layer) for layer in snapshot.pack_layers()]
    with raises(replays.Unseeded, match="Incomplete extracted inventory"):
        with replay._refresh_seed(
            record,
            record.packs,
            layers,
            combined_gauges = True
        ) as staged:
            (staged / gauge).with_name("manifest.json").write_bytes(b"{}")
    assert record.intact(replay.store)


@mark.parametrize("tag", ["1.9.0", None])
@mark.usefixtures("data", "unshared")
def test_from_oci_fails_naming_why_no_snapshot_resolves(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tag         : str | None,
    tmp_path    : Path
):
    """
    Asserts that neither raw staged data nor release assets satisfy
    --from-oci.
    """
    monkeypatch.setattr(
        replays.SnapshotManifest,
        "at",
        classmethod(lambda cls, ref: None)
    )
    monkeypatch.setattr(
        replays.SnapshotManifest,
        "shipped",
        classmethod(lambda cls, **kw: None)
    )
    (tmp_path / "data").mkdir(exist_ok=True)
    assert Replay(oci=True, source=None if tag else tmp_path, tag=tag).seed() == 1
    assert not fp.calls
    assert "OCI snapshot" in capsys.readouterr().out


@mark.parametrize("oci", [False, True])
@mark.usefixtures("data")
def test_a_catalog_pull_failure_never_reads_release_archives(
    archiving   : Callable[[str], None],
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    oci         : bool
):
    """
    Both replay modes stop on a denied layer.
    """
    archiving("0.4.0")
    lookup = Mock()
    monkeypatch.setattr(Release, "tagged_public", lookup)
    monkeypatch.setattr(
        OciPuller,
        "pull_layers",
        Mock(side_effect=replays.Unseeded("denied"))
    )
    assert Replay(oci=oci, tag="0.4.0").seed() == 1
    assert "0.4.0 seeded no store, since denied" in capsys.readouterr().out
    lookup.assert_not_called()


@mark.parametrize(
    "tag, copied",
    [
        param("1.2.0", True, id="coverage"),
        param("1.5.0", True, id="coverage and suite"),
        param(None, False, id="working tree")
    ]
)
@mark.usefixtures("data")
def test_a_tagged_build_lays_in_the_coverage_its_archived_site_holds(
    copied   : bool,
    tag      : str | None,
    tmp_path : Path
):
    """
    Asserts that a tagged replay copies the coverage and test results its
    archive holds before building and clears them on a subsequent index-only
    replay. The working tree uses its own files.
    """
    files = {"coverage-history.json": b"[]\n", "coverage.json": b"97\n"}
    if tag != "1.2.0":
        files["suite.json"] = b'{"passed":42}\n'
    staging = site(tmp_path / "staging" / "site", files=files).parent
    replay  = Replay(source=staging, tag=tag)
    public  = replay.clone.path / "docs" / "public"
    public.mkdir(parents=True)

    (
        replays.SiteIndex.build(staging / "site")
               .write(staging / replays.SiteIndex.filename)
    )
    replay = replay.model_copy(update={"checking": True})
    replay.restore_coverage()

    assert {path.name: path.read_bytes() for path in public.iterdir()} == (
        files if copied else {}
    )
    (staging / "site").rename(staging / "absent")
    replay.restore_coverage()
    assert not list(public.iterdir())


@mark.usefixtures("data")
def test_oci_rejects_missing_packs_and_malformed_staging(
    archiving   : Callable[[str], None],
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a missing pack and an invalid staged snapshot fail before
    recording a successful seed or reading release assets.
    """
    archiving("1.2.0")
    monkeypatch.setenv("REPLAYED_OCI", "1")
    monkeypatch.setenv("REPLAYED_ONLY", "schedule")
    monkeypatch.setenv("REPLAYED_TAG", "1.2.0")
    monkeypatch.delenv("REPLAYED_FROM", raising=False)
    replay = Replay.from_environment()
    assert replay.oci
    assert replay.seed() == 1
    assert "no matching data layers" in capsys.readouterr().out
    assert not replay.seeded_path.exists()
    (tmp_path / "data.toml").write_bytes(b"{}")
    assert Replay(oci=True, source=tmp_path, tag="1.2.0").seed() == 1
    assert not fp.calls


@mark.usefixtures("data")
def test_the_first_release_verifies_only_its_metadata(
    archiving : Callable[[str], None],
    cataloged : dict[str, ArchivedSnapshot],
    fp        : FakeProcess,
    tmp_path  : Path
):
    """
    Asserts that the first tag can seed an empty store after verifying both
    metadata layers, without claiming any pack.
    """
    archiving("0.1.0")
    cataloged["0.1.0"] = archived_pin(
        provenance = Provenance.METADATA,
        published  = False,
        snapshot   = snapshotted(OciLayout(), {}, root=tmp_path / "metadata")
    )
    replay = Replay(oci=True, tag="0.1.0")

    assert replay.seed() == 0
    assert not fp.calls
    assert replays.SeededRecord.read(replay.seeded_path) == replays.SeededRecord(
        digest = cataloged["0.1.0"].digest,
        packs  = ()
    )


@mark.parametrize("tag", ["1.4.0", "1.5.0"])
@mark.usefixtures("data")
def test_unpublished_builds_omit_their_own_release(
    archiving : Callable[[str], None],
    tag       : str,
    tmp_path  : Path
):
    """
    Asserts that the historical site lists only releases available when it
    was archived and leaves a staged listing intact.
    """
    archiving(tag)
    original = tmp_path / "releases.json"
    entries  = [{"tag": tag}, {"tag": "1.2.0"}]
    original.write_text(dumps(entries), encoding="utf-8")
    manifest = Replay(source=tmp_path, tag=tag)._releases_manifest()

    assert manifest is not None
    assert loads(manifest.read_bytes()) == [{"tag": "1.2.0"}]
    assert loads(original.read_bytes()) == entries


@mark.usefixtures("data")
def test_a_missing_schedule_manifest_cannot_fall_back_to_release_assets(
    archiving   : Callable[[str], None],
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Recover schedules only through their OCI pins.
    """
    archiving("0.3.0")
    cataloged["0.3.0"] = cataloged["0.3.0"].model_copy(
        update = {
            "provenance" : Provenance.SCHEDULE,
            "through"    : datetime(2026, 9, 22, 22, 26, 4, tzinfo=UTC)
        }
    )
    monkeypatch.setenv("ORAS_CACHE", str(tmp_path / "missing"))
    read   = Mock(side_effect=replays.Unseeded("offline"))
    lookup = Mock()
    monkeypatch.setattr(OciPuller, "manifest", read)
    monkeypatch.setattr(Release, "tagged_public", lookup)
    assert Replay(tag="0.3.0").seed() == 1
    assert read.call_args.args == (cataloged["0.3.0"].digest,)
    lookup.assert_not_called()


@mark.usefixtures("data")
def test_staged_descriptors_must_match_the_tag_even_with_the_pinned_digest(
    archiving : Callable[[str], None],
    capsys    : CaptureFixture[str],
    cataloged : dict[str, ArchivedSnapshot],
    fp        : FakeProcess,
    tmp_path  : Path
):
    """
    Asserts that a staged manifest cannot substitute another layer under the
    pinned digest, even when the clone already holds a successful seed.
    """
    archiving("1.2.0")
    pinned = replays.SnapshotManifest.resolved("1.2.0")
    staged = tmp_path / "data.toml"
    pinned.write(staged)
    for layer in pinned.pack_layers():
        blob = OciLayout().blob(layer.digest)
        (tmp_path / layer.title).write_bytes(blob.read_bytes())

    replay = Replay(oci=True, source=tmp_path, tag="1.2.0")
    assert replay.seed() == 0
    assert (replay.clone.path / "data" / COOPS).read_bytes() == b"archived"

    pinned.model_copy(update={"digest": "sha256:" + "0"*64}).write(staged)
    assert replay.seed() == 1
    assert "disagrees with 1.2.0's pinned snapshot" in capsys.readouterr().out
    assert Replay(oci=True, source=tmp_path, tag="1.9.0").seed() == 1
    assert "1.9.0 has no pinned OCI snapshot" in capsys.readouterr().out
    assert not fp.calls


@mark.usefixtures("data")
def test_a_partial_snapshot_cannot_start_a_catalog_check(
    archiving : Callable[[str], None],
    capsys    : CaptureFixture[str],
    tagged    : Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a snapshot holding only the NOAA pack fails before the
    tag's catalog check can restore missing answers from a release.
    """
    replay = tagged(
        {
            ".mise/tasks/data/catalog": b"",
            "src/tidemark/sources/swot/manifests/parts.json": b'{"catalog":{"a":{}}}'
        }
    ).model_copy(update={"oci": True})
    archiving(replay.tag)

    assert replay.seed() == 1
    assert "lacks required data layers: catalog" in capsys.readouterr().out
    assert not replay.seeded_path.exists()


@mark.usefixtures("data", "pinned_head")
def test_site_only_preparation_skips_ambiguous_manifests(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a staged site replay prepares without choosing a data
    manifest when both package layouts are present.
    """
    monkeypatch.setattr(Clone, "checkout", staticmethod(ambiguous_checkout))
    monkeypatch.setattr(Clone, "shared", lambda self, caches: None)
    replay = Replay(only=replays.ReplayScope.SITE, source=tmp_path, tag=None)

    replay.prepare()
    assert "parts" not in loads(replay.options_path.read_bytes())


@mark.usefixtures("data")
def test_a_replay_rejects_parts_in_both_package_layouts(
    archiving : Callable[[str], None],
    capsys    : CaptureFixture[str]
):
    """
    Asserts that a replay recognizes the former manifest location but
    refuses to choose between two manifests when both are present.
    """
    archiving("1.5.0")
    replay  = Replay(oci=True, tag="1.5.0")
    package = replay.clone.path / "src/tidemark"
    legacy  = package / "swot/parts.json"
    legacy.parent.mkdir(parents=True)
    legacy.write_bytes(b"{}\n")
    assert replay.parts_path == legacy

    current = package / "sources/swot/manifests/parts.json"
    current.parent.mkdir(parents=True)
    current.write_bytes(b'{"catalog":{"a":{}}}')
    assert replay.seed() == 1
    assert "both SWOT package layouts contain parts.json" in capsys.readouterr().out
    assert not replay.seeded_path.exists()


@mark.parametrize("duplicate", [False, True], ids=["original", "stale copy"])
@mark.usefixtures("data", "archiving", "pinned_head")
def test_an_untagged_snapshot_must_match_the_clone_even_on_a_second_seed(
    capsys      : CaptureFixture[str],
    duplicate   : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that changing the checkout's recorded answers invalidates a
    staged catalog even when a copy at the package root still matches it.
    """
    staging  = tmp_path / "staging"
    layout   = OciLayout(root=staging)
    archive  = tmp_path / "archive"
    address  = "https://example.test"
    tape     = taped(tmp_path / "catalog", (address, b"old"))
    body     = tape.body(address).name
    snapshot = snapshotted(
        layout,
        {
            Pack.CATALOG:
                {f"gauges/catalog/{p.name}": p.read_bytes() for p in tape.files()}
        },
        root = archive
    )
    replay = Replay(
        oci    = True,
        only   = replays.ReplayScope.CATALOG,
        source = staging,
        tag    = None
    )
    parts = replay.clone.path / "src/tidemark/sources/swot/manifests/parts.json"
    parts.parent.mkdir(parents=True)
    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(lambda cls, path: Clone(path=path))
    )
    monkeypatch.setattr(Clone, "shared", lambda self, caches: None)
    def record(answer: bytes):
        """
        Records the catalog answer the checkout expects.
        """
        expected = tmp_path / "answer"
        expected.write_bytes(answer)
        kept = Fingerprint(
            digests  = {body: Fingerprint.digest(expected)},
            manifest = None
        )
        parts.write_text(
            Origins(catalog={"catalog": kept}).model_dump_json(),
            encoding = "utf-8"
        )

    def stage():
        """
        Pins the recorded inputs alongside the original catalog pack.
        """
        replays.SnapshotManifest.assembled(
            snapshot.pack_layers(),
            layout      = layout,
            notice_path = archive / "packs/NOTICE.md",
            parts_path  = parts
        ).write(staging / "data.toml")

    record(b"old")
    stage()
    replay.prepare()
    assert replay.seed() == 0
    assert loads(replay.options_path.read_bytes())["parts"] == Fingerprint.digest(parts)

    original = replays.SeededRecord.read(replay.seeded_path)
    if duplicate:
        (replay.clone.path / "src/tidemark/parts.json").write_bytes(parts.read_bytes())
    record(b"new")
    replay.prepare()
    assert replay.seed() == 1
    assert "checkout's parts.json" in capsys.readouterr().out
    assert loads(replay.options_path.read_bytes())["parts"] == Fingerprint.digest(parts)

    stage()
    replay.prepare()
    assert replay.seed() == 1
    assert "catalog answer" in capsys.readouterr().out
    assert replays.SeededRecord.read(replay.seeded_path) == original
    assert original.intact(replay.store)
    assert original.digest != replay.snapshot.digest


@mark.parametrize("replacement", ["data", "oci"])
@mark.usefixtures("data")
def test_an_interrupted_store_replacement_forces_a_fresh_oci_seed(
    archiving   : Callable[[str], None],
    monkeypatch : MonkeyPatch,
    replacement : str,
    tmp_path    : Path
):
    """
    Stops a seed immediately after replacing the store. The next strict seed
    must pull the pinned layer again before copying it to the clone.
    """
    archiving("1.2.0")
    replay = Replay(oci=True, tag="1.2.0")
    assert replay.seed() == 0
    staging = tmp_path / "staging"
    with monkeypatch.context() as patch:
        if replacement == "data":
            staged = staging / "data" / COOPS
            staged.parent.mkdir(parents=True)
            staged.write_bytes(b"replacement")
            other = Replay(source=staging, tag=replay.tag)
        else:
            snapshot = snapshotted(
                OciLayout(),
                {Pack.COOPS: {COOPS: b"replacement"}},
                root = staging
            )
            patch.setattr(
                replays.SnapshotManifest,
                "resolved",
                classmethod(lambda cls, ref, **kw: snapshot)
            )
            other = replay

        patch.setattr(Replay, "lay", Mock(side_effect=InterruptedError))
        assert other.seed() == 1

    assert (replay.store / COOPS).read_bytes() == b"replacement"
    replacement_record = replays.SeededRecord.read(replay.seeded_path)
    assert replacement_record.intact(replay.store)
    assert replacement_record.digest != replay.snapshot.digest
    pull = Mock(wraps=OciPuller().pull_layers)
    monkeypatch.setattr(OciPuller, "pull_layers", pull)
    assert replay.seed() == 0
    pull.assert_called_once()
    assert (replay.clone.path / "data" / COOPS).read_bytes() == b"archived"


@mark.usefixtures("data", "unshared")
def test_switching_from_staged_data_to_strict_oci_replaces_clone_data(
    cataloged   : dict[str, ArchivedSnapshot],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that switching a clone from staged `data/` to a strict
    `--from-oci` replay cleans previously seeded clone inputs so an extra
    Expert pass preceding the cutoff cannot survive into the OCI replay,
    while preserving tracked `data/.gitkeep`.
    """
    monkeypatch.setattr(
        replays.SnapshotManifest,
        "at",
        classmethod(lambda cls, ref: None)
    )
    monkeypatch.setattr(
        replays.Shipped,
        "paths",
        property(lambda self: {"looks.parquet": "looks.parquet"})
    )

    prefix     = f"{ORIGINAL}/SWOT_L2_LR_SSH_Expert_056"
    rel_pinned = f"{prefix}_341_20260921T222519_20260921T231631_PIC2_01.nc"
    rel_extra  = f"{prefix}_340_20260920T120000_20260920T125112_PIC2_01.nc"

    oci_snap = snapshotted(
        OciLayout(),
        {Pack.SWOT_EXPERT: {Credit.path: b"credit", rel_pinned: b"oci-pass"}},
        root = tmp_path / "oci-src"
    )
    cataloged["0.2.0"] = archived_pin(
        provenance = Provenance.SCHEDULE,
        published  = False,
        snapshot   = oci_snap,
        through    = datetime(2026, 9, 22, 22, 26, 4, tzinfo=UTC)
    )

    staged = tmp_path / "staged"
    for rel, content in ((rel_pinned, b"staged-pass"), (rel_extra, b"extra-pass")):
        target = staged / "data" / rel
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(content)

    staged_replay = Replay(source=staged, tag="0.2.0")
    gitkeep       = staged_replay.clone.path / "data" / ".gitkeep"
    gitkeep.parent.mkdir(exist_ok=True, parents=True)
    gitkeep.write_bytes(b"")

    assert staged_replay.seed() == 0
    assert started(staged_replay) == ["20260920T120000", "20260921T222519"]

    oci_replay = Replay(oci=True, tag="0.2.0")
    assert oci_replay.seed() == 0
    assert started(oci_replay) == ["20260921T222519"]
    assert not (oci_replay.clone.path / "data" / rel_extra).exists()
    assert (oci_replay.clone.path / "data" / rel_pinned).read_bytes() == b"oci-pass"
    assert gitkeep.is_file()


@mark.usefixtures("data", "pinned_head")
def test_staging_a_site_tar_after_an_index_invalidates_the_build_and_comparison(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that adding a tar to an index-only replay makes the coverage
    files available before rebuilding, even when the flags stay the same.
    """
    monkeypatch.setattr(
        Clone,
        "tagged",
        classmethod(
            lambda cls, path, tag: (
                path.mkdir(exist_ok=True, parents=True),
                Clone(path=path)
            )[1]
        )
    )
    monkeypatch.setattr(Clone, "shared", lambda self, caches: None)

    staging = tmp_path / "staging"
    staging.mkdir()
    built = site(
        files = {"coverage.json": b"97\n", "index.html": b"front"},
        root  = tmp_path / "built"
    )
    index = staging / replays.SiteIndex.filename
    replays.SiteIndex.build(built).write(index)

    replay = Replay(checking=True, source=staging, tag="1.2.0")
    replay.prepare()
    public = replay.clone.path / "docs" / "public"
    public.mkdir(parents=True)
    replay.restore_coverage()
    assert not (public / "coverage.json").exists()
    stamp = replay.archive_path
    assert loads(stamp.read_bytes()) == {index.name: Fingerprint.digest(index)}
    options = replay.options_path.read_bytes()
    before  = stamp.stat().st_mtime_ns
    assert before > 0
    replay.prepare()
    assert stamp.stat().st_mtime_ns == before
    assert replay.options_path.read_bytes() == options

    archive = staging / Release.site
    with opened(archive, "w") as packed:
        packed.add(built, arcname=".")
    replay.prepare()
    assert replay.options_path.read_bytes() == options
    assert loads(stamp.read_bytes())[archive.name] == Fingerprint.digest(archive)
    replay.restore_coverage()
    assert (public / "coverage.json").read_bytes() == b"97\n"

    for coverage in (b"98\n", b"99\n"):
        site(staging / "site", files={"coverage.json": coverage})
        replay.prepare()
        assert loads(stamp.read_bytes())["site"]["coverage.json"]["sha256"] == (
            Fingerprint.digest(staging / "site" / "coverage.json")
        )

    for task in ("build.py", "compare.py"):
        text = (ROOT / ".mise" / "tasks" / "site" / "replay" / task).read_text(
            encoding = "utf-8"
        )
        assert '"archive.json"' in text
