"""
Pins `Replay`, one replay of a release's data and site, covering where it
keeps its clone, the update and the checks it runs inside the clone and what
it writes of them, the fetches it seeds the clone through, the release it
compares the rebuild with, and the file-by-file comparison it writes beside
the rebuild, with every command answered by `pytest-subprocess`, so no test
reaches GitHub, beside a real clone of a tag from each side of the move of
the shipped files, which a replay finds by name.
"""

from asyncio            import run as awaited
from collections.abc    import Callable, Mapping
from common.clones      import tagging
from common.releases    import Releasing, tarred, viewed
from common.repo        import ROOT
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
from subprocess         import PIPE, Popen, run
from sys                import executable
from tarfile            import ReadError, open as opened
from tempfile           import TemporaryDirectory
from unittest.mock      import Mock, call

from tidemark.analysis.pipeline.graph  import Graph
from tidemark.sources.storage.releases import Pack, Release
from tidemark.sources.storage.shipped  import Worktrees
from tidemark.sources.storage.store    import Fingerprint, Store
from tidemark.sources.swot.origins     import Origins
from tidemark.tooling.repo             import replays
from tidemark.tooling.repo.clones      import Clone
from tidemark.tooling.repo.replays     import Checked, Compared, Replay

pytestmark = mark.reads()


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


@mark.parametrize(
    "kept, differ",
    [
        param(
            True,
            [
                {
                    "file"    : "assets/chart.aaaa1111.js",
                    "held"    : "released",
                    "visuals" : ["chart"]
                },
                {
                    "file"    : "assets/chart.bbbb2222.js",
                    "held"    : "rebuilt",
                    "visuals" : ["chart"]
                },
                {"file": "visuals.json",             "held": "both",     "visuals": []}
            ],
            id = "the release's visuals.json names the old chunk"
        ),
        param(
            False,
            [
                {"file": "assets/chart.aaaa1111.js", "held": "released", "visuals": []},
                {
                    "file"    : "assets/chart.bbbb2222.js",
                    "held"    : "rebuilt",
                    "visuals" : ["chart"]
                },
                {"file": "visuals.json",             "held": "rebuilt",  "visuals": []}
            ],
            id = "the release's site carries no visuals.json"
        )
    ]
)
def test_a_chunk_renamed_by_its_data_reads_as_a_difference_beside_its_visuals(
    differ   : list[dict[str, object]],
    kept     : bool,
    tmp_path : Path
):
    """
    Asserts that a chunk whose data changed, which takes a new hash and so
    a new name, differs from the release's chunk of the old name, each file
    taking the visuals its own site's `visuals.json` names, and the old
    chunk naming none where the release's site carries no `visuals.json`.
    """
    files    = {"assets/chart.aaaa1111.js": b"old", "assets/chart.bbbb2222.js": b"new"}
    released = site(
        root  = tmp_path / "released",
        files = {
            "assets/chart.aaaa1111.js": files["assets/chart.aaaa1111.js"],
            **(
                {
                    "visuals.json": dumps(
                        {"chart": {"files": ["assets/chart.aaaa1111.js"]}}
                    ).encode()
                }
                if kept else {}
            )
        }
    )
    rebuilt = site(
        root  = tmp_path / "rebuilt",
        files = {
            "assets/chart.bbbb2222.js" : files["assets/chart.bbbb2222.js"],
            "visuals.json"             : dumps(
                {"chart": {"files": ["assets/chart.bbbb2222.js"]}}
            ).encode()
        }
    )

    assert Compared.read(
        rebuilt  = rebuilt,
        released = released
    ).model_dump()["differ"] == differ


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
    Asserts that a replay of a tag shares a preview cache of that tag's
    own under the checkout's, so a later clone of the tag reads the cards
    an earlier one drew while its own code empties no other build's, and
    that a replay of the working tree shares the checkout's own, beside the
    packages `bun` keeps, and the files a seed downloads in the cache every
    worktree of the clone shares.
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
    cache = Store.repository() / ".cache"

    assert Replay(tag=tag).caches == {
        "bun"      : cache / "bun",
        "oci"      : tmp_path / "project" / ".cache" / "oci",
        "previews" : cache.joinpath(*previews),
        "releases" : tmp_path / "project" / ".cache" / "releases"
    }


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
            [executable, "-c", "import os; print(os.environ.get('MISE_QUIET'))"]
        )
    )

    assert checked.lines == ["1"]


