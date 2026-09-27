"""
Pins the records a SWOT fetch reads and keeps, covering what a granule reads
out of the listing and which file of a pass the listing keeps, the search
a fetch sends and the box it draws around the gauges, which samples sit
within reach, what a fetch keeps of each pass and where, and the samples a
part holds.
"""

from collections.abc    import Callable, Iterator
from common.granules    import Archive, BAR_HARBOR, Search, around, listed, result, whole
from concurrent.futures import Executor, Future, ThreadPoolExecutor
from datetime           import UTC, datetime
from math               import pi
from numpy              import array, cos, datetime64, degrees, nan, radians
from pathlib            import Path
from polars             import DataFrame, col, lit, read_parquet, select
from polars.exceptions  import InvalidOperationError
from polars.testing     import assert_frame_equal
from pydantic           import ValidationError
from pytest             import MonkeyPatch, approx, fixture, mark, raises
from xarray             import open_dataset
from xarray.testing     import assert_identical

from tidemark.gauges.catalog  import Catalog
from tidemark.pipeline.config import PipelineConfig, Quality
from tidemark.storage.cache   import Store
from tidemark.swot.frames     import SampleSchema, TrackSchema
from tidemark.swot.schemas    import Granule, Listing, Position, Reach, Subset, Tally


class Held(Executor):
    """
    Stands in for the pool the cuts run on, holding every cut it is sent
    unstarted, as a pool whose every worker is busy does, and keeping each
    future it hands back in `waiting`.
    """

    def __init__(self):
        """
        Starts with no cut waiting.
        """
        self.waiting = []

    def submit(self, fn: Callable, /, *args: object, **kwargs: object) -> Future:
        """
        Holds the cut `fn` would run, handing back a future that stays
        pending until it is cancelled.
        """
        future = Future()
        self.waiting.append(future)

        return future


@fixture
def archive(monkeypatch: MonkeyPatch) -> Archive:
    """
    Points every download at a stand-in for PO.DAAC's archive, which a case
    sets to fail a file by naming it in `failing`.
    """
    stand_in = Archive()
    monkeypatch.setattr("tidemark.swot.schemas.download", stand_in)

    return stand_in


@fixture
def cores() -> Iterator[ThreadPoolExecutor]:
    """
    Runs the cuts and the reads a case sends on two threads, which serve the
    same calls a pool of processes does without starting any.
    """
    with ThreadPoolExecutor(2) as pool:
        yield pool


@fixture
def emptied(archive: Archive, granules: list[Granule], subset: Subset) -> Path:
    """
    Writes the part a fetch keeps of the first pass with its second line's
    instant filled with nothing, as the product fills a line carrying no
    measurement.
    """
    with open_dataset(landed(granules[0], subset), engine="h5netcdf") as kept:
        emptied = kept.load()

    emptied["time"].values[1] = datetime64("NaT", "ns")
    emptied.to_netcdf(subset.directory / "emptied.nc", engine="h5netcdf")

    return subset.directory / "emptied.nc"


@fixture
def granules() -> list[Granule]:
    """
    Lists three passes of one cycle as the listing reads them.
    """
    return listed(214, 242, 270)


@fixture
def subset(data: Store) -> Subset:
    """
    Builds the record of a fetch kept around the Bar Harbor gauge, creating
    its directory under the test's own data root.
    """
    record = around()
    record.prepare()

    return record


@fixture
def samples(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
) -> DataFrame:
    """
    Reads the samples within reach out of the part a fetch keeps of the
    first pass.
    """

    return subset.read(landed(granules[0], subset))


def landed(granule: Granule, subset: Subset) -> Path:
    """
    Downloads, cuts, and keeps one pass in turn, as `Subset.fetched` does
    for each pass across its pools, downloading into a `.partial` directory
    inside the fetch's own.

    Returns:
        The part, once it sits in the fetch's directory.
    """
    scratch = subset.directory / ".partial"
    scratch.mkdir(exist_ok=True)

    return subset.keep(granule, subset.cut(granule, subset.whole(granule, scratch)))


@fixture
def search(monkeypatch: MonkeyPatch) -> Search:
    """
    Points every search at a stand-in for `earthaccess.search_data`, which a
    case sets the results of through `found`.
    """
    stand_in = Search()
    monkeypatch.setattr("tidemark.swot.schemas.search_data", stand_in)

    return stand_in


