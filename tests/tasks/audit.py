"""
Pins the alias of the `repo:audit` task, and that mise carries no command
under the alias of any task.
"""

from common.hooks import ROOT
from itertools    import chain
from pytest       import MonkeyPatch, mark
from re           import MULTILINE, findall
from subprocess   import check_output

from tidemark.tooling.repo.schemas import Task

pytestmark = mark.reads(".mise")


def test_no_alias_names_a_command_of_mise(monkeypatch: MonkeyPatch):
    """
    Asserts that `repo:audit` answers to `vet`, and that no task answers to
    the name or an alias of a command `mise usage` lists, since mise runs
    its own command in place of a task.
    """
    monkeypatch.chdir(ROOT)
    aliases  = {task.name: task.aliases for task in Task.listed()}
    commands = set(
        " ".join(
            findall(
                r"^(?:cmd| {4}alias) ([\w -]+?)(?= \w+=| \{|$)",
                check_output(["mise", "usage"], encoding="utf-8"),
                MULTILINE
            )
        ).split()
    )

    assert aliases["repo:audit"] == ["vet"]
    assert {"doctor", "dr"} <= commands
    assert commands.intersection(chain.from_iterable(aliases.values())) == set()
