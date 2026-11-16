"""
Pins the `site:replay` task, covering the steps it runs in turn under the
variables naming the replay, the step it stops at, and the sites it serves
once every step passes, with every command answered by `pytest-subprocess`
and the clone and the server stood in for, so no test clones, builds, or
serves anything.
"""

from common.tasks import TaskLoader
from json         import loads as parsed
from pathlib      import PurePosixPath
from pytest            import (
    CaptureFixture, Config, FixtureRequest, MonkeyPatch, fixture, mark, param
)
from pytest_subprocess import FakeProcess
from subprocess        import run
from tomllib           import loads
from types             import ModuleType

from tidemark.tooling.repo.replays import Replay

STEPS = ("seed", "check", "build", "compare")


@fixture
def asked(monkeypatch: MonkeyPatch, request: FixtureRequest) -> list[str]:
    """
    Stands in for `Replay.prepare` and `Replay.serve`, and for
    `Replay.failed`, which reads the checks a case names through an indirect
    parameter as failing, or none.

    Returns:
        What the stand-ins were asked to do, in order.
    """
    asked = []
    monkeypatch.setattr(Replay, "prepare", lambda replayed: asked.append("prepare"))
    monkeypatch.setattr(Replay, "serve", lambda replayed: asked.append("serve"))
    monkeypatch.setattr(
        Replay,
        "failed",
        property(lambda replayed: getattr(request, "param", []))
    )

    return asked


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
    "tag, failing, ran",
    [
        param("1.1.0", None, STEPS, id="every step"),
        param("1.1.0", "check", STEPS[:2], id="check failing"),
        param(None, None, STEPS, id="working tree")
    ]
)
def test_the_replay_runs_each_step_in_turn_and_serves_once_every_step_passes(
    asked   : list[str],
    failing : str | None,
    fp      : FakeProcess,
    ran     : tuple[str, ...],
    replay  : ModuleType,
    tag     : str | None
):
    """
    Asserts that the task prepares the clone, runs each step in turn under
    the variables naming the replay's directory and tag, stops at the first
    step that fails exiting 1, and serves both sites once every step passes.
    """
    named = []
    stepping(fp, failing, named)
    status = replay.replay(tag)
    steps  = [call for call in fp.calls if call[:2] == ["mise", "run"]]

    assert (status, [call[2].removeprefix("site:replay:") for call in steps]) == (
        int(failing is not None),
        list(ran)
    )
    assert asked == ["prepare", *(["serve"] if failing is None else [])]
    assert set(named) == {(str(Replay(tag=tag).directory), tag or "")}


@mark.parametrize(
    "asked, tag, status, verdict",
    [
        param([], "1.1.0", 0, "Replay of 1.1.0 passed every check", id="passing"),
        param(
            ["render", "snapshots"],
            "1.1.0",
            1,
            "Replay of 1.1.0 failed: render, snapshots",
            id = "failing"
        ),
        param(
            [],
            None,
            0,
            "Replay of the working tree passed every check",
            id = "working tree"
        )
    ],
    indirect = ["asked"]
)
def test_the_replay_prints_its_verdict_before_serving_and_exits_1_on_a_failed_check(
    asked   : list[str],
    capsys  : CaptureFixture[str],
    fp      : FakeProcess,
    replay  : ModuleType,
    status  : int,
    tag     : str | None,
    verdict : str
):
    """
    Asserts that once every step passes, the task prints whether every check
    passed, naming each that failed, serves both sites whatever the checks
    found, and exits 1 where a check failed.
    """
    stepping(fp)

    assert replay.replay(tag) == status
    assert capsys.readouterr().out.splitlines() == [verdict]
    assert asked == ["prepare", "serve"]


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


def test_the_replay_stops_at_its_verdict_under_no_serve(
    asked  : list[str],
    fp     : FakeProcess,
    replay : ModuleType
):
    """
    Asserts that under `--no-serve` the task exits once it prints its
    verdict, serving nothing.
    """
    stepping(fp)

    assert replay.app(["1.1.0", "--no-serve"], result_action="return_value") == 0
    assert asked == ["prepare"]
