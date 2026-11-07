"""
Holds the fixtures the command tests share, `landing`, running a command
from the folder holding the test's own data root, and `opened`, recording
each step the bars a command draws counted.
"""

from common.cli    import Step
from pytest        import MonkeyPatch, fixture
from rich.progress import Progress

from tidemark.site.identity.terminal import Count
from tidemark.sources.storage.store  import Store


@fixture
def landing(data: Store, monkeypatch: MonkeyPatch) -> Store:
    """
    Lands every command's files under the test's own data root, run from
    the folder holding it, so the folder a ledger names reads `data/...` on
    one line.

    Returns:
        `data`.
    """
    monkeypatch.chdir(data.root.parent)

    return data


@fixture
def opened(monkeypatch: MonkeyPatch) -> list[Step]:
    """
    Records each step a bar holds as the bar clears, whether it drew or not,
    so a test reads every step a command counted.

    Returns:
        Each step's word beside the total it counted toward and the unit it
        counted, its own or else the bar's, such as `("Fetching", 2,
        Unit.GAUGE)`, or beside none of either for a step with no count, in
        the order the bars cleared.
    """
    steps    = []
    stopping = Progress.stop

    def stop(self: Progress):
        """
        Records each step `self` holds before clearing it.
        """
        counted = next(column for column in self.columns if isinstance(column, Count))
        steps.extend(
            (task.description, task.total, task.fields.get("unit", counted.unit))
            for task in self.tasks
        )
        stopping(self)

    monkeypatch.setattr(Progress, "stop", stop)

    return steps
