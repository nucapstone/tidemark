"""
Pins the `site:replay` task, covering the steps it runs in turn under the
variables naming the replay, the step it stops at, and the sites it serves
once every step passes, with every command answered by `pytest-subprocess`
and the clone and the server stood in for, so no test clones, builds, or
serves anything.
"""

from common.tasks      import TaskLoader
from pathlib           import PurePosixPath
from pytest            import Config, FixtureRequest, MonkeyPatch, fixture, mark, param
from pytest_subprocess import FakeProcess
from subprocess        import run
from tomllib           import loads
from types             import ModuleType

from tidemark.tooling.repo.replays import Replay

SERVED = ["http://127.0.0.1:4173/", "http://127.0.0.1:4174/"]
STEPS  = ("seed", "check", "build", "compare")


@fixture
def asked(monkeypatch: MonkeyPatch, request: FixtureRequest) -> list[str]:
    """
    Stands in for `Replay.prepare` and `Replay.serve`, the second serving
    the addresses a case names through an indirect parameter, or none, as
    where a port is taken.

    Returns:
        What the stand-ins were asked to do, in order.
    """
    asked = []
    monkeypatch.setattr(Replay, "prepare", lambda replayed: asked.append("prepare"))
    monkeypatch.setattr(
        Replay,
        "serve",
        lambda replayed: asked.append("serve") or request.param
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
    "tag, failing, asked, ran, status",
    [
        param("1.1.0", None, SERVED, STEPS, 0, id="every step"),
        param("1.1.0", "check", SERVED, STEPS[:2], 1, id="check failing"),
        param("1.1.0", None, [], STEPS, 1, id="port taken"),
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
    Asserts that the task prepares the clone, runs each step in turn under
    the variables naming the replay's directory and tag, stops at the first
    step that fails exiting 1, and serves both sites once every step passes,
    exiting 1 where a port taken leaves it serving neither.
    """
    named = []
    stepping(fp, failing, named)
    exited = replay.replay(tag)
    steps  = [call for call in fp.calls if call[:2] == ["mise", "run"]]

    assert (exited, [call[2].removeprefix("site:replay:") for call in steps]) == (
        status,
        list(ran)
    )
    assert asked == ["prepare", *(["serve"] if failing is None else [])]
    assert set(named) == {(str(Replay(tag=tag).directory), tag or "")}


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
