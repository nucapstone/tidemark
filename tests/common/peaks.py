"""
Holds `crowded`, which writes a samples file of many gauges, `read`, which
reads the samples of every gauge such a file holds through `Measure.over`
one gauge at a time, as the measurements step reads them, and `growth`,
which runs it in a fresh interpreter, so the tests bounding the memory the
step holds read the growth of that interpreter alone.
"""

from common.interpreters import started
from common.matchup      import TERMS, sampled
from os       import environ
from pathlib  import Path
from polars   import DataFrame, concat, lit, scan_parquet
from resource import RUSAGE_SELF, getrusage
from sys      import platform
from types    import SimpleNamespace

from tidemark.analysis.matchup.measures import Measure
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.gauges.ratings    import Ratings
from tidemark.sources.gauges.series     import ErddapSeries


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


def growth(samples: Path) -> int:
    """
    Runs `read` over `samples` in a fresh interpreter of the environment,
    whose largest resident set no earlier test has raised.

    Returns:
        How many bytes that interpreter's largest resident set grew by while
        reading the samples.
    """
    before, after = map(
        int,
        started(
            f"from common.peaks import read; read({str(samples)!r})",
            env = environ | {"PYTHONPATH": str(Path(__file__).parents[1])}
        ).stdout.split()
    )

    return after - before


def peak() -> int:
    """
    Reads the largest resident set this process has held, in bytes, which
    `getrusage` reports in bytes on macOS and in kibibytes on Linux.
    """
    return getrusage(RUSAGE_SELF).ru_maxrss * (1 if platform == "darwin" else 1024)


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
    print(peak())

    with Measure.over(
        config  = PipelineConfig(),
        ratings = Ratings(ratings=[]),
        samples = SimpleNamespace(
            paths  = [samples],
            record = sampled(scan_parquet(samples))
        ),
        screened = DataFrame(
            schema = {"cycle_number": int, "pass_number": int, KEY: str}
        ),
        series = [
            SimpleNamespace(paths=[samples], record=ErddapSeries(station=station))
            for station in stations[KEY]
        ],
        stations = stations
    ) as measures:
        for measure in measures:
            measure.near.collect(engine="streaming")

    print(peak())
