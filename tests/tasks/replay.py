"""
Pins the `site:replay` task, covering the steps it runs in turn under the
variables naming the replay, the step it stops at, and the sites it serves
once every step passes, with every command answered by `pytest-subprocess`
and the clone and the server stood in for, so no test clones, builds, or
serves anything.
"""

from common.tasks import TaskLoader
from json         import loads as parsed
from os           import EX_TEMPFAIL
from pathlib      import PurePosixPath
from pytest            import (
    CaptureFixture, Config, FixtureRequest, MonkeyPatch, fixture, mark, param
)
from pytest_subprocess            import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from subprocess import run
from threading  import Event
from tomllib    import loads
from types      import ModuleType, SimpleNamespace

from tidemark.tooling.repo.replays import Compared, Differing, Replay

pytestmark = mark.reads(
    ".mise",
    lists = ["docs", "pyproject.toml", "src/tidemark/site/identity/fonts"]
)

SERVED = ["http://127.0.0.1:4173/", "http://127.0.0.1:4174/"]
STEPS  = ("seed", "check", "build", "compare")


@fixture
def asked(
    failed      : list[str],
    monkeypatch : MonkeyPatch,
    request     : FixtureRequest,
    unfed       : int
) -> list[str]:
    """
    Stands in for `Replay.prepare` and `Replay.install`, for `Replay.serve`,
    serving the addresses a case names through an indirect parameter,
    or `SERVED`, and none where a port is taken, for `Replay.vacant`,
    finding every port free where `serve` would serve on some, and for
    `Replay.failed`, which reads the checks `failed` names as failing,
    and for `Replay.unfed`, counting the differing files feeding no visual
    `unfed` names.

    Returns:
        What the stand-ins were asked to do, in order.
    """
    asked = []
    monkeypatch.setattr(Replay, "install", lambda replayed: asked.append("install"))
    monkeypatch.setattr(Replay, "prepare", lambda replayed: asked.append("prepare"))
    monkeypatch.setattr(
        Replay,
        "serve",
        lambda replayed: asked.append("serve") or getattr(request, "param", SERVED)
    )
    monkeypatch.setattr(Replay, "failed", property(lambda replayed: failed))
    monkeypatch.setattr(Replay, "unfed", property(lambda replayed: unfed))
    monkeypatch.setattr(
        Replay,
        "vacant",
        lambda replayed: asked.append("vacant") or bool(
            getattr(request, "param", SERVED)
        )
    )

    return asked


@fixture
def failed(request: FixtureRequest) -> list[str]:
    """
    Reads the checks a case names as failing through an indirect parameter,
    or none.
    """
    return getattr(request, "param", [])


@fixture
def unfed(request: FixtureRequest) -> int:
    """
    Reads how many differing files feed no visual through an indirect
    parameter, or none.
    """
    return getattr(request, "param", 0)


@fixture
def replay(load_task: TaskLoader) -> ModuleType:
    """
    Loads the replay task as a module.
    """
    return load_task(".mise/tasks/site/replay/_default.py")


def stepping(
    fp      : FakeProcess,
    failing : str | None = None,
    named   : list[tuple[str, str]] | None = None
):
    """
    Answers each step the task runs through `fp`, the step `failing` names
    exiting 1, adding to `named` the directory and the tag each step's
    variables name the replay by.
    """
    for step in STEPS:
        fp.register(
            ["mise", "run", f"site:replay:{step}"],
            callback = lambda process: None if named is None else named.append(
                (
                    process.kwargs["env"]["REPLAYED"],
                    process.kwargs["env"]["REPLAYED_TAG"]
                )
            ),
            returncode = int(step == failing)
        )


@mark.parametrize(
    "tag, failing, asked, ran, status",
    [
        param("1.1.0", None, SERVED, STEPS, 0, id="every step"),
        param("1.1.0", "check", SERVED, STEPS[:2], 1, id="check failing"),
        param("1.1.0", None, [], STEPS, EX_TEMPFAIL, id="port taken"),
        param(None, None, SERVED, STEPS, 0, id="working tree")
    ],
    indirect = ["asked"]
)
def test_the_replay_runs_each_step_in_turn_and_serves_once_every_step_passes(
    asked   : list[str],
    failing : str | None,
    fp      : FakeProcess,
    ran     : tuple[str, ...],
    replay  : ModuleType,
    status  : int,
    tag     : str | None
):
    """
    Asserts that the task prepares the clone, runs the seed while the clone
    installs, then each other step in turn, each under the variables naming
    the replay's directory and tag, stops at the first step that fails
    exiting 1, and serves both sites once every step passes, exiting 75
    where a port taken leaves it serving neither.
    """
    named = []
    stepping(fp, failing, named)
    exited = replay.replay(tag)
    steps  = [call for call in fp.calls if call[:2] == ["mise", "run"]]

    assert (exited, [call[2].removeprefix("site:replay:") for call in steps]) == (
        status,
        list(ran)
    )
    assert asked == ["prepare", "install", *(["serve"] if failing is None else [])]
    assert set(named) == {(str(Replay(tag=tag).directory), tag or "")}


@mark.usefixtures("asked")
def test_the_replay_installs_while_the_seed_runs(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    replay      : ModuleType
):
    """
    Asserts that the task installs the clone's toolchain and packages while
    the seed still runs, rather than once it ends.
    """
    installed = Event()
    seeded    = []
    fp.register(
        ["mise", "run", "site:replay:seed"],
        callback = lambda process: seeded.append(installed.wait(timeout=10))
    )
    stepping(fp)
    def install(replayed: Replay):
        """
        Stands in for the install, marking it done only once the seed has
        started.
        """
        if fp.call_count(["mise", "run", "site:replay:seed"]):
            installed.set()

    def exited(process: FakePopen, *raised: object):
        """
        Waits for the stand-in seed as its `with` block ends, as `Popen`
        waits for its process there.
        """
        process.wait()

    monkeypatch.setattr(FakePopen, "__exit__", exited)
    monkeypatch.setattr(Replay, "install", install)

    assert replay.replay("1.1.0") == 0
    assert seeded == [True]