@mark.parametrize(
    ("second", "bearing"),
    [((45.0, -68.0), 0.0), ((44.0, -67.0), 1.5647), ((43.0, -68.0), pi)]
)
def test_a_bearing_turns_clockwise_from_true_north(
    bearing : float,
    second  : tuple[float, float]
):
    """
    Asserts that a position due north of another bears 0 from it, one on the
    same parallel to the east a little under a quarter turn, since the great
    circle toward it leaves heading slightly north of east, and one due
    south half a turn.
    """
    assert Reach.bearing(Position(44.0, -68.0), Position(*second)) == approx(
        bearing,
        abs = 1e-4
    )


def test_a_degree_of_latitude_spans_the_radius_times_pi_over_180():
    """
    Asserts that the angle between two positions one degree of latitude
    apart on a meridian is one degree, whether the positions are arrays or
    polars columns, so a reach and a crossing measure distance alike.
    """
    first  = Position(array([44.0]), array([-68.0]))
    second = Position(array([45.0]), array([-68.0]))

    assert Reach.separation(first, second).tolist() == approx([pi / 180])
    assert select(
        Reach.separation(
            Position(lit(44.0), lit(-68.0)),
            Position(lit(45.0), lit(-68.0))
        )
    ).item() == approx(pi / 180)


def test_a_fetch_fills_a_directory_per_collection_and_file(data: Store):
    """
    Asserts that a fetch lands under the collection's directory in
    `data/swot/`, named for the file each pass is read from, with the table
    beside the parts.
    """
    record = around()

    assert record.directory == data.root / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"
    assert record.table == record.directory / "samples.parquet"