def gathered(count: int, meeting: socket):
    """
    Answers every connection once `count` of them have reached `meeting`,
    each with one byte, so no one leaves before the last has arrived.
    """
    with ExitStack() as arrivals:
        for each in [arrivals.enter_context(meeting.accept()[0]) for _ in range(count)]:
            each.sendall(b".")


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
    it reads no check's mark, and that every check starts before any ends,
    each marking that it started and passing only once every other check
    has joined it at one meeting, which checks run one after another never
    reach together.
    """
    # A check passes once every check has connected to the meeting and the
    # meeting answers, which it does the moment the last one arrives, and one
    # that no other joins fails after 30 s.
    with create_server(("127.0.0.1", 0)) as meeting, ThreadPoolExecutor(1) as pool:
        meeting.settimeout(30)
        port = meeting.getsockname()[1]
        pool.submit(gathered, len(Replay.checks), meeting)
        replay = checking(
            "from pathlib import Path\n"
            "from socket import create_connection\n"
            "from sys import argv, exit\n"
            f"names = {[str(name) for name in Replay.checks]}\n"
            "marks = [Path(name) for name in names]\n"
            "Path(argv[1]).touch()\n"
            "if argv[1] == 'samples':\n"
            "    exit(any(map(Path.exists, marks)))\n"
            f"with create_connection(('127.0.0.1', {port}), timeout=30) as other:\n"
            "    exit(other.recv(1) != b'.' or not all(map(Path.exists, marks)))\n"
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


def test_a_rebuild_compared_with_the_release_s_site_names_each_file_by_its_visuals(
    tmp_path: Path
):
    """
    Asserts that a comparison counts the files both sites hold alike, names
    each file that differs beside each visual the rebuild's `visuals.json`
    says it feeds, names each file one site holds alone, and leaves out the
    hidden files the Pages artifact leaves out.
    """
    weighed = {
        "calendar" : {"data": [], "files": ["methods/schedule.html"]},
        "front"    : {"data": [], "files": ["index.html"]},
        "ring"     : {"data": [], "files": ["methods/schedule.html", "assets/map.js"]}
    }
    released = site(
        files = {
            ".nojekyll"             : b"",
            "coverage.json"         : b"{}",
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
        "same"   : 1,
        "differ" : [
            {"file": "coverage.json",          "held": "released", "visuals": []},
            {
                "file"    : "methods/schedule.html",
                "held"    : "both",
                "visuals" : ["calendar", "ring"]
            },
            {"file": "visuals.json",           "held": "rebuilt",  "visuals": []}
        ]
    }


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


def test_a_rebuild_compared_with_the_release_s_site_names_each_file_by_its_visuals(
    tmp_path: Path
):
    """
    Asserts that a comparison counts the files both sites hold alike, names
    each file that differs beside each visual the rebuild's `visuals.json`
    says it feeds, names each file one site holds alone, and leaves out the
    hidden files the Pages artifact leaves out.
    """
    weighed = {
        "calendar" : {"data": [], "files": ["methods/schedule.html"]},
        "front"    : {"data": [], "files": ["index.html"]},
        "ring"     : {"data": [], "files": ["methods/schedule.html", "assets/map.js"]}
    }
    released = site(
        files = {
            ".nojekyll"             : b"",
            "coverage.json"         : b"{}",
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
        "same"   : 1,
        "differ" : [
            {"file": "coverage.json",          "held": "released", "visuals": []},
            {
                "file"    : "methods/schedule.html",
                "held"    : "both",
                "visuals" : ["calendar", "ring"]
            },
            {"file": "visuals.json",           "held": "rebuilt",  "visuals": []}
        ]
    }


@mark.usefixtures("data")
def test_a_replay_seeds_its_clone_with_every_tar_its_release_carries(
    capsys   : CaptureFixture[str],
    gathered : Callable[[int, str, type], None],
    pools    : Mock,
    released : Releasing,
    subtests : Subtests,
    tmp_path : Path
):
    """
    Asserts that a replay of a tag moves each file of every tar its release
    carries beneath the clone's `data/`, under whichever manifest it records
    and through no command of the tag's own, unpacking every pack at once.
    """
    root   = tmp_path / "root"
    folder = root / "gauges" / "noaa"
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text('{"recorded": "by the tag"}')
    (root / "swot").mkdir()
    (root / "swot" / "pass.nc").write_bytes(b"part")

    released(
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
    gathered(2, "restored", Release)
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 0

    data = replay.clone.path / "data"

    assert Store.manifest(data / "gauges" / "noaa").read_text() == (
        '{"recorded": "by the tag"}'
    )
    assert (data / "swot" / "pass.nc").read_bytes() == b"part"

    for command in released.calls:
        with subtests.test(command=command):
            assert command[:2] != ["mise", "run"]

    assert [
        line.partition(", published")[0]
        for line in capsys.readouterr().out.splitlines()
    ] == ["Seeded coops.tar.zst, swot-l3-unsmoothed.tar.zst from release 0.4.0"]
    assert pools.call_args_list == [call(2), call(1), call(1)]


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
    (root / "swot").mkdir(parents=True)
    (root / "swot" / "pass.nc").write_bytes(b"part")
    written = tarred(
        Pack.SWOT_L3_UNSMOOTHED,
        root / "swot",
        directory = tmp_path / "tars",
        root      = root
    )
    released(carried={Pack.SWOT_L3_UNSMOOTHED: written})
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
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 0

    downloads = sum(call[2] == "download" for call in released.calls)
    (replay.clone.path / "data" / "swot" / "pass.nc").unlink()

    assert replay.seed() == 0
    assert (replay.clone.path / "data" / "swot" / "pass.nc").read_bytes() == b"part"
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

    for folder in ("gauges", "swot"):
        (root / folder).mkdir(parents=True)
        (root / folder / "kept.nc").write_bytes(b"part")

    released(
        carried = {
            pack: tarred(pack, root / folder, directory=tmp_path / "tars", root=root)
            for pack, folder in (
                (Pack.COOPS, "gauges"),
                (Pack.SWOT_L3_UNSMOOTHED, "swot")
            )
        }
    )
    streaming = Release.streamed
    monkeypatch.setattr(
        Release,
        "streamed",
        classmethod(
            lambda cls, asset, tag: Popen(
                [executable, "-c", "raise SystemExit('HTTP 404: Not Found')"],
                stderr = PIPE,
                stdout = PIPE
            )
            if asset.name == Pack.COOPS.asset
            else streaming(asset, tag)
        )
    )
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 1
    assert capsys.readouterr().out == (
        "0.4.0 seeded no store, since gh answered HTTP 404: Not Found "
        "downloading coops.tar.zst\n"
    )
    assert not replay.store.exists()
    assert not list(replay.directory.glob(".store-*"))


@mark.usefixtures("data")
def test_a_replay_moves_its_store_into_the_clone_where_it_cannot_clone(fp: FakeProcess):
    """
    Asserts that where `cp` cannot clone the store a seed kept, the replay
    moves each file of the store into the clone's `data/`, keeping no store.
    """
    replay = Replay(tag="0.4.0")
    (replay.store / "swot").mkdir(parents=True)
    (replay.store / "swot" / "pass.nc").write_bytes(b"part")
    fp.register(["cp", fp.any()], returncode=1)

    replay.lay()

    assert (replay.clone.path / "data" / "swot" / "pass.nc").read_bytes() == b"part"
    assert not replay.store.exists()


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

    assert replay.seed() == 0
    assert started(replay) == kept


@mark.usefixtures("data")
def test_a_replay_of_a_tag_shipping_no_schedule_keeps_every_part(
    tagged: Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a tag holding no `looks.parquet` keeps each Level 2 part.
    """
    replay = tagged({"src/tidemark/swot/schemas.py": b""})

    assert replay.seed() == 0
    assert started(replay) == ["20261010T000000", "20261011T000000"]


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
        files = {"index.html": b"front"}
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
            "same"   : 1,
            "differ" : [{"file": "visuals.json", "held": "rebuilt", "visuals": []}]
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


