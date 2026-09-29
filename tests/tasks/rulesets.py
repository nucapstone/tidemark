"""
Pins the `gh` commands the rulesets task sends for each ruleset it declares,
loading the task and answering every command through `pytest-subprocess`, so
no test reaches GitHub.
"""

from collections.abc   import Callable
from json              import dumps
from pytest_subprocess import FakeProcess
from types             import ModuleType


def test_apply_updates_a_carried_ruleset_and_creates_a_missing_one(
    fp        : FakeProcess,
    load_task : Callable[[str], ModuleType]
):
    """
    Asserts that a ruleset the repository already carries is sent as a `PUT`
    to its id, and one the repository lacks as a `POST`.
    """
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/rulesets", "-X", "GET"],
        stdout = dumps([{"id": 7, "name": "main"}])
    )
    fp.register(["gh", "api", fp.any()], occurrences=2)

    load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets(
        declared = {"main.json": {"name": "main"}, "tags.json": {"name": "tags"}},
        homepage = "https://tidemark.fyi/"
    ).apply()

    assert list(fp.calls)[1:] == [
        ["gh", "api", "repos/{owner}/{repo}/rulesets/7", "-X", "PUT", "--input", "-"],
        ["gh", "api", "repos/{owner}/{repo}/rulesets", "-X", "POST", "--input", "-"]
    ]
