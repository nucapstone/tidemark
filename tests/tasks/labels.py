"""
Pins which labels on the repository the labels task lists for the user to
keep or delete by hand, loading the task with the label listing answered by
`pytest-subprocess`, so no test reaches GitHub.
"""

from collections.abc   import Callable
from pytest_subprocess import FakeProcess
from types             import ModuleType


def test_stray_names_only_the_labels_the_registry_does_not_declare(
    fp        : FakeProcess,
    load_task : Callable[[str], ModuleType]
):
    """
    Asserts that the labels listed for the user to keep or delete by hand
    are the ones the repository carries beyond the registry, and never a
    label the registry declares that the repository lacks.
    """
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/labels", "--paginate", fp.any()],
        stdout = "🐚 shell\nretired\n"
    )

    assert load_task(".mise/tasks/gha/sync/labels.py").Mirror(
        labels = [
            {"color": "0a0b0c", "description": "Shells", "name": "🐚 shell"},
            {"color": "0d0e0f", "description": "Crabs", "name": "🦀 crab"}
        ]
    ).stray == {"retired"}
