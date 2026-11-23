"""
Pins the samples near the gauges, meaning the one file the samples within
the search radius of every gauge are written to once for every step reading
them, what it reads back, and the folder holding it, removed with the
record.
"""

from common.samples import kept, sample
from hamilton.caching.fingerprinting import hash_value
from polars         import col
from polars.testing import assert_frame_equal
from pytest         import mark, param

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.storage.store    import Fingerprint, Snapshot
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.vicinity    import Vicinity

pytestmark = mark.usefixtures("shelved")


@mark.usefixtures("data")
def test_the_vicinity_writes_the_samples_near_the_gauges_to_one_file():
    """
    Asserts that the samples near two gauges are written to one file, which
    reads back as `Samples.near` reads them, and that the folder holding it
    is removed once the record is.
    """
    stations = Catalog.shipped().stations
    tables   = kept(
        Level.L2,
        (
            sample(0.0, Level.L2, azimuth=azimuth, gauge=Position(*placed))
            for placed in (
                stations.filter(col(KEY).is_in(["8419317", "USGS_tide_Saco_ME"]))
                        .select("latitude", "longitude")
                        .rows()
            )
            for azimuth in (0, 120, 240)
        )
    )
    vicinity = Vicinity.around(5_000, Snapshot.of(Samples.over()), stations)
    folder   = vicinity.folder

    assert_frame_equal(
        vicinity.frame.collect(),
        Samples.near(5_000, stations, tables).collect(),
        check_row_order = False
    )
    assert [path.name for path in folder.iterdir()] == ["near.parquet"]

    del vicinity

    assert not folder.exists()


@mark.usefixtures("data")
def test_the_vicinity_of_no_samples_file_holds_no_row_in_the_columns_near_reads():
    """
    Asserts that the samples near the gauges read from a snapshot listing no
    samples file hold no row, in the columns and types `Samples.near` reads.
    """
    stations = Catalog.shipped().stations
    vicinity = Vicinity.around(5_000, Snapshot.of(Samples.over()), stations)

    assert vicinity.frame.collect().is_empty()
    assert vicinity.frame.collect_schema() == Samples.near(
        5_000,
        stations,
        []
    ).collect_schema()


@mark.parametrize(
    ("changed", "differs"),
    [
        param({}, False, id="unchanged"),
        param(
            {
                "fingerprint": Fingerprint(
                    digests  = frozendict(part="other"),
                    manifest = "{}"
                )
            },
            True,
            id = "digests"
        ),
        param({"meters": 6_000}, True, id="meters"),
        param({"stations": Catalog.shipped().stations.head(3)}, True, id="stations")
    ]
)
def test_the_vicinity_is_versioned_by_its_digests_its_radius_and_its_gauges(
    changed : dict[str, object],
    differs : bool
):
    """
    Asserts that the version Hamilton computes for the samples near the
    gauges, which every step reading them is cached on, changes with the
    digest of a samples file, the radius, or the gauges, and only with them,
    so a step reads no result its inputs no longer give.
    """
    given = {
        "fingerprint" : Fingerprint(digests=frozendict(part="one"), manifest="{}"),
        "meters"      : 5_000,
        "paths"       : [],
        "stations"    : Catalog.shipped().stations,
        "table"       : Samples.over()
    }

    assert (
        hash_value(Vicinity(**given)) != hash_value(Vicinity(**given | changed))
    ) is differs