@mark.usefixtures("data")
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
    store.runs.mkdir()
    (replay.clone.path / "data").mkdir(parents=True)
    (replay.clone.path / "data" / "runs").symlink_to(store.runs)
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
    assert (replay.clone.path / "data" / "gauges").is_symlink()
    assert not (replay.clone.path / "data" / "runs").exists()
    assert [call[:3] for call in fp.calls] == [
        ["mise", "install", "--quiet"],
        ["mise", "x", "--"],
        ["mise", "run", "site:install"]
    ]
    assert (shared, offline) == (["bun", "oci", "previews", "releases"], [{None}] * 3)


@mark.usefixtures("data")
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


def test_the_update_computes_a_step_the_analysis_graph_declares():
    """
    Asserts that the update of the samples table runs `tidemark run` through
    `mise x` on a step the analysis graph declares.
    """
    *launched, step = Replay.updates[Checked.SAMPLES]

    assert launched == ["mise", "x", "--", "tidemark", "run"]
    assert step in Graph.over().declared


def test_the_update_waits_on_a_task_the_checkout_holds():
    """
    Asserts that the checkout holds the `data:measure` task file a replay
    looks for in its clone before it runs the update.
    """
    assert (ROOT / ".mise" / "tasks" / "data" / "measure").is_file()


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
        dumps({"old_vis": {"files": ["old.js", "changed.js"]}}),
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


