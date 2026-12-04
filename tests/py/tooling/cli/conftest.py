"""
Holds the fixtures the command tests share, `landing`, running a command
from the folder holding the test's own data root, `opened`, recording each
step the bars a command draws counted, `rebuilding`, posing what a rebuild
of a shipped record computes, `sourced`, handing every case the code digests
`digests` reads once for the worker, `revisited`, a store of a few files
every table `tidemark compare` and `tidemark measure` write is rebuilt from,
and `rebuilt`, rebuilding that store whole or as two shares.
"""

from collections.abc    import Iterable
from common.cli         import Rebuilding, Rebuilt, Step, invoke
from common.geodesy     import converting
from common.granules    import STARTED, listed, whole
from common.midas       import MEASURED
from common.samples     import sample
from common.series      import saved_levels, whole_month
from common.services    import Answering
from concurrent.futures import ThreadPoolExecutor
from datetime           import timedelta
from pathlib            import Path
from polars             import DataFrame
from pytest             import FixtureRequest, MonkeyPatch, fixture
from rich.progress      import Progress
from shutil             import rmtree

from tidemark.analysis.geodesy.coast   import Coastline
from tidemark.analysis.geodesy.motion  import MidasTable
from tidemark.analysis.pipeline.config import Level, Variant
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.site.identity.terminal   import Count
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.storage.store    import Store
from tidemark.sources.storage.tables   import Tables
from tidemark.sources.swot             import origins, steps
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Sampling
from tidemark.sources.swot.schemas     import Parts, Subset

APART = timedelta(days=3)
"""
How far apart `revisited` sets one cycle's pass over a gauge from the next,
shorter than SWOT's repeat period so the four passes span less than the
14.77 days `Tide.shortest` sets, and the series of a few readings each day
takes no tide fit.
"""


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


@fixture
def revisited(
    clone       : Store,
    landing     : Store,
    monkeypatch : MonkeyPatch,
    shore       : Coastline
) -> Store:
    """
    Keeps the pass over the Bar Harbor gauge in four cycles `APART` apart,
    in the Level 2 Expert and Unsmoothed files alike, each staged on threads
    in place of a pool of processes, beside the geoid grid and the GNSS
    table `converting` writes and a six-minute water level at Bar Harbor
    rising a millimeter a minute across the first three hours of each day a
    pass crosses it, so a rebuild computes every table from a store of a few
    files in a clone of its own.

    Returns:
        `landing`.
    """
    reading = Parts.read

    def read(fetch: Parts, path: Path) -> DataFrame:
        """
        Reads an Expert part as the fetch reads it, and in place of the
        samples an Unsmoothed part holds, poses eight Level 2 samples around
        Bar Harbor on its cycle, each 500 meters further out, a centimeter
        higher, and a tenth of a second later than the one before, over a
        mean sea surface 28 meters below the ellipsoid.
        """
        if fetch.variant is Variant.EXPERT:
            return reading(fetch, path)

        cycle = int(Parts.numbered(path)[0])

        return DataFrame(
            [
                sample(
                    -27.0 + k / 100,
                    Level.L2,
                    cycle_number = cycle,
                    meters       = 500.0 * (k + 1),
                    seconds      = APART.total_seconds() * (cycle - 29) + k / 10
                ) | {"crid": "PID0", "mean_sea_surface_cnescls": -28.0}
                for k in range(8)
            ]
        ).match_to_schema(SampleSchema.empty().schema, missing_columns="insert")

    for module in (origins, steps):
        monkeypatch.setattr(module, "pool", ThreadPoolExecutor)

    monkeypatch.setattr(Parts, "read", read)
    converting(monkeypatch)

    passed = [STARTED + APART * cycle for cycle in range(4)]

    for cycle, started in enumerate(passed, start=29):
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED):
            subset = Subset.over(variant=variant)
            subset.prepare()
            (granule,) = listed(214, cycle_number=cycle, variant=variant)
            whole(
                subset.directory / granule.name,
                cycle_number = cycle,
                started      = started,
                variant      = variant
            )

    saved_levels(
        Answering(monkeypatch),
        whole_month(2025, 3),
        Catalog.shipped().series("NWLON_8413320")[0],
        *(
            (
                f"{started:%Y-%m-%d} {minute // 60:02}:{minute % 60:02}",
                1.0 + minute / 1_000,
                "v"
            )
            for started in passed
            for minute in range(0, 180, 6)
        )
    )

    return landing


@fixture
def rebuilt(revisited: Store) -> Rebuilt:
    """
    Hands a test the means to rebuild the store `revisited` keeps on an
    empty cache, once whole or once under each share it names, with the
    Unsmoothed parts set aside for the tables share, leaving the directory's
    `manifest.json` in place.

    Returns:
        A function taking the command, the tables it writes, and the shares
        to run, handing back the bytes of each table and of `parts.json`.
    """
    unsmoothed = Subset.over(variant=Variant.UNSMOOTHED)
    aside      = revisited.root.parent / "aside"

    def rebuild(command: str, tables: Iterable[Path], *shares: str) -> dict[str, bytes]:
        """
        Rebuilds under `command` once under each of `shares`, or once whole
        where none is named, asserting each run exits 0.

        Returns:
            The bytes of each of `tables` and of `parts.json`.
        """
        rmtree(Store.cache("hamilton"), ignore_errors=True)

        for share in shares or [None]:
            if share == "tables":
                aside.mkdir(exist_ok=True)

                for part in unsmoothed.passes:
                    part.rename(aside / part.name)

            assert invoke(command, *("--only", share) if share else ()).code == 0

            for part in aside.glob("*") if share == "tables" else ():
                part.rename(unsmoothed.directory / part.name)

        return {
            path.name: path.read_bytes()
            for path in (*tables, Origins.destination())
        }

    return rebuild
