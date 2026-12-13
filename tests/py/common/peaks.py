"""
Holds `baseline`, which resets the largest resident set a Linux process has
held, `crowded`, which writes a samples file of many gauges, `read`, which
reads the samples of every gauge such a file holds through `Measure.over`
one gauge at a time, as the measurements step reads them, `held`, which
reads them all at once, `gauged`, which saves the series of many gauges,
`kept`, which pairs them holding every gauge's readings at once, `matched`,
which pairs the passes over such gauges through the pairings step, and
`growth`, which runs `read`, `held`, `kept`, or `matched` in a fresh
interpreter, so the tests bounding the memory each step holds read the
growth of that interpreter alone.
"""

from collections.abc     import Callable
from common.interpreters import started
from common.matchup      import GOOD, HEADLESS, TERMS, UNSCREENED, sampled
from common.series       import saved, utc
from common.services     import FLAGGED, erddap_readings
from datetime            import date, timedelta
from numpy.random        import default_rng
from os       import environ
from pathlib  import Path
from polars   import DataFrame, concat, lit, scan_parquet
from re       import search
from resource import RUSAGE_SELF, getrusage
from sys      import platform
from types    import SimpleNamespace
from typing   import Any

from tidemark.analysis.matchup           import steps
from tidemark.analysis.matchup.measures  import Measure
from tidemark.analysis.matchup.neighbors import Neighbors
from tidemark.analysis.pipeline.config   import PipelineConfig, Span
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.ratings     import Ratings
from tidemark.sources.gauges.series      import ErddapSeries
from tidemark.sources.storage.store      import Snapshot, Store

DAYS = 14
"""
The days each series `gauged` saves spans, from 2025-06-01, which the two
passes `matched` sets over each gauge span too.
"""


def baseline() -> int:
    """
    Resets the largest resident set a Linux process has held to the one
    it holds now, so the growth `peak` reads after it leaves out what the
    interpreter held while it started and set up the program's inputs.

    Returns:
        The largest resident set from here on, as `peak` reads it.
    """
    if platform != "darwin":
        Path("/proc/self/clear_refs").write_text("5")

    return peak()


def crowded(folder: Path, gauges: int) -> tuple[Path, int]:
    """
    Writes the samples of `gauges` gauges to one file under `folder`, each
    gauge holding 50,000 copies of `TERMS`, through a streaming sink, one
    gauge after another.

    Returns:
        The file's path beside the bytes Polars estimates its samples to
        take once read.
    """
    gauge   = DataFrame([TERMS] * 50_000)
    samples = folder / "samples.parquet"
    concat(
        [
            gauge.lazy().with_columns(lit(f"Gauge_{each}").alias(KEY))
            for each in range(gauges)
        ]
    ).sink_parquet(samples)

    return samples, gauges * gauge.estimated_size()


def gauged(gauges: int) -> int:
    """
    Saves the series of `gauges` gauges under the store's root, each gauge
    holding the same readings, one good reading a minute over `DAYS` days.

    Returns:
        The bytes Polars estimates one gauge's series to take once read.
    """
    minutes  = range(DAYS * 24 * 60)
    readings = erddap_readings(
        default_rng(0).normal(size=len(minutes)).tolist(),
        minutes,
        qartod_qc_rollup = [GOOD] * len(minutes)
    )

    for each in range(gauges):
        saved(
            ErddapSeries(station=f"Gauge_{each}"),
            readings  = readings,
            variables = FLAGGED
        )

    return ErddapSeries(station="Gauge_0").frame(
        Span(date(2025, 6, 1), date(2025, 6, DAYS))
    ).estimated_size()


def growth(program: Callable[..., None], *args: object) -> int:
    """
    Runs `program` of this module over `args` in a fresh interpreter of the
    environment, whose largest resident set no earlier test has raised.

    Returns:
        How many bytes that interpreter's largest resident set grew by while
        the program ran.
    """
    before, after = map(
        int,
        started(
            f"from common.peaks import {program.__name__}; "
            f"{program.__name__}(*{args!r})",
            env = environ | {"PYTHONPATH": str(Path(__file__).parents[1])}
        ).stdout.split()
    )

    return after - before


