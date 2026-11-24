"""
Holds the fixtures the command tests share, `landing`, running a command
from the folder holding the test's own data root, `opened`, recording each
step the bars a command draws counted, `rebuilding`, posing what a rebuild
of a shipped record computes, and `sourced`, handing every case the code
digests `digests` reads once for the worker.
"""

from common.cli    import Rebuilding, Step
from common.midas  import MEASURED
from pytest        import FixtureRequest, MonkeyPatch, fixture
from rich.progress import Progress

from tidemark.analysis.geodesy.motion import MidasTable
from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Count
from tidemark.sources.storage.store   import Store
from tidemark.sources.storage.tables  import Tables
from tidemark.sources.swot.origins    import Origins
from tidemark.sources.swot.samples    import Sampling


@fixture(scope="session")
def digests() -> frozendict[str, str]:
    """
    Reads the code digests `Sampling.sourced` reads, once for the worker.

    Returns:
        Each digest, under the definition's name or the module's.
    """
    return Sampling.sourced()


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


@fixture
def rebuilding(monkeypatch: MonkeyPatch) -> Rebuilding:
    """
    Hands a test the means to pose what a rebuild of a shipped record would
    compute, without reading a fetched pass, series, or NGL's table, whose
    velocities a rebuild records as `MEASURED`.

    Returns:
        A function pointing `computed` on the record's class at the record
        it is given, read back whole, as a graph whose cache keeps every
        table reads it, and handing back the list each rebuild's record
        lands in, whereas a rebuild told to read the samples table as it
        stands computes nothing.
    """
    def point(live: Tables) -> list[Origins | None]:
        """
        Points `computed` on the class of `live` at `live`, through a graph
        that computed no step.

        Returns:
            The record each rebuild was handed, as the rebuilds run.
        """
        handed = []
        monkeypatch.setattr(
            type(live),
            "computed",
            classmethod(
                lambda cls, graph=None, recorded=None, *, update=True:
                    handed.append(recorded) or live if update else None
            )
        )
        monkeypatch.setattr(Graph, "executed", property(lambda self: []))
        monkeypatch.setattr(
            MidasTable,
            "measured",
            lambda self, config, gauges: MEASURED
        )

        return handed

    return point


@fixture(autouse=True)
def sourced(
    digests     : frozendict[str, str],
    monkeypatch : MonkeyPatch,
    request     : FixtureRequest
):
    """
    Points `Sampling.sourced` at `digests` for every case but one carrying
    the `afresh` mark, which reads each digest from the source again.
    """
    if not request.node.get_closest_marker("afresh"):
        monkeypatch.setattr(Sampling, "sourced", classmethod(lambda cls: digests))