@mark.parametrize(
    "failed, unfed, tag, status, verdict",
    [
        param([], 0, "1.1.0", 0, "Replay of 1.1.0 passed every check", id="passing"),
        param(
            ["render", "snapshots"],
            0,
            "1.1.0",
            1,
            "Replay of 1.1.0 failed: render, snapshots",
            id = "failing"
        ),
        param(
            [],
            0,
            None,
            0,
            "Replay of the working tree passed every check",
            id = "working tree"
        ),
        param(
            [],
            1204,
            "1.1.0",
            0,
            "Replay of 1.1.0 passed every check, and 1,204 files that differ feed no "
            "visual",
            id = "files feeding no visual"
        )
    ],
    indirect = ["failed", "unfed"]
)
def test_the_replay_prints_its_verdict_before_serving_and_exits_1_on_a_failed_check(
    asked   : list[str],
    capsys  : CaptureFixture[str],
    failed  : list[str],
    fp      : FakeProcess,
    replay  : ModuleType,
    status  : int,
    tag     : str | None,
    verdict : str
):
    """
    Asserts that once every step passes, the task prints whether every check
    passed, naming each that failed and counting the differing files that
    feed no visual, serves both sites whatever the checks found, and exits 1
    where a check failed.
    """
    stepping(fp)

    assert replay.replay(tag) == status
    assert capsys.readouterr().out.splitlines() == [verdict]
    assert asked == ["prepare", "install", "serve"]


def test_the_build_step_reruns_for_a_change_to_any_file_the_site_reads(
    pytestconfig: Config
):
    """
    Asserts that every file the repository tracks under `docs/`, beside
    `pyproject.toml` and the faces the cards set their words from, matches
    a source of the build step, apart from the suites, the linters'
    configuration, the classroom's documents, the bibliography, and the
    declaration of licenses, which the site's build never reads, so a replay
    changing one file alone rebuilds.
    """
    root    = pytestconfig.rootpath
    task    = (root / ".mise/tasks/site/replay/build.py").read_text(encoding="utf-8")
    sources = loads(
        "\n".join(
            line.removeprefix("# MISE")
            for line in task.splitlines()
            if line.startswith("# MISE")
        )
    )["sources"]
    tracked = run(
        [
            "git", "ls-files", "docs",
            "pyproject.toml", "src/tidemark/site/identity/fonts"
        ],
        capture_output = True,
        check          = True,
        cwd            = root,
        encoding       = "utf-8"
    ).stdout.splitlines()
    read = [
        file for file in tracked
        if not file.startswith(
            (
                "docs/.vitepress/config/", "docs/.vitepress/tests/",
                "docs/classroom/documents/"
            )
        ) and file not in {"docs/licenses.toml", "docs/references.bib"}
    ]

    assert [
        file for file in read
        if not any(
            PurePosixPath(file).full_match(
                source.removeprefix("repo/")
            ) for source in sources
        )
    ] == []


def test_the_replay_answers_to_its_alias(pytestconfig: Config):
    """
    Asserts that `mise replay` names the `site:replay` task.
    """
    listed = run(
        ["mise", "tasks", "info", "--json", "replay"],
        capture_output = True,
        check          = True,
        cwd            = pytestconfig.rootpath,
        encoding       = "utf-8"
    ).stdout

    assert parsed(listed)["name"] == "site:replay"


@mark.parametrize(
    "asked, status",
    [param(SERVED, 0, id="ports free"), param([], EX_TEMPFAIL, id="port taken")],
    indirect = ["asked"]
)
def test_the_replay_stops_at_its_verdict_under_no_serve(
    asked  : list[str],
    fp     : FakeProcess,
    replay : ModuleType,
    status : int
):
    """
    Asserts that under `--no-serve` the task checks the ports it would serve
    on once it prints its verdict and exits, serving nothing and exiting 75
    where another process holds a port.
    """
    stepping(fp)

    assert replay.app(["1.1.0", "--no-serve"], result_action="return_value") == status
    assert asked == ["prepare", "install", "vacant"]


@mark.parametrize(
    "differ, printed",
    [
        param(None, "", id="no release"),
        param(
            [
                Differing(file="a.js", held="both", visuals=[]),
                Differing(file="b.js", held="rebuilt", visuals=["heights", "tides"])
            ],
            "b.js differs, feeding heights, tides\n",
            id = "one feeding visuals"
        ),
        param(
            [Differing(file="c.json", held="released", visuals=[])],
            "",
            id = "none feeding"
        )
    ]
)
def test_the_compare_step_names_only_the_differing_files_that_feed_a_visual(
    capsys      : CaptureFixture[str],
    differ      : list[Differing] | None,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that the `site:replay:compare` step prints one line for each
    differing file that feeds a visual, beside the visuals it feeds, and
    none for a file feeding no visual, which the verdict counts instead, or
    where the replay compared with no release.
    """
    compared = None if differ is None else Compared(differ=differ, same=9)
    monkeypatch.setattr(
        Replay,
        "from_environment",
        lambda: SimpleNamespace(compare=lambda: compared)
    )

    load_task(".mise/tasks/site/replay/compare.py")

    assert capsys.readouterr().out == printed
