"""
Pins the `site:replay` task, covering the tag it refuses before cloning
anything, the steps it runs in turn under the variables naming the replay,
the step it stops at, and the sites it serves once every step passes, with
every command answered by `pytest-subprocess` and the clone and the server
stood in for, so no test clones, builds, or serves anything.
"""

from common.tasks      import TaskLoader
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param
from pytest_subprocess import FakeProcess
from types             import ModuleType

from tidemark.repo.replays import Replay

STEPS = ("seed", "check", "build", "compare")


@fixture
def asked(monkeypatch: MonkeyPatch) -> list[str]:
    """
    Stands in for `Replay.prepare` and `Replay.serve`.

    Returns:
        What the stand-ins were asked to do, in order.
    """
    asked = []
    monkeypatch.setattr(Replay, "prepare", lambda replayed: asked.append("prepare"))
    monkeypatch.setattr(Replay, "serve", lambda replayed: asked.append("serve"))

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


def test_a_tag_predating_the_record_of_parts_is_refused_before_anything_is_cloned(
    asked  : list[str],
    capsys : CaptureFixture[str],
    fp     : FakeProcess,
    replay : ModuleType
):
    """
    Asserts that a tag whose code carries no `parts.json` exits 1 naming the
    file, before the task clones, seeds, or serves anything.
    """
    fp.register(
        ["git", "cat-file", "-e", "1.0.0:src/tidemark/swot/parts.json"],
        returncode = 128
    )

    assert replay.replay("1.0.0") == 1
    assert (
        "predates src/tidemark/swot/parts.json" in capsys.readouterr().out,
        asked
    ) == (
        True,
        []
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
    fp.register(["git", "cat-file", "-e", fp.any()])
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