@mark.usefixtures("data", "unshared")
def test_replay_seed_from_oci_staging_and_incremental_only_then_full(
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
    (src / "gauges" / "catalog" / "answers.json").write_text("{}", encoding="utf-8")
    (src / "swot" / "l2" / "expert").mkdir(parents=True)
    (src / "swot" / "l2" / "expert" / "manifest.json").write_text(
        "{}",
        encoding = "utf-8"
    )

    built = tmp_path / "built"
    cat_w = Pack.CATALOG.tar.write_measured(
        [src / "gauges" / "catalog" / "answers.json"],
        directory = built,
        root      = src
    )
    swot_w = Pack.SWOT_EXPERT.tar.write_measured(
        [src / "swot" / "l2" / "expert" / "manifest.json"],
        directory = built,
        root      = src
    )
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
            role              = "pack",
            size              = cat_w.size,
            title             = Pack.CATALOG.asset,
            uncompressed_size = cat_w.uncompressed_size
        ),
        LayerDescriptor(
            digest            = swot_w.digest,
            files             = swot_w.files,
            media_type        = PACK_LAYER_MEDIA_TYPE,
            pack              = str(Pack.SWOT_EXPERT),
            role              = "pack",
            size              = swot_w.size,
            title             = Pack.SWOT_EXPERT.asset,
            uncompressed_size = swot_w.uncompressed_size
        )
    ]
    snap = SnapshotManifest.assembled(
        layers,
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
    snap.write(staging / "snapshot.json")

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
    assert full.seed() == 0
    assert (
        full.clone.path / "data" / "swot" / "l2" / "expert" / "manifest.json"
    ).is_file()
    assert set(SeededRecord.read(full.seeded_path).packs) >= {"catalog", "swot-expert"}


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


@mark.usefixtures("data")
def test_replay_build_environment_sets_published_and_hermetic_gh_shim(tmp_path: Path):
    """
    Asserts that `Replay.build_environment` sets `PUBLISHED=<tag>` for
    historical `1.2.0`–`1.5.0` tags (and omits it for `1.1.0` and `2.0.0`)
    and injects an executable hermetic `gh` shim backed by `releases.json`
    that answers `gh api repos/<slug>/releases` in the NDJSON shape
    `visuals.ts:replayable()` expects.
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

    assert "PUBLISHED" not in Replay(tag="1.1.0").build_environment()
    assert "PUBLISHED" not in Replay(tag="2.0.0").build_environment()

    replay_14 = Replay(source=staging, tag="1.4.0")
    env_14    = replay_14.build_environment()
    assert env_14["PUBLISHED"] == "1.4.0"

    shim = replay_14.directory / ".shim-bin" / "gh"
    assert shim.is_file()
    assert env_14["PATH"].startswith(str(shim.parent))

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
