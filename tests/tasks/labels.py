"""
Pins which labels on the repository the labels task lists for the user to
keep or delete by hand and that a refused label write stops it, loading the
task with every `gh` command answered by `pytest-subprocess`, so no test
reaches GitHub.
"""

from common.tasks      import TaskLoader
from json              import dumps
from pytest            import raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError


def test_a_refused_label_write_stops_the_sync(
    fp        : FakeProcess,
    load_task : TaskLoader
):
    """
    Asserts that a label `gh` refuses to create or update stops the sync
    before it lists the stray labels, so a token without write access fails
    the task.
    """
    fp.register(["gh", "label", "create", fp.any()], returncode=1)

    with raises(CalledProcessError):
        load_task(".mise/tasks/gha/sync/labels.py").Mirror(
            labels = [{"color": "0a0b0c", "description": "Shells", "name": "🐚 shell"}]
        ).apply()


def test_stray_names_only_the_labels_the_registry_does_not_declare(
    fp        : FakeProcess,
    load_task : TaskLoader
):
    """
    Asserts that the labels listed for the user to keep or delete by
    hand are the ones `gh label list` names on the repository beyond the
    registry, and never a label the registry declares that the repository
    lacks.
    """
    fp.register(
        ["gh", "label", "list", "--json", "name", "--limit", "1000"],
        stdout = dumps([{"name": "🐚 shell"}, {"name": "retired"}])
    )

    assert load_task(".mise/tasks/gha/sync/labels.py").Mirror(
        labels = [
            {"color": "0a0b0c", "description": "Shells", "name": "🐚 shell"},
            {"color": "0d0e0f", "description": "Crabs", "name": "🦀 crab"}
        ]
    ).stray == {"retired"}
