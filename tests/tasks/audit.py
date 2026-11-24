"""
Pins the alias of the `repo:audit` task, and that mise carries no command
under the alias of any task.
"""

from common.hooks import ROOT
from contextlib   import chdir
from itertools    import chain
from pytest       import fixture, mark
from re           import MULTILINE, findall
from subprocess   import check_output

from tidemark.tooling.repo.schemas import Task

pytestmark = mark.reads(".mise")


@fixture(scope="module")
def tasks() -> tuple[Task, ...]:
    """
    Reads every task the checkout declares.
    """
    with chdir(ROOT):
        return tuple(Task.listed())


def test_no_alias_names_a_command_of_mise(tasks: tuple[Task, ...]):
    """
    Asserts that no task answers to the name or an alias of a command `mise
    usage` lists, since mise runs its own command in place of a task.
    """
    commands = set(
        " ".join(
            findall(
                r"^(?:cmd| {4}alias) ([\w -]+?)(?= \w+=| \{|$)",
                check_output(["mise", "usage"], encoding="utf-8"),
                MULTILINE
            )
        ).split()
    )

    assert {"doctor", "dr"} <= commands
    assert (
        commands.intersection(chain.from_iterable(task.aliases for task in tasks))
        == set()
    )


def test_the_audit_answers_to_its_alias(tasks: tuple[Task, ...]):
    """
    Asserts that `mise vet` is the command a reader types to run
    `repo:audit`.
    """
    assert [task.invocation for task in tasks if task.name == "repo:audit"] == [
        "mise vet"
    ]