def held(samples: str):
    """
    Reads every sample the file at `samples` holds into one frame at once,
    and prints the largest resident set before and after.
    """
    print(baseline())
    scan_parquet(samples).collect()
    print(peak())


def kept(gauges: int, root: str):
    """
    Runs `matched` while keeping every frame `ErddapSeries.frame` returns,
    so each gauge's readings stay held until the last gauge's are read.
    """
    frame    = ErddapSeries.frame
    readings = []

    def keep(*args: Any, **kwargs: Any) -> DataFrame:
        readings.append(frame(*args, **kwargs))
        return readings[-1]

    ErddapSeries.frame = keep
    matched(gauges, root)


def matched(gauges: int, root: str):
    """
    Pairs two passes over each of the first `gauges` gauges whose series
    `gauged` saved under the store rooted at `root` through the pairings
    step one gauge at a time, so the largest resident set follows what the
    step holds rather than how many gauges the host's cores read at once,
    and prints the largest resident set before and after.
    """
    steps.gathered = lambda *, gauges, read: [read(each) for each in gauges]
    arguments      = placed(gauges, root)
    stations       = DataFrame(
        {
            "anchor"   : False,
            "latitude" : 44.0,
            KEY        : [snapshot.record.station for snapshot in arguments["series"]]
        }
    )
    print(baseline())
    steps.pairings(neighbors=Neighbors(neighbors=[]), stations=stations, **arguments)
    print(peak())


def peak() -> int:
    """
    Reads the largest resident set this process has held, in bytes, which
    `getrusage` reports on macOS and `/proc/self/status` on Linux. The
    resident set leaves out the pages macOS's memory compressor holds, so on
    a Mac under memory pressure a read holding every gauge's samples at once
    passed the samples bound in 3 of 33 runs, growing by 0.558 to 0.699 of
    what `held` grew by, which makes a pass on a loaded Mac weaker than one
    on Linux.
    """
    if platform == "darwin":
        return getrusage(RUSAGE_SELF).ru_maxrss

    return int(
        search(r"VmHWM:\s+(\d+) kB", Path("/proc/self/status").read_text())[1]
    ) * 1024


def placed(gauges: int, root: str) -> dict[str, Any]:
    """
    Points the store at `root` and sets two passes over each of the first
    `gauges` gauges whose series `gauged` saved there, as the arguments the
    pairings step takes beside its neighbors and stations.
    """
    Store.repository = classmethod(lambda _: Path(root))
    stations         = [f"Gauge_{each}" for each in range(gauges)]
    first            = utc(2025, 6, 1, 6)
    last             = first + timedelta(days=DAYS - 1)

    return {
        "config"  : PipelineConfig(),
        "heads"   : HEADLESS,
        "heights" : DataFrame(
            {
                "cycle_number"       : 1,
                "height_navd88_2010" : 0.0,
                "pass_number"        : [1] * gauges + [2] * gauges,
                "product"            : "l3",
                "stream"             : "reproc",
                "time"               : [first] * gauges + [last] * gauges,
                KEY: stations * 2
            }
        ),
        "ratings" : Ratings(ratings=[]),
        "series"  : [Snapshot.of(ErddapSeries(station=each)) for each in stations]
    }


def read(samples: str):
    """
    Reads the samples of every gauge the file at `samples` holds through
    `Measure.over`, collecting each gauge's in turn with no pass screened
    out, as `Measure.differences` collects them, and prints the largest
    resident set before and after.
    """
    stations = (
        scan_parquet(samples)
        .select(KEY)
        .unique()
        .sort(KEY)
        .collect()
    )
    print(baseline())

    with Measure.over(
        config  = PipelineConfig(),
        heads   = HEADLESS,
        ratings = Ratings(ratings=[]),
        samples = SimpleNamespace(
            paths  = [samples],
            record = sampled(scan_parquet(samples))
        ),
        screened = UNSCREENED,
        series   = [
            SimpleNamespace(paths=[samples], record=ErddapSeries(station=station))
            for station in stations[KEY]
        ],
        stations = stations
    ) as measures:
        for measure in measures:
            measure.near.collect(engine="streaming")

    print(peak())