def test_a_fetch_keeps_every_variable_on_the_lines_within_reach(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the part a fetch keeps holds every variable of the whole
    pass on the two lines crossing the gauge, decodes to exactly the values
    the whole pass holds there, keeps each height stored as the product
    stores it, and lands under the pass's file name with the whole pass
    removed.
    """
    part     = landed(granules[0], subset)
    original = whole(subset.directory / "original.nc")

    with (
        open_dataset(part, engine="h5netcdf") as kept,
        open_dataset(original, engine="h5netcdf") as source,
        open_dataset(part, engine="h5netcdf", mask_and_scale=False) as stored
    ):
        assert kept.sizes["num_lines"] == 2
        assert_identical(kept, source.isel(num_lines=[1, 2]))
        assert stored["ssh_karin_2"].dtype == "int32"

    assert part == subset.directory / granules[0].name
    assert list((subset.directory / ".partial").iterdir()) == []


def test_a_flag_code_the_file_does_not_name_fails_the_read(subset: Subset):
    """
    Asserts that a flag holding a code its `flag_values` never declare fails
    the read rather than reading as empty, so a change to the flags the
    product publishes stops the fetch that meets it.
    """
    with open_dataset(
        whole(subset.directory / "pass.nc"),
        engine = "h5netcdf"
    ) as granule:
        drifted = granule.load()

    drifted["rain_flag"].values[:] = 7
    drifted.to_netcdf(subset.directory / "drifted.nc", engine="h5netcdf")

    with raises(InvalidOperationError, match="incomplete mapping"):
        subset.read(subset.directory / "drifted.nc")


def test_a_gauge_between_the_outermost_gauges_leaves_every_part_in_place(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a record naming one more gauge, no further out than the
    gauges already held, dumps the manifest the directory already holds, so
    preparing the directory for it keeps every part a fetch cut.
    """
    spanned = subset.model_copy(
        update = {"reach": Reach(gauges=((44.0, -68.5), (44.8, -67.8)), meters=50_000)}
    )
    spanned.prepare()
    part = landed(granules[0], spanned)

    grown = spanned.model_copy(
        update = {
            "reach": Reach(
                gauges = ((44.0, -68.5), (44.8, -67.8), BAR_HARBOR),
                meters = 50_000
            )
        }
    )
    grown.prepare()

    assert part.is_file()
    assert grown.passes == [part]


@mark.parametrize(
    ("part", "path"),
    [
        ("CRID", ("umm", "DataGranule", "Identifiers")),
        ("ProductCounter", ("umm", "DataGranule", "Identifiers")),
        ("RelatedUrls", ("umm", "RelatedUrls")),
        ("size", ("umm", "DataGranule", "ArchiveAndDistributionInformation"))
    ]
)
def test_a_granule_refuses_a_record_missing_what_it_reads(part: str, path: tuple):
    """
    Asserts that a UMM record carrying no CRID, no product counter, no
    download address over HTTPS, or no size for its NetCDF file is refused
    as a validation error at the list it was looked for in.
    """
    record = result()
    umm    = record["umm"]

    match part:
        case "RelatedUrls":
            umm["RelatedUrls"] = [
                entry for entry in umm["RelatedUrls"] if entry["Type"] != "GET DATA"
            ]
        case "size": umm["DataGranule"]["ArchiveAndDistributionInformation"].pop()
        case _:
            umm["DataGranule"]["Identifiers"] = [
                entry
                for entry in umm["DataGranule"]["Identifiers"]
                if part not in (entry["IdentifierType"], entry.get("IdentifierName"))
            ]

    with raises(ValidationError) as refused:
        Granule.model_validate(record)

    assert [error["loc"] for error in refused.value.errors()] == [path]


def test_a_gauge_past_the_outermost_gauges_empties_the_directory(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a record naming one more gauge north of every gauge already
    held widens the box, so preparing the directory for it removes every
    part cut for the narrower box.
    """
    landed(granules[0], subset)
    grown = subset.model_copy(
        update = {"reach": Reach(gauges=(BAR_HARBOR, (45.5, -68.2)), meters=50_000)}
    )
    grown.prepare()

    assert grown.passes == []


def test_a_granule_reads_its_pass_out_of_the_listing():
    """
    Asserts that a granule reads its cycle, pass, CRID, product counter,
    size, download address, and time span out of the UMM record the search
    returns, and names its file after the end of that address.
    """
    granule = Granule.model_validate(result(counter=2, crid="PID0"))

    assert (granule.cycle_number, granule.pass_number) == (29, 214)
    assert (granule.crid, granule.counter) == ("PID0", 2)
    assert granule.size == 33_811_537
    assert granule.url.startswith("https://archive.swot.podaac.earthdata.nasa.gov/")
    assert granule.name == granule.url.rsplit("/", 1)[-1]
    assert granule.name.endswith("_PID0_02.nc")
    assert granule.start == datetime(2025, 3, 12, 23, 14, tzinfo=UTC)
    assert granule.end > granule.start


def test_a_line_carrying_no_instant_is_left_out_of_the_track(
    emptied : Path,
    subset  : Subset
):
    """
    Asserts that a line whose instant the product filled with nothing is
    left out of a part's track, while the other line keeps its row.
    """
    assert subset.track(emptied)["latitude_nadir"].to_list() == approx([44.4])


def test_a_line_the_product_filled_with_nothing_is_left_out(
    emptied : Path,
    subset  : Subset
):
    """
    Asserts that the samples on a line within reach whose instant the
    product filled with nothing are left out of the table, since such a line
    carries no measurement, while the other line keeps its samples.
    """
    assert subset.read(emptied)["ssh_karin"].to_list() == [5.0, 6.0, 7.0]


def test_a_part_names_each_flag_and_bands_each_quality(samples: DataFrame):
    """
    Asserts that each flag declared through `flag_values` reads as its name
    and each quality flag keeps its integer beside the band it falls in, at
    the integers on either side of each band's edge.
    """
    assert samples["rain_flag"].to_list() == ["probable_rain"] * 3 + ["rain"] * 3
    assert samples["height_cor_xover_qual"].to_list() == ["suspect"] * 3 + ["bad"] * 3
    assert samples["ssh_karin_2_qual"].to_list() == [
        0, 1,
        2**30 - 1,
        2**30,
        2**31 - 1,
        2**31
    ]
    assert samples["ssh_karin_2_quality"].to_list() == [
        Quality.GOOD, Quality.SUSPECT, Quality.SUSPECT,
        Quality.DEGRADED, Quality.DEGRADED, Quality.BAD
    ]


def test_a_part_names_its_pass_and_ellipsoid_on_every_row(
    archive : Archive,
    subset  : Subset
):
    """
    Asserts that every row carries the pass's cycle, pass, and CRID and the
    ellipsoid the file names, and the instant of its own line in UTC.
    """
    (granule,) = listed(285, cycle_number=30)
    samples    = subset.read(landed(granule, subset))

    assert (
        samples.select("crid", "cycle_number", "pass_number")
               .unique()
               .rows()
    ) == [("PGD0", 30, 285)]
    assert samples["ellipsoid_semi_major_axis"].unique().to_list() == [6378137.0]
    assert samples["time"].dtype.time_zone == "UTC"
    assert samples["time"].dt.second().to_list() == [1] * 3 + [2] * 3


def test_a_part_reads_its_nadir_track_one_row_per_line(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the track of a part holds one row for each line the part
    kept, naming its pass, where the point beneath the satellite sat, and
    which way it flew, with the longitude read from -180 to 180 degrees and
    the instant in UTC.
    """
    track = subset.track(landed(granules[0], subset))

    assert track.columns == TrackSchema.columns()
    assert (
        track.select("cycle_number", "pass_number")
             .unique()
             .rows()
    ) == [(29, 214)]
    assert track["latitude_nadir"].to_list() == approx([44.4, 44.5])
    assert track["longitude_nadir"].to_list() == approx([-68.5, -68.5])
    assert track["velocity_heading"].to_list() == approx([17.0, 17.0])
    assert track["time"].dtype.time_zone == "UTC"
    assert track["time"].dt.second().to_list() == [1, 2]


def test_a_part_reads_only_the_samples_within_reach(samples: DataFrame):
    """
    Asserts that a read keeps the six samples within reach of the gauge,
    leaving out the pixel far to the east and the pixel carrying no position
    on the lines the part kept, and reads the longitudes from -180 to 180
    degrees.
    """
    assert samples["ssh_karin"].to_list() == [5.0, 6.0, 7.0, 10.0, 11.0, 12.0]
    assert samples["longitude"].to_list() == approx([-68.2, -68.1, -68.3] * 2)
    assert samples["latitude"].to_list() == approx([44.39] * 3 + [44.45] * 3)


def test_a_pass_with_no_sample_within_reach_is_kept_empty(
    archive  : Archive,
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a pass whose every sample lies beyond reach of every
    gauge is kept as a part holding no line, so a later fetch counts it as
    present, and that it reads as no sample at all.
    """
    record = around().model_copy(
        update = {"reach": Reach(gauges=((30.0, -80.0),), meters=50_000)}
    )
    record.prepare()
    part = landed(granules[0], record)

    with open_dataset(part, engine="h5netcdf") as kept:
        assert kept.sizes["num_lines"] == 0

    assert record.absent(Listing(granules[:1])) == []
    assert record.read(part).height == 0


def test_a_position_the_product_filled_with_nothing_is_not_within_reach(subset: Subset):
    """
    Asserts that a position carrying no latitude or no longitude is marked
    as outside every gauge's reach.
    """
    assert (
        subset.reach.near(array([nan, BAR_HARBOR[0]]), array([BAR_HARBOR[1], nan]))
              .tolist()
    ) == [
        False, False
    ]


def test_a_search_sends_the_box_around_the_gauges_and_the_file_it_reads(
    search : Search,
    subset : Subset
):
    """
    Asserts that the search sends the collection, its version, the box drawn
    around the gauges, and a granule name matching only the Expert file of
    each pass, under the keywords `earthaccess.search_data` reads.
    """
    search.found = [result()]

    assert [granule.pass_number for granule in Listing.searched(subset)] == [214]
    assert search.sent == {
        "bounding_box" : subset.reach.box,
        "granule_name" : "SWOT_L2_LR_SSH_Expert_*",
        "short_name"   : "SWOT_L2_LR_SSH_D",
        "version"      : "D"
    }


def test_a_tally_words_what_a_fetch_did(subset: Subset):
    """
    Asserts that a tally words its counts as the line the command prints and
    the passes that failed as the message beside it.
    """
    tally = Tally(
        downloaded = 2,
        empty      = 1,
        failed     = 1,
        kept       = 3,
        listed     = 6,
        reach      = subset.reach,
        samples    = 1234,
        table      = subset.table
    )

    assert tally.line == (
        "Listed 6 passes over the box around every gauge's 50 km reach, "
        "downloading 2 and keeping 3 from an earlier fetch, where 1 hold no "
        f"sample within reach, and wrote 1,234 samples to {subset.table}"
    )
    assert tally.shortfall == (
        "1 of the passes listed failed to download, and the next fetch downloads them "
        "again"
    )


@mark.parametrize(
    ("listed", "kept"),
    [
        ((("PID0", 1), ("PGD0", 1)), ("PGD0", 1)),
        ((("PID0", 1), ("PID0", 4), ("PID0", 2)), ("PID0", 4)),
        ((("PIC2", 3), ("PID0", 1)), ("PID0", 1)),
        ((("PIC2", 1), ("PIC0", 5)), ("PIC2", 1)),
        ((("PGC0", 2), ("PID0", 1)), ("PID0", 1))
    ],
    ids = [
        "reprocessed over forward", "highest counter", "later major version",
        "later minor version", "major version before reprocessing"
    ]
)
def test_the_listing_keeps_the_file_to_read_for_each_pass(
    kept   : tuple[str, int],
    listed : tuple[tuple[str, int], ...],
    search : Search,
    subset : Subset
):
    """
    Asserts that of the files Earthdata lists for one cycle and pass, the
    listing keeps the one of the latest major version, then the reprocessed
    one, then the one of the latest minor version, and then the one with the
    highest product counter.
    """
    search.found = [result(counter=counter, crid=crid) for crid, counter in listed]
    (granule,)   = Listing.searched(subset)

    assert (granule.crid, granule.counter) == kept


def test_every_pass_lands_even_when_one_cut_fails(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a cut failing on a whole pass no NetCDF reader opens is
    handed back beside its pass, as a failed download is, while every other
    pass still lands.
    """
    archive.broken = {granules[1].name}
    outcomes       = dict(subset.fetched(cores, granules, threads=2))

    assert outcomes[granules[0]] is None
    assert isinstance(outcomes[granules[1]], OSError)
    assert subset.absent(Listing(granules)) == [granules[1]]


def test_every_pass_lands_even_when_one_download_fails(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a failed download is handed back beside its pass while
    every other pass still lands, on several threads at once, and that the
    directory the whole passes were downloaded into is removed afterwards.
    """
    archive.failing = {granules[1].name}
    outcomes        = dict(subset.fetched(cores, granules, threads=2))

    assert sorted(archive.asked) == sorted(granule.name for granule in granules)
    assert outcomes[granules[0]] is None
    assert isinstance(outcomes[granules[1]], ConnectionError)
    assert subset.absent(Listing(granules)) == [granules[1]]
    assert not (subset.directory / ".partial").exists()


@mark.parametrize(
    ("north_km", "east_km", "within"),
    [
        (0, 0, True),
        (49, 0, True),
        (51, 0, False),
        (0, -49, True),
        (0, 51, False),
        (30, 30, True),
        (40, 40, False)
    ]
)
def test_the_samples_within_reach_are_marked(
    east_km  : float,
    north_km : float,
    subset   : Subset,
    within   : bool
):
    """
    Asserts that a position a kilometer inside the reach of the gauge is
    marked, that one a kilometer beyond it is not, that a position on the
    diagonal inside the box but beyond the reach is not either, and that a
    longitude written from 0 to 360 degrees reads the same as from -180 to
    180.
    """
    latitude  = BAR_HARBOR[0] + degrees(north_km * 1000 / Reach.RADIUS)
    longitude = BAR_HARBOR[1] + degrees(east_km * 1000 / Reach.RADIUS) / cos(
        radians(latitude)
    )

    assert subset.reach.near(array([latitude]), array([longitude])).tolist() == [within]
    assert subset.reach.near(array([latitude]), array([longitude + 360])).tolist() == [within]


def test_stopping_a_fetch_partway_cancels_every_cut_not_yet_started(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that closing a fetch while its cuts still wait cancels each of
    them, keeps no part of their passes, and removes the directory the whole
    passes were downloaded into.
    """
    held            = Held()
    archive.failing = {granules[-1].name}
    fetching        = subset.fetched(held, granules, threads=1)
    granule, error  = next(fetching)
    fetching.close()

    assert granule == granules[-1]
    assert isinstance(error, ConnectionError)
    assert held.waiting
    assert all(future.cancelled() for future in held.waiting)
    assert subset.passes == []
    assert not (subset.directory / ".partial").exists()


@mark.network
def test_earthdata_lists_one_file_for_each_pass_within_reach_of_a_gauge(data: Store):
    """
    Asserts that the live listing over every gauge in the station catalog
    names each cycle and pass once, and holds the reprocessed file of the
    pass over Portland on 4 March 2025.
    """
    listing = Listing.searched(Subset.over(Catalog.shipped(), PipelineConfig()))
    passes  = [(granule.cycle_number, granule.pass_number) for granule in listing]

    assert len(passes) == len(set(passes))
    assert ("PGD0", 29, 214) in {
        (granule.crid, granule.cycle_number, granule.pass_number) for granule in listing
    }


def test_the_box_holds_every_point_within_reach_of_a_gauge(subset: Subset):
    """
    Asserts that the box reaches the reach north and south of the gauge,
    and further east and west, since a degree of longitude spans less than a
    degree of latitude away from the equator.
    """
    box     = subset.reach.box
    widened = degrees(50_000 / Reach.RADIUS)

    assert box.north - BAR_HARBOR[0] == approx(widened)
    assert BAR_HARBOR[0] - box.south == approx(widened)
    assert box.east - BAR_HARBOR[1] > widened
    assert BAR_HARBOR[1] - box.west == approx(box.east - BAR_HARBOR[1])


def test_the_box_widens_at_the_gauge_furthest_from_the_equator():
    """
    Asserts that a point 49 km due east of the northernmost gauge stays
    within reach, which holds only because the box widens each longitude
    edge at the latitude where a degree of longitude is shortest.
    """
    reach     = Reach(gauges=((43.0, -70.0), (45.0, -67.0)), meters=50_000)
    longitude = -67.0 + degrees(49_000 / Reach.RADIUS) / cos(radians(45.0))

    assert reach.box.east > longitude
    assert reach.near(array([45.0]), array([longitude])).tolist() == [True]


def test_the_listing_keeps_passes_in_the_order_they_were_measured(
    search : Search,
    subset : Subset
):
    """
    Asserts that the listing orders its passes by the instant each starts,
    whatever order Earthdata lists them in.
    """
    search.found = [result(pass_number=number) for number in (270, 214, 242)]

    assert [granule.pass_number for granule in Listing.searched(subset)] == [
        214, 242, 270
    ]


def test_the_parts_a_listing_no_longer_names_are_pruned(
    archive : Archive,
    search  : Search,
    subset  : Subset
):
    """
    Asserts that once the archive makes a newer file of a pass, the part of
    the older one is removed, so the table never reads the pass twice.
    """
    (older,) = Listing.model_validate([result(counter=1)])
    landed(older, subset)
    search.found = [result(counter=1), result(counter=2)]
    newer        = Listing.searched(subset)

    assert subset.prune(newer) == 1
    assert subset.passes == []
    assert subset.absent(newer) == list(newer)


@mark.parametrize(("meters", "distance"), [(50_000, "50 km"), (2_500, "2.5 km")])
def test_a_reach_names_its_distance_in_kilometers(meters: int, distance: str):
    """
    Asserts that a reach names its distance in kilometers, keeping a
    fraction only where the distance carries one.
    """
    assert Reach(gauges=(BAR_HARBOR,), meters=meters).over == (
        f"over the box around every gauge's {distance} reach"
    )


def test_the_record_of_a_fetch_names_the_box_rather_than_each_gauge(subset: Subset):
    """
    Asserts that the record a fetch writes as its manifest carries the box
    and the distance, and no gauge's position.
    """
    assert subset.model_dump()["reach"] == {"box": subset.reach.box, "meters": 50_000}


def test_the_samples_table_holds_every_pass_the_directory_holds(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the table written beside the parts holds each pass's
    samples in the order of the files, in the columns `SampleSchema`
    declares, and reads back as written.
    """

    for granule in reversed(granules[:2]):
        landed(granule, subset)

    written = subset.write(cores)

    assert written.columns == SampleSchema.columns()
    assert written["pass_number"].unique(maintain_order=True).to_list() == [214, 242]
    assert written.height == 12
    assert written.filter(col("ssh_karin_2_quality") == Quality.BAD).height == 2
    assert_frame_equal(read_parquet(subset.table), written)


def test_the_tracks_hold_every_part_the_directory_holds(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the tracks table holds the lines of every part in the
    fetch's directory, in the columns `TrackSchema` declares.
    """
    for granule in granules[:2]:
        landed(granule, subset)

    tracks = subset.tracks(cores)

    assert tracks.columns == TrackSchema.columns()
    assert tracks.height == 4
    assert sorted(tracks["pass_number"].unique().to_list()) == [214, 242]


def test_the_tracks_of_a_directory_holding_no_part_hold_no_line(
    cores  : ThreadPoolExecutor,
    subset : Subset
):
    """
    Asserts that a directory holding no part yields a tracks table with no
    row in the columns and types `TrackSchema` declares, rather than failing
    on nothing to join.
    """
    tracks = subset.tracks(cores)

    assert tracks.is_empty()
    assert tracks.schema == TrackSchema.empty().schema
