"""
Pins the records a SWOT fetch reads and keeps, covering what a granule reads
out of the listing and which file of a pass the listing keeps, the search a
fetch sends and the box it draws around the gauges, which samples sit within
reach, what a fetch asks PO.DAAC's OPeNDAP service for and what it keeps of
each pass and where, and the samples a part holds.
"""

from collections.abc     import Callable, Mapping
from common.granules     import Archive, BAR_HARBOR, OPENDAP, Search, Service, around, fetched, kin, listed, parted
from common.granules     import result, whole
from common.interpreters import started
from common.releases     import Releasing, tarred
from common.services     import Answering, refusal, reply
from concurrent.futures  import Executor, Future, ThreadPoolExecutor
from datetime            import UTC, datetime
from earthaccess         import Auth
from numpy               import arange, array, clip, cos, datetime64, degrees, full, meshgrid, nan, ndarray, pi, radians
from numpy.random        import default_rng
from numpy.testing       import assert_array_equal
from operator            import itemgetter
from pathlib             import Path
from polars              import DataFrame, col
from polars.exceptions   import InvalidOperationError
from polars.testing      import assert_frame_equal
from pydantic            import ValidationError
from pytest              import FixtureRequest, MonkeyPatch, Subtests, approx, fixture, mark, param, raises
from requests            import HTTPError
from threading           import Event, current_thread, get_ident, main_thread
from time_machine        import TimeMachineFixture
from unittest.mock       import Mock, call
from xarray              import DataTree, concat, open_dataset, open_datatree
from xarray.testing      import assert_identical

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, PipelineConfig, Quality, Variant
from tidemark.site.identity.terminal   import Item
from tidemark.sources.services.schemas import Fetched
from tidemark.sources.storage.oci      import OciPuller
from tidemark.sources.storage.releases import Pack, Release, Seeded
from tidemark.sources.storage.store    import Evidence, Fingerprint, Replacement, Replacements, Store
from tidemark.sources.swot             import schemas
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.exceptions  import Unattributed, Unserved
from tidemark.sources.swot.frames      import Held, Orbit, SampleSchema, TrackSchema
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Granule, Listing, OpendapPass, Parts, Reach, Subset, Tally, Window

pytestmark = mark.reads("src/tidemark")


class Stalled(Executor):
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
def emptied(archive: Archive, granules: list[Granule], subset: Subset) -> Path:
    """
    Writes the part a fetch keeps of the first pass with its second line's
    instant filled with nothing, as the product fills a line carrying no
    measurement.
    """
    with open_dataset(parted(granules[0], subset), engine="netcdf4") as kept:
        emptied = kept.load()

    emptied["time"].values[1] = datetime64("NaT", "ns")
    emptied.to_netcdf(subset.directory / "emptied.nc", engine="netcdf4")

    return subset.directory / "emptied.nc"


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

    return subset.read(parted(granules[0], subset))


def holding(granule: Granule, subset: Subset):
    """
    Readies the fetch's directory for this manifest, holding the part of
    `granule`.
    """
    subset.prepare()
    (subset.directory / granule.name).write_bytes(b"part")


def manifestless(granule: Granule, subset: Subset):
    """
    Readies the fetch's directory empty, holding no `manifest.json` and no
    part of `granule`.
    """
    subset.directory.mkdir(parents=True)


@fixture
def track() -> list[Granule]:
    """
    Lists two cycles of pass 214 as the OPeNDAP service serves them, which
    fall on one track.
    """
    return [*listed(214, served=True), *listed(214, cycle_number=30, served=True)]


def recording(granule: Granule, subset: Subset):
    """
    Readies the fetch's directory recording another fetch, holding no part
    of `granule`.
    """
    subset.directory.mkdir(parents=True)
    Store.manifest(subset.directory).write_text("{}")


@fixture
def search(monkeypatch: MonkeyPatch) -> Search:
    """
    Points every search at a stand-in for `earthaccess.search_data`, which a
    case sets the results of through `found`.
    """
    stand_in = Search()
    monkeypatch.setattr(schemas, "search_data", stand_in)

    return stand_in


@mark.usefixtures("archive")
def test_a_cut_keeps_the_window_the_reach_finds(
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset
):
    """
    Asserts that the cut keeps the lines and the pixels `Reach.windowed`
    finds, the window the constraint to the OPeNDAP service names, so a
    whole download and a response keep the same samples.
    """
    monkeypatch.setattr(
        Reach,
        "windowed",
        lambda self, *positions, **given: Window(range(0, 3), {"": range(0, 2)})
    )

    with open_dataset(parted(granules[0], subset), engine="netcdf4") as kept:
        assert dict(kept.sizes) == {"num_lines": 3, "num_pixels": 2}


@mark.parametrize("variant", [Variant.EXPERT, Variant.UNSMOOTHED])
def test_a_cut_compresses_every_variable_holding_numbers(
    subset  : Subset,
    variant : Variant
):
    """
    Asserts that a cut part keeps every variable holding numbers in each of
    its groups compressed as `Parts.encoded` sets out, with deflate at level
    4 and the byte shuffle, as the product's own files are.
    """
    kept    = subset.beside(variant)
    granule = listed(214, variant=variant)[0]
    kept.prepare()
    part = kept.cut(granule, whole(kept.directory / granule.name, variant=variant))

    with Parts.opened(part) as stored:
        held = {
            itemgetter("zlib", "complevel", "shuffle")(variable.filters())
            for variable in [
                *group.variables.values() for group in (stored, *stored.groups.values())
            ]
            if variable.dtype.kind in "fiu"
        }

    assert held == {(True, 4, True)}


def stem(granule: Granule) -> str:
    """
    Reads the stem a request to the OPeNDAP service names `granule` by.
    """
    return granule.opendap.rsplit("/", 1)[-1]


def taken() -> bool:
    """
    Reports whether another thread finds `Parts.lock` held, that thread
    releasing the lock again wherever it takes it.
    """
    def probed() -> bool:
        """
        Takes and releases the lock where nothing holds it.
        """
        if Parts.lock.acquire(blocking=False):
            Parts.lock.release()
            return False

        return True

    with ThreadPoolExecutor(1) as other:
        return other.submit(probed).result()


@mark.usefixtures("archive", "service")
def test_a_directory_holding_parts_of_both_kinds_reads_the_same_samples(
    cores  : ThreadPoolExecutor,
    subset : Subset
):
    """
    Asserts that a directory holding one part cut from a whole pass and one
    the OPeNDAP service wrote reads the same samples as one holding two cut
    parts, so a directory an earlier fetch filled reads unchanged.
    """
    first, second = listed(214, 242, served=True)

    cut, served = (parted(granule, subset) for granule in (first, second))
    tables      = [subset.read(cut).vstack(subset.read(served))]
    served.unlink()
    dict(fetched(cores, subset, [second], threads=1))
    tables.append(subset.read(cut).vstack(subset.read(served)))

    assert_frame_equal(*tables)


def test_a_cut_crossing_the_box_with_no_pixel_within_reach_keeps_its_lines_alone(
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset
):
    """
    Asserts that a whole pass whose lines cross the box while none of its
    pixels sits within reach is cut to those lines holding no pixel, which
    reads as no sample beside the nadir track of each line, on a pass ten
    times as long as the stand-in, holding a long run of lines beside no
    pixel.
    """
    with open_dataset(
        whole(subset.directory / "original.nc"),
        decode_times   = False,
        engine         = "netcdf4",
        mask_and_scale = False
    ) as stored:
        concat([stored.load()] * 10, dim="num_lines").to_netcdf(
            subset.directory / granules[0].name,
            engine = "netcdf4"
        )

    monkeypatch.setattr(
        Reach,
        "windowed",
        lambda self, *positions, **given: Window(range(1, 39), {"": range(0)})
    )
    part = subset.cut(granules[0], subset.directory / granules[0].name)

    with open_dataset(part, engine="netcdf4") as kept:
        assert dict(kept.sizes) == {"num_lines": 38, "num_pixels": 0}

    assert (subset.read(part).height, subset.track(part).height) == (0, 38)


def test_a_directory_holds_each_part_by_its_cycle_and_its_pass(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the parts a directory holds under its manifest are read by
    the cycle and the pass their names carry, and that a directory recording
    another fetch holds none, since preparing it empties it.
    """
    holding(granules[0], subset)

    assert subset.holding == {(29, 214): subset.directory / granules[0].name}
    assert subset.model_copy(
        update = {"reach": subset.reach.widened(1000)}
    ).holding == {}


def test_a_fetch_empties_what_a_stopped_fetch_left_in_its_partial_directory(
    subset: Subset
):
    """
    Asserts that a fetch opens its `.partial` directory empty, so a file a
    fetch that stopped left there never stands in for a pass, and that the
    directory is gone once the fetch ends.
    """
    left = subset.directory / ".partial" / "stray.nc"
    left.parent.mkdir(parents=True)
    left.write_bytes(b"left by a fetch that stopped")

    with subset.partial() as scratch:
        assert list(scratch.iterdir()) == []

    assert not scratch.exists()


@mark.parametrize(
    ("named", "files"),
    [
        param(Variant.EXPERT, [Variant.EXPERT, Variant.UNSMOOTHED], id="expert"),
        param(Variant.BASIC, [Variant.BASIC, Variant.UNSMOOTHED], id="basic"),
        param(Variant.UNSMOOTHED, [Variant.UNSMOOTHED], id="unsmoothed")
    ]
)
def test_a_level_2_fetch_keeps_the_named_file_and_then_the_unsmoothed_one(
    files : list[Variant],
    named : Variant
):
    """
    Asserts the fetches a Level 2 fetch runs read the file the settings
    name and then the Unsmoothed file, once each where the settings name the
    Unsmoothed file itself.
    """
    kept = Subset.kept(PipelineConfig(collection_variant=named))

    assert [subset.variant for subset in kept] == files


@mark.parametrize(
    ("part", "path"),
    [
        param("CRID", ("umm", "DataGranule", "Identifiers"), id="crid"),
        param(
            "ProductCounter",
            ("umm", "DataGranule", "Identifiers"),
            id = "product-counter"
        ),
        param("RelatedUrls", ("umm", "RelatedUrls"), id="related-urls")
    ]
)
def test_a_granule_refuses_a_record_missing_what_it_reads(part: str, path: tuple):
    """
    Asserts that a UMM record carrying no CRID, no product counter, or no
    download address over HTTPS is refused as a validation error at the list
    it was looked for in.
    """
    record = result()
    umm    = record["umm"]

    match part:
        case "RelatedUrls":
            umm["RelatedUrls"] = [
                entry for entry in umm["RelatedUrls"] if entry["Type"] != "GET DATA"
            ]
        case _:
            umm["DataGranule"]["Identifiers"] = [
                entry
                for entry in umm["DataGranule"]["Identifiers"]
                if part not in (entry["IdentifierType"], entry.get("IdentifierName"))
            ]

    with raises(ValidationError) as refused:
        Granule.model_validate(record)

    assert [error["loc"] for error in refused.value.errors()] == [path]


@mark.usefixtures("archive")
def test_a_fetch_keeps_the_variables_its_tables_read_on_the_window_within_reach(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the part a fetch keeps holds the variables the samples and
    the tracks read, leaving out one neither does, on the two lines crossing
    the gauge and the three pixels within reach of it, decodes to exactly
    the values the whole pass holds there, keeps each height stored as the
    product stores it, and lands under the pass's file name with the whole
    pass removed.
    """
    part     = parted(granules[0], subset)
    original = whole(subset.directory / "original.nc")

    with (
        open_dataset(part, engine="netcdf4") as kept,
        open_dataset(original, engine="netcdf4") as source,
        open_dataset(part, engine="netcdf4", mask_and_scale=False) as stored
    ):
        assert dict(kept.sizes) == {"num_lines": 2, "num_pixels": 3}
        assert_identical(
            kept,
            source.drop_vars("sig0_karin").isel(num_lines=[1, 2], num_pixels=[0, 1, 2])
        )
        assert stored["ssh_karin_2"].dtype == "int32"

    assert part == subset.directory / granules[0].name
    assert list((subset.directory / ".partial").iterdir()) == []


@mark.parametrize(
    ("fetch", "directory"),
    [
        param(around, "l2/expert", id="Level 2 Expert"),
        param(
            lambda: around().beside(Variant.UNSMOOTHED),
            "l2/unsmoothed",
            id = "Level 2 Unsmoothed"
        ),
        param(
            lambda: AvisoSubset(reach=around().reach),
            "l3/unsmoothed",
            id = "Level 3 Unsmoothed"
        )
    ]
)
def test_a_fetch_fills_a_directory_named_for_its_level_and_its_file(
    data      : Store,
    directory : str,
    fetch     : Callable[[], Parts]
):
    """
    Asserts that a fetch lands in `data/swot/` beneath a directory named
    for its level and one for its file, whereas its manifest names the
    collection.
    """
    assert fetch().directory == data.root / "swot" / directory


@mark.parametrize(
    ("fetch", "variables"),
    [
        param(
            around,
            [
                "ancillary_surface_classification_flag", "cross_track_distance", "dac",
                "distance_to_coast", "dynamic_ice_flag", "height_cor_xover",
                "height_cor_xover_qual", "internal_tide_hret", "latitude",
                "latitude_nadir", "load_tide_fes", "longitude",
                "longitude_nadir", "mean_sea_surface_cnescls", "ocean_tide_fes",
                "ocean_tide_non_eq", "pole_tide", "rain_flag",
                "solid_earth_tide", "ssh_karin", "ssh_karin_2",
                "ssh_karin_2_qual", "ssh_karin_qual", "ssh_karin_uncert",
                "swh_karin", "swh_karin_qual",
                "time", "velocity_heading"
            ],
            id = "Level 2 Expert"
        ),
        param(
            lambda: around().beside(Variant.UNSMOOTHED),
            [
                "ancillary_surface_classification_flag", "cross_track_distance",
                "height_cor_xover", "height_cor_xover_qual",
                "latitude", "latitude_nadir",
                "longitude", "longitude_nadir",
                "ssh_karin", "ssh_karin_2",
                "ssh_karin_2_qual", "ssh_karin_qual",
                "ssh_karin_uncert", "ssha_karin_2",
                "ssha_karin_2_qual", "time",
                "velocity_heading"
            ],
            id = "Level 2 Unsmoothed"
        ),
        param(
            lambda: AvisoSubset(reach=around().reach),
            [
                "calibration", "cross_track_distance", "dac", "internal_tide",
                "latitude", "longitude", "mss", "ocean_tide",
                "quality_flag", "ssha_unedited", "ssha_unfiltered", "time"
            ],
            id = "Level 3 Unsmoothed"
        )
    ]
)
def test_each_fetch_keeps_the_variables_every_part_a_clone_or_release_holds(
    fetch     : Callable[[], Parts],
    variables : list[str]
):
    """
    Asserts that each fetch's manifest names the variables every part kept
    and every release's tar holds, the ones the samples table leaves out
    among them, so neither a clone's directory nor a tar falls out of date.
    """
    assert fetch().variables == variables


@mark.usefixtures("archive")
def test_a_gauge_between_the_outermost_gauges_leaves_every_part_in_place(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a fetch naming one more gauge, no further out than the
    gauges already held, dumps the manifest the directory already holds, so
    preparing the directory for it keeps every part a fetch cut.
    """
    spanned = subset.model_copy(
        update = {"reach": Reach(gauges=((44.0, -68.5), (44.8, -67.8)), meters=50_000)}
    )
    spanned.prepare()
    part = parted(granules[0], spanned)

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


@mark.usefixtures("archive")
def test_a_gauge_past_the_outermost_gauges_empties_the_directory(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a fetch naming one more gauge north of every gauge already
    held widens the box, so preparing the directory for it removes every
    part cut for the narrower box.
    """
    parted(granules[0], subset)
    grown = subset.model_copy(
        update = {"reach": Reach(gauges=(BAR_HARBOR, (45.5, -68.2)), meters=50_000)}
    )
    grown.prepare()

    assert grown.passes == []


@mark.parametrize(
    ("threads", "width"),
    [(5, 5), (None, 6), (9, 6)],
    ids = ["as many as given", "one for each pass", "no more than the passes"]
)
def test_a_fetch_sends_its_requests_on_a_pool_as_wide_as_it_is_given(
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    pools       : Mock,
    subset      : Subset,
    threads     : int | None,
    width       : int
):
    """
    Asserts that a fetch sends its requests through the pool `Fetched.pool`
    opens for the number of requests it is given, or one for each pass where
    it is given none, and never for more requests than passes, before it
    requests any pass.
    """
    monkeypatch.setattr(Subset, "submitted", lambda self, *given: {})
    dict(fetched(cores, subset, listed(*range(201, 207)), threads=threads))

    assert pools.call_args_list == [call(width)]


def test_a_flag_code_the_file_does_not_name_fails_the_read(subset: Subset):
    """
    Asserts that a flag holding a code its `flag_values` never declare fails
    the read rather than reading as empty, so a change to the flags the
    product publishes stops the fetch that meets it, even where the code
    lies past the flag's `valid_max`, which a read masking values outside
    the valid range would take as missing.
    """
    flag = "ancillary_surface_classification_flag"

    with open_dataset(
        whole(subset.directory / "pass.nc"),
        engine = "netcdf4"
    ) as granule:
        drifted = granule.load()

    drifted[flag].values[:]          = 9
    drifted[flag].attrs["valid_max"] = drifted[flag].dtype.type(6)
    drifted.to_netcdf(subset.directory / "drifted.nc", engine="netcdf4")

    with raises(InvalidOperationError, match="incomplete mapping"):
        subset.read(subset.directory / "drifted.nc")


@mark.parametrize(
    "written",
    ["2025-03-04T01:14:00.000000", "2025-03-04T01:14:00.000000Z"]
)
@mark.usefixtures("archive")
def test_a_part_reads_the_instant_its_pass_began_with_or_without_a_zone(
    granules : list[Granule],
    subset   : Subset,
    written  : str
):
    """
    Asserts that the instant a pass began reads as the same instant in UTC
    on every line, whether the granule writes it bare or closed on a `Z`,
    the two forms the product writes it in.
    """
    with open_dataset(parted(granules[0], subset), engine="netcdf4") as kept:
        rewritten = kept.load()

    rewritten.attrs["time_coverage_start"] = written
    rewritten.to_netcdf(subset.directory / "rewritten.nc", engine="netcdf4")

    assert subset.track(subset.directory / "rewritten.nc")[
        "time_coverage_start"
    ].to_list() == [datetime(2025, 3, 4, 1, 14, tzinfo=UTC)] * 2


@mark.parametrize(
    ("failing", "landed"),
    [((0,), [False, True, True]), ((0, 1), [False, False, True])],
    ids = ["the lookup moves on", "every lookup fails"]
)
def test_a_lookup_that_fails_moves_on_to_the_next_pass_on_its_track(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    failing  : tuple[int, ...],
    landed   : list[bool],
    service  : Service,
    subset   : Subset,
    subtests : Subtests,
    track    : list[Granule]
):
    """
    Asserts that a lookup of a track's lines failing on something other than
    a 404 moves on to the next pass on the track, leaving to the next fetch
    only the passes whose own requests fail, or every pass on the track
    where each lookup fails, while a pass on another track still lands.
    """
    (other,)        = listed(242, served=True)
    service.failing = {stem(track[index]) for index in failing}
    outcomes        = dict(fetched(cores, subset, [*track, other], threads=3))

    assert [outcomes[granule] is None for granule in [*track, other]] == landed

    for granule, outcome in outcomes.items():
        if outcome is not None:
            with subtests.test(granule=str(granule)):
                assert isinstance(outcome, ConnectionError)

    assert archive.asked == []


def test_a_granule_reads_its_pass_out_of_the_listing():
    """
    Asserts that a granule reads its cycle, pass, CRID, product counter,
    download address, and time span out of the UMM record the search
    returns, and names its file after the end of that address.
    """
    granule = Granule.model_validate(result(counter=2, crid="PID0"))

    assert (granule.cycle_number, granule.pass_number) == (29, 214)
    assert (granule.crid, granule.counter) == ("PID0", 2)
    assert granule.url.startswith("https://archive.swot.podaac.earthdata.nasa.gov/")
    assert granule.name == granule.url.rsplit("/", 1)[-1]
    assert granule.name.endswith("_PID0_02.nc")
    assert granule.start == datetime(2025, 3, 12, 23, 14, tzinfo=UTC)
    assert granule.end > granule.start


@mark.parametrize(
    ("name", "masked", "flag", "kept"),
    [
        param(
            "height_cor_xover",
            "height_cor_xover_qual",
            0,
            True,
            id = "crossover-good"
        ),
        param(
            "height_cor_xover",
            "height_cor_xover_qual",
            1,
            False,
            id = "crossover-suspect"
        ),
        param(
            "height_cor_xover",
            "height_cor_xover_qual",
            2,
            False,
            id = "crossover-bad"
        ),
        param(
            "ocean_tide_fes",
            "ancillary_surface_classification_flag",
            0,
            True,
            id = "tide-open-ocean"
        ),
        param(
            "ocean_tide_fes",
            "ancillary_surface_classification_flag",
            1,
            False,
            id = "tide-land"
        ),
        param(
            "ocean_tide_fes",
            "ancillary_surface_classification_flag",
            2,
            False,
            id = "tide-continental-water"
        ),
        param(
            "ocean_tide_fes",
            "ancillary_surface_classification_flag",
            5,
            True,
            id = "tide-floating-ice"
        ),
        param("swh_karin", "swh_karin_qual", 0, True, id="waves-good"),
        param("swh_karin", "swh_karin_qual", 1, False, id="waves-suspect")
    ]
)
def test_a_read_keeps_a_masked_column_only_where_its_flag_admits_it(
    subset : Subset,
    flag   : int,
    kept   : bool,
    masked : str,
    name   : str
):
    """
    Asserts that `SampleSchema.masks` pairs each masked column with its
    flag, and that a read of the Expert file keeps the column where the flag
    reads a value it admits and leaves it empty where the flag reads any
    other, the crossover correction and the wave height where it reads good
    and the ocean tide where it reads a surface JPL D-56407 computes the
    ocean's terms over (§4.3.5).
    """
    with open_dataset(
        whole(subset.directory / "pass.nc"),
        engine = "netcdf4"
    ) as granule:
        flagged = granule.load()

    flagged[name].values[:]   = 2.5
    flagged[masked].values[:] = flag
    flagged.to_netcdf(subset.directory / "flagged.nc", engine="netcdf4")

    assert SampleSchema.masks(Level.L2, *Held)[name] == masked
    assert set(subset.read(subset.directory / "flagged.nc")[name]) == {
        2.5 if kept else None
    }


@mark.usefixtures("archive")
def test_a_part_names_its_pass_its_level_and_its_file_on_every_row(subset: Subset):
    """
    Asserts that every row carries the pass's cycle, pass, and CRID, the
    fetch's level and file, and the instant of its own line in UTC.
    """
    (granule,) = listed(285, cycle_number=30)
    samples    = subset.read(parted(granule, subset))

    assert (
        samples.select("crid", "cycle_number", "pass_number", "level", "file")
               .unique()
               .rows()
    ) == [("PGD0", 30, 285, Level.L2, Variant.EXPERT)]
    assert samples["time"].dtype.time_zone == "UTC"
    assert samples["time"].dt.second().to_list() == [1] * 3 + [2] * 3


@mark.usefixtures("archive")
def test_a_part_reads_its_nadir_track_one_row_per_line(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the track of a part holds one row for each line the part
    kept, naming its pass, where the point beneath the satellite sat, and
    which way it flew, with the longitude read from -180 to 180 degrees and
    the instant in UTC.
    """
    track = subset.track(parted(granules[0], subset))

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
    for entry in search.found:
        (subset.directory / Granule.model_validate(entry).name).touch()
    assert subset.holding == {
        (granule.cycle_number, granule.pass_number): subset.directory / granule.name
    }


def test_a_grouped_pass_slices_each_group_ahead_of_its_variables(
    answering : Answering,
    tmp_path  : Path
):
    """
    Asserts that the DMR of a pass holding its variables in groups names
    each variable and each dimension by its path, and that a request for its
    window slices the `num_lines` and the `num_pixels` of each group before
    naming any variable, as the service accepts, naming only the variables
    asked for, while a request for its positions reads the lines and the
    pixels of each group it is given, each from its first to its last.
    """
    answering(
        OpendapPass,
        reply(
            content = (
                b'<Dataset xmlns="http://xml.opendap.org/ns/DAP/4.0#" name="pass">'
                b'<Group name="left"><Dimension name="num_lines" size="82989"/>'
                b'<Dimension name="num_pixels" size="240"/><Int32 name="latitude"/>'
                b'<Int32 name="longitude"/></Group>'
                b'<Group name="right"><Dimension name="num_lines" size="82989"/>'
                b'<Dimension name="num_pixels" size="240"/><Int32 name="latitude"/>'
                b'<Int32 name="longitude"/></Group>'
                b'<Attribute name="crid" type="String"><Value>PID0</Value></Attribute>'
                b"</Dataset>"
            )
        ),
        reply(content=b"the positions")
    )
    described = OpendapPass.described(f"{OPENDAP}/pass")

    assert described.variables == (
        "/left/latitude", "/left/longitude", "/right/latitude", "/right/longitude"
    )
    assert described.constraint(
        ["latitude"],
        Window(range(3, 6), {"/left": range(10, 20), "/right": range(0, 5)})
    ) == (
        "/left/num_lines=[3:5];/left/num_pixels=[10:19];/right/num_lines=[3:5];"
        "/right/num_pixels=[0:4];/left/latitude;/right/latitude"
    )

    described.located(
        range(16, 82989, 8),
        {"/left": range(120, 121), "/right": range(0, 240, 8)},
        path = tmp_path / "positions.nc"
    )

    assert answering.calls(OpendapPass)[-1]["params"]["dap4.ce"] == (
        "/left/latitude[16:8:82984][120:1:120];/left/longitude[16:8:82984][120:1:120];"
        "/right/latitude[16:8:82984][0:8:232];/right/longitude[16:8:82984][0:8:232]"
    )


def test_a_line_carrying_no_instant_is_left_out_of_the_track(
    emptied : Path,
    subset  : Subset
):
    """
    Asserts that a line whose instant the product filled with nothing is
    left out of a part's track, while the other line keeps its row.
    """
    assert subset.track(emptied)["latitude_nadir"].to_list() == approx([44.4])


@mark.parametrize(
    ("kilometers", "azimuth", "within"),
    [
        (0, 0, True),
        (49, 0, True),
        (51, 0, False),
        (49, 270, True),
        (51, 90, False),
        (42, 45, True),
        (56, 45, False)
    ]
)
def test_the_samples_within_reach_are_marked(
    azimuth    : float,
    kilometers : float,
    subset     : Subset,
    within     : bool
):
    """
    Asserts that a position a kilometer inside the reach of the gauge is
    marked, that one a kilometer beyond it is not, that a position on the
    diagonal inside the box but beyond the reach is not either, and that a
    longitude written from 0 to 360 degrees reads the same as from -180 to
    180.
    """
    latitude, longitude = BAR_HARBOR.toward(
        kilometers * 1000 / Reach.RADIUS,
        radians(azimuth)
    )

    assert subset.reach.near(array([latitude]), array([longitude])).tolist() == [within]
    assert subset.reach.near(
        array([latitude]),
        array([longitude + 360])
    ).tolist() == [within]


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


@mark.network
@mark.usefixtures("data")
def test_earthdata_lists_one_file_for_each_pass_within_reach_of_a_gauge():
    """
    Asserts that the live listing over every gauge in the station catalog
    names each cycle and pass once, and holds the reprocessed file of the
    pass over Portland on 4 March 2025.
    """
    listing = Listing.searched(Subset.over())
    passes  = [(granule.cycle_number, granule.pass_number) for granule in listing]

    assert len(passes) == len(set(passes))
    assert ("PGD0", 29, 214) in {
        (granule.crid, granule.cycle_number, granule.pass_number) for granule in listing
    }


@mark.usefixtures("archive", "data")
def test_a_pass_with_no_sample_within_reach_is_kept_empty(granules: list[Granule]):
    """
    Asserts that a pass whose every sample lies beyond reach of every
    gauge is kept as a part holding no line, so a later fetch counts it as
    present, and that it reads as no sample at all.
    """
    subset = around().model_copy(
        update = {"reach": Reach(gauges=((30.0, -80.0),), meters=50_000)}
    )
    subset.prepare()
    part = parted(granules[0], subset)

    with open_dataset(part, engine="netcdf4") as kept:
        assert kept.sizes["num_lines"] == 0

    assert subset.absent(Listing(granules[:1])) == []
    assert subset.read(part).height == 0


def test_a_named_release_restores_the_exact_revision_beside_a_newer_one(
    subset   : Subset,
    tmp_path : Path
):
    """
    The schedule needs revision 01 even when a refresh has installed 02.
    """
    (pinned,) = listed(7, cycle_number=13)
    newer     = pinned.name.replace("_01.nc", "_02.nc")
    subset.prepare()
    (subset.directory / newer).write_bytes(b"newer")
    staged = tmp_path / "staged"
    Store.prepare(staged, subset)
    (staged / pinned.name).write_bytes(b"pinned")

    assert subset.taken(staged) == 1
    assert (subset.directory / newer).read_bytes() == b"newer"
    assert (subset.directory / pinned.name).read_bytes() == b"pinned"


def test_a_part_kept_before_it_carried_an_attribute_names_its_age_and_the_fetch(
    archive  : Archive,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that reading a part kept without an attribute the table reads
    fails on a line naming how long ago the part was written and the fetch
    that keeps it again, rather than on a `KeyError`.
    """
    with open_dataset(parted(granules[0], subset), engine="netcdf4") as kept:
        stale = kept.load()

    del stale.attrs["crid"]
    stale.to_netcdf(subset.directory / "stale.nc", engine="netcdf4")

    with raises(
        Unattributed,
        match = r"written today, before its parts carried crid, .*-- l2"
    ):
        subset.read(subset.directory / "stale.nc")


def test_a_part_names_each_flag_and_bands_each_quality(samples: DataFrame):
    """
    Asserts that each flag declared through `flag_values` reads as its name
    and each quality flag reads as the band it falls in, at the integers on
    either side of each band's edge, the flag itself left out.
    """
    assert samples["ancillary_surface_classification_flag"].to_list() == [
        "land"
    ] * 3 + ["continental_water"] * 3
    assert "ssh_karin_2_qual" not in samples.columns
    assert samples["ssh_karin_2_quality"].to_list() == [
        Quality.GOOD, Quality.SUSPECT, Quality.SUSPECT,
        Quality.DEGRADED, Quality.DEGRADED, Quality.BAD
    ]


@mark.usefixtures("service")
def test_a_served_pass_keeps_the_response_as_its_part(
    archive : Archive,
    cores   : ThreadPoolExecutor,
    subset  : Subset
):
    """
    Asserts that a pass the OPeNDAP service serves keeps the service's
    response as its part, holding the variables the tables read on the
    two lines crossing the box and the three pixels within reach, and
    decoding to exactly the values the whole pass holds there, with nothing
    downloaded whole.
    """
    (granule,) = listed(214, served=True)
    original   = whole(subset.directory / "original.nc")

    assert dict(fetched(cores, subset, [granule], threads=2)) == {granule: None}

    with (
        open_dataset(subset.directory / granule.name, engine="netcdf4") as kept,
        open_dataset(original, engine="netcdf4") as source
    ):
        assert dict(kept.sizes) == {"num_lines": 2, "num_pixels": 3}
        assert_identical(
            kept,
            source.drop_vars("sig0_karin").isel(num_lines=[1, 2], num_pixels=[0, 1, 2])
        )

    assert archive.asked == []


@mark.parametrize(("meters", "distance"), [(50_000, "50 km"), (2_500, "2.5 km")])
def test_a_reach_names_its_distance_in_kilometers(meters: int, distance: str):
    """
    Asserts that a reach names its distance in kilometers, keeping a
    fraction only where the distance carries one.
    """
    assert Reach(gauges=(BAR_HARBOR,), meters=meters).over == (
        f"over the box around every gauge's {distance} reach"
    )


def test_a_part_reads_only_the_samples_within_reach(samples: DataFrame):
    """
    Asserts that a read keeps the six samples within reach of the gauge,
    leaving out the pixel far to the east and the pixel carrying no position
    on the lines the part kept, and reads the longitudes from -180 to 180
    degrees.
    """
    assert samples["ssh_karin"].to_list() == [5.0, 6.0, 7.0, 10.0, 11.0, 12.0]
    assert samples["longitude"].to_list() == approx([-68.2, -68.1, -68.3] * 2)
    assert samples["latitude"].to_list() == approx([44.39] * 3 + [44.43] * 3)


def test_a_pass_crossing_none_of_the_box_keeps_a_part_holding_no_line(
    archive : Archive,
    cores   : ThreadPoolExecutor,
    service : Service,
    subset  : Subset
):
    """
    Asserts that a pass whose track crosses none of the box is requested
    for its first line alone and cut to a part holding no line, which still
    carries the attributes the samples table reads, without downloading
    it whole.
    """
    (granule,)     = listed(214, served=True)
    service.remote = {stem(granule)}
    part           = subset.directory / granule.name

    assert dict(fetched(cores, subset, [granule], threads=1)) == {granule: None}

    with open_dataset(part, engine="netcdf4") as kept:
        assert kept.sizes["num_lines"] == 0
        assert (kept.attrs["cycle_number"], kept.attrs["pass_number"]) == (29, 214)

    assert [
        constraint for _, constraint in service.asked
        if constraint.startswith("/num_lines=[0:0];")
    ] != []
    assert subset.read(part).height == 0
    assert archive.asked == []


def test_a_pass_whose_newer_file_revises_its_part_is_recorded_before_the_fetch(
    granules     : list[Granule],
    subset       : Subset,
    time_machine : TimeMachineFixture
):
    """
    Asserts that the passes a fetch lacks that the directory holds a part of
    an older file of read as replacing it now, under the name of the newer
    file and beside the name of the part's, whereas a pass the directory
    holds no part of reads as nothing replaced.
    """
    time_machine.move_to(datetime(2025, 6, 10, 13, 45, tzinfo=UTC), tick=False)
    older = Granule.model_validate(result(crid="PIC0"))
    holding(older, subset)
    newer   = Granule.model_validate(result())
    listing = Listing([newer, *granules[1:]])

    assert subset.absent(listing) == list(listing)
    assert subset.revised(subset.absent(listing)) == {
        newer.name: Replacement(
            evidence = Evidence.CRID,
            fetched  = datetime(2025, 6, 10, 13, 45, tzinfo=UTC),
            replaced = older.name,
            revised  = newer.name
        )
    }


    for tick in (1, 2):
        time_machine.move_to(datetime(2025, 6, 10, 13, 45, 0, tick, UTC), tick=False)
        Replacements.record(subset.directory, subset.revised([newer]).values())
    assert [item.fetched.microsecond for item in Replacements.read(
        subset.directory
    )] == [1, 2]


def test_a_pass_with_no_address_downloads_whole_beside_the_served_ones(
    archive : Archive,
    cores   : ThreadPoolExecutor,
    service : Service,
    subset  : Subset
):
    """
    Asserts that a pass whose UMM record names no address on the OPeNDAP
    service downloads whole beside a served pass on the same track, which
    the service answers.
    """
    (unserved,) = listed(214)
    (served,)   = listed(214, cycle_number=30, served=True)
    outcomes    = dict(fetched(cores, subset, [unserved, served], threads=2))

    assert outcomes == {served: None, unserved: None}
    assert archive.asked == [unserved.name]
    assert {name for name, _ in service.asked} == {stem(served)}


@mark.parametrize(
    ("latitude", "meters"),
    [
        param(43.0, 0.0, id="on-the-nearer-gauge"),
        param(43.5, 55_597.5, id="between-the-gauges"),
        param(44.0, 0.0, id="on-the-further-gauge"),
        param(42.0, nan, id="outside-the-box"),
        param(nan, nan, id="filled-with-nothing")
    ]
)
def test_a_distance_reads_the_nearest_gauge_inside_the_box(
    latitude : float,
    meters   : float
):
    """
    Asserts that `Reach.distances` measures to the nearest of the gauges on
    the sphere it declares, and reads NaN outside the box and at a position
    the product filled with nothing.
    """
    reach = Reach(gauges=((43.0, -70.0), (44.0, -70.0)), meters=60_000)

    assert reach.distances(array([latitude]), array([-70.0])) == approx(
        [meters],
        abs    = 0.1,
        nan_ok = True
    )


def test_a_position_the_product_filled_with_nothing_is_not_within_reach(subset: Subset):
    """
    Asserts that a position carrying no latitude or no longitude is marked
    as outside every gauge's reach.
    """
    assert (
        subset.reach.near(
            array([nan, BAR_HARBOR.latitude]),
            array([BAR_HARBOR.longitude, nan])
        )
              .tolist()
    ) == [
        False, False
    ]


@mark.parametrize("served", [True, False])
def test_a_granule_reads_the_address_the_opendap_service_answers_at(served: bool):
    """
    Asserts that a granule reads the address its UMM record gives the
    OPeNDAP service, named for the pass's stem, and reads none where the
    record names no such address.
    """
    granule = Granule.model_validate(result(served=served))

    assert granule.opendap == (
        f"{OPENDAP}/{granule.name.removesuffix('.nc')}" if served else None
    )


def test_a_refresh_lacks_every_listed_pass_whatever_the_directory_holds(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that under `refresh` every listed pass counts as absent, the
    ones whose parts the directory holds among them.
    """
    holding(granules[0], subset)

    assert subset.absent(Listing(granules)) == granules[1:]
    assert subset.absent(Listing(granules), refresh=True) == granules


@mark.parametrize(
    ("missing", "metadata"),
    [((0,), (0, 0, 1)), ((0, 1), (0, 1))],
    ids = ["the lookup moves on", "no pass served"]
)
def test_a_pass_the_service_answers_with_a_404_downloads_whole(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    metadata : tuple[int, ...],
    missing  : tuple[int, ...],
    service  : Service,
    subset   : Subset,
    track    : list[Granule]
):
    """
    Asserts that a pass the OPeNDAP service answers with a 404 downloads
    whole and is cut, that the lookup of its track's lines reads the DMR of
    each pass it tries and moves on to the next pass on the track, whose own
    request reads no DMR again, and that every pass on a track the service
    serves no pass of downloads whole without its DMR being requested again.
    """
    service.missing = {stem(track[index]) for index in missing}

    assert set(dict(fetched(cores, subset, track, threads=2)).values()) == {None}
    assert sorted(archive.asked) == sorted(track[index].name for index in missing)
    assert sorted(
        name for name, constraint in service.asked if not constraint
    ) == sorted(
        stem(track[index]) for index in metadata
    )
    assert subset.absent(Listing(track)) == []


@mark.parametrize(
    "failed, refreshed",
    [(0, 0), (1, 0), (0, 2)],
    ids = ["every pass fetched", "a pass failing", "passes fetched again"]
)
def test_a_tally_lists_what_a_fetch_did_as_its_ledger(
    failed    : int,
    refreshed : int,
    subset    : Subset
):
    """
    Asserts that a tally lists its counts as the ledger the command closes
    on, the passes fetched new beside the ones replaced once their source
    revised them, with a row of the passes fetched again and one of the
    passes that failed only where any were, and the samples last, opening
    the folder holding them.
    """
    tally = Tally(
        empty     = 1,
        failed    = failed,
        fetched   = 2,
        folder    = Samples.folder(),
        kept      = 3,
        listed    = 6,
        reach     = subset.reach,
        refreshed = refreshed,
        replaced  = 1,
        samples   = 1234
    )

    assert tally.ledger.items == [
        Item(count=6, label="listed", rest=("pass", "over 50 km reaches")),
        Item(count=2, label="fetched", rest=("pass", "new")),
        Item(count=1, label="replaced", rest=("pass", "revised at the source")),
        *[Item(count=2, label="refreshed", rest=("pass", "fetched again"))]
        * bool(refreshed),
        Item(count=3, label="kept", rest=("pass", "from an earlier fetch")),
        Item(count=1, label="empty", rest=("pass", "no sample in reach")),
        *[Item(count=1, label="failed", rest=("pass",))] * failed,
        Item(
            count = 1234,
            label = "samples",
            link  = Samples.folder(),
            rest  = ("sample",)
        )
    ]


@mark.usefixtures("settled_files")
def test_a_same_size_replacement_invalidates_only_its_own_stamp(
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset
):
    """
    Listing reads no stamped pass. A replacement with the same name, size,
    and modification time survives retirement and alone needs hashing.
    """
    from os import utime

    for granule in granules:
        path = subset.directory / granule.name
        path.write_bytes(b"first")
        utime(path, (1, 1))

    assert len(subset.revisions) == len(granules)
    digest = Mock(wraps=Fingerprint.digest)
    monkeypatch.setattr(Fingerprint, "digest", staticmethod(digest))
    before = subset.revisions
    assert len(before) == len(granules)
    digest.assert_not_called()

    live = subset.directory / granules[0].name
    copy = live.with_suffix(".partial")
    copy.write_bytes(b"later")
    utime(copy, (1, 1))
    copy.replace(live)
    assert subset.prune(granules[2:], before=before) == 1
    digest.assert_called_once_with(live)
    assert live.read_bytes() == b"later"
    assert subset.passes == [live, subset.directory / granules[2].name]


def test_a_scan_of_a_pass_far_from_every_gauge_reads_its_middle_pixels_alone(
    subset: Subset
):
    """
    Asserts that a scan of a pass whose middle pixels lie far from every
    gauge finds no line and no pixel of either group from the one read of
    those pixels, reading no other position.
    """
    asked = []

    def read(lines: range, pixels: Mapping[str, range]) -> tuple[ndarray, ndarray]:
        """
        Reads positions 14 degrees south of the gauge, recording what was
        asked.
        """
        asked.append(pixels)
        shape = (len(lines), len(pixels))

        return full(shape, BAR_HARBOR.latitude - 14), full(shape, BAR_HARBOR.longitude)

    assert subset.reach.scanned(
        read,
        lines  = 80,
        stride = 8,
        widths = {"/left": 240, "/right": 240}
    ) == Window(range(0), {"/left": range(0), "/right": range(0)})
    assert asked == [{"/left": range(120, 121), "/right": range(120, 121)}]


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


@mark.parametrize(
    ("cut", "raised"),
    [("short", OSError), ("clipped", ValueError)],
    ids = ["does not open", "holds other lines"]
)
def test_a_response_the_part_cannot_keep_fails_its_pass(
    cores   : ThreadPoolExecutor,
    cut     : str,
    raised  : type[Exception],
    service : Service,
    subset  : Subset
):
    """
    Asserts that a response no NetCDF reader opens, as one cut short is, and
    one holding another number of lines than the constraint names each fail
    their pass and leave no part behind.
    """
    (granule,) = listed(214, served=True)
    setattr(service, cut, {stem(granule)})
    outcomes = dict(fetched(cores, subset, [granule], threads=1))

    assert isinstance(outcomes[granule], raised)
    assert subset.passes == []


def test_a_seed_from_a_tar_holding_no_manifest_moves_nothing(
    granules : list[Granule],
    subset   : Subset,
    tmp_path : Path
):
    """
    Asserts that a seed from an unpacked tar holding parts but no
    `manifest.json` moves no part, since nothing records which fetch they
    were kept for.
    """
    staged = tmp_path / "staged" / "swot" / "l2" / "expert"
    staged.mkdir(parents=True)
    (staged / granules[0].name).write_bytes(b"part")

    assert subset.seed(granules, tmp_path / "staged") == 0
    assert subset.absent(granules) == granules


def test_a_seed_still_allows_retirement_of_an_unchanged_pass(
    granules : list[Granule],
    subset   : Subset,
    tmp_path : Path
):
    """
    Seeding copies the unlisted pass into a new file with the same bytes.
    """
    retired = subset.directory / granules[0].name
    retired.write_bytes(b"retired")
    before  = subset.revisions
    listing = granules[1:2]
    staged  = tmp_path / "staged" / "swot" / "l2" / "expert"
    staged.mkdir(parents=True)
    Store.manifest(staged).write_text(subset.manifest)
    (staged / granules[1].name).write_bytes(b"release")

    assert len(before) == 1
    assert subset.seed(listing, tmp_path / "staged") == 1
    assert retired.read_bytes() == b"retired"
    assert subset.prune(listing, before=before) == 1
    assert subset.passes == [subset.directory / granules[1].name]


@mark.parametrize("changed", [True, False])
def test_a_delayed_seed_rechecks_the_live_request_and_parts(
    changed  : bool,
    granules : list[Granule],
    subset   : Subset,
    tmp_path : Path
):
    """
    A refresh after listing can change the request or fill the missing pass.
    """
    absent = subset.absent(granules[:1])
    staged = tmp_path / "staged" / "swot" / "l2" / "expert"
    staged.mkdir(parents=True)
    Store.manifest(staged).write_text(subset.manifest)
    (staged / absent[0].name).write_bytes(b"release")
    Store.prepare(subset.directory, subset)
    live = subset.directory / absent[0].name
    live.write_bytes(b"newer")
    if changed:
        Store.manifest(subset.directory).write_text("{}")
    assert subset.seed(absent, tmp_path / "staged") == 0
    assert live.read_bytes() == b"newer"
    assert Store.matches(subset.directory, subset) != changed


@mark.parametrize("changed", [False, True])
def test_a_named_release_restores_only_an_unchanged_directory(
    changed     : bool,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset,
    tmp_path    : Path
):
    """
    A chosen release can replace an older request but never a later refresh.
    """
    staged = tmp_path / "staged" / "swot" / "l2" / "expert"
    staged.mkdir(parents=True)
    Store.manifest(staged).write_text(subset.manifest)
    (staged / granules[0].name).write_bytes(b"release")
    subset.directory.mkdir(exist_ok=True, parents=True)
    Store.manifest(subset.directory).write_text("{}")
    live = subset.directory / granules[0].name

    def download(self: Pack, *, take: Callable, **kwargs: object) -> Seeded:

        if changed:
            Store.manifest(subset.directory).write_text(subset.manifest)
            live.write_bytes(b"newer")
        return Seeded(pack=self, taken=take([subset], tmp_path / "staged"))

    monkeypatch.setattr(Pack, "seed", download)
    release = Release(tagName="1.4.0", publishedAt=datetime(2026, 1, 1, tzinfo=UTC))
    assert subset.restored(release).taken == int(not changed)
    assert live.read_bytes() == (b"newer" if changed else b"release")


def test_a_seed_takes_no_part_the_listing_revises_and_records_the_releases_replacements(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset,
    tmp_path    : Path
):
    """
    Asserts that a seed records each replacement the release records, and
    leaves out a part the listed file of its pass revises, as a release
    packed before the pass was reprocessed holds.
    """
    replaced = Replacement(
        evidence = Evidence.COUNTER,
        fetched  = datetime(2025, 6, 2, tzinfo=UTC),
        revised  = granules[0].name
    )
    staged = tmp_path / "staged" / subset.directory.relative_to(data.root)
    staged.mkdir(parents=True)
    Store.manifest(staged).write_text(subset.manifest)
    Replacements.record(staged, [replaced])
    for granule in granules:
        (staged / granule.name).write_bytes(granule.name.encode())
    monkeypatch.setattr(
        Granule,
        "revises",
        lambda self, part: Evidence.CRID if part.name == granules[1].name else None
    )

    assert subset.seed(granules, tmp_path / "staged") == 2

    assert subset.absent(granules) == [granules[1]]
    assert Replacements.read(subset.directory).root == [replaced]


def test_a_stale_manifest_leaves_no_legacy_files_to_prune(
    granules : list[Granule],
    subset   : Subset
):
    """
    An earlier request left a file whose name carries no cycle or pass.
    """
    Store.manifest(subset.directory).write_text("{}")
    (subset.directory / "stale.nc").write_bytes(b"obsolete")
    before = subset.revisions
    subset.prepare()
    fresh = subset.directory / granules[0].name
    fresh.write_bytes(b"fresh")

    assert not before
    assert subset.prune(granules[:1], before=before) == 0
    assert subset.passes == [fresh]


def test_a_subset_packs_its_records_and_its_parts_alone(subset: Subset):
    """
    Asserts that a SWOT fetch packs its `manifest.json`, its
    `revisions.json`, and the part of each pass, leaving out the `.partial`
    directory an interrupted fetch leaves and any other file.
    """
    for name in ("a.nc", "b.nc", "revisions.json", "notes.txt"):
        (subset.directory / name).touch()

    (subset.directory / ".partial").mkdir()
    (subset.directory / ".partial" / "c.nc").touch()

    assert sorted(path.name for path in subset.files) == [
        "a.nc", "b.nc", "manifest.json", "revisions.json"
    ]


@mark.usefixtures("archive")
def test_a_fetch_imports_netcdf4_on_its_own_thread_before_any_download(
    cores       : ThreadPoolExecutor,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset
):
    """
    Asserts that a fetch imports `netCDF4` on the thread that runs it before
    its pool of downloads opens, since a download thread reads each response
    through `netCDF4` and netCDF-C turns HDF5's error report off only on the
    thread importing it.
    """
    events = []
    opened = Fetched.pool
    monkeypatch.setattr(
        schemas,
        "import_module",
        lambda name: events.append((name, current_thread()))
    )
    monkeypatch.setattr(
        Fetched,
        "pool",
        staticmethod(lambda requests: events.append("pool") or opened(requests))
    )
    dict(fetched(cores, subset, granules, threads=2))

    assert events[:2] == [("netCDF4", main_thread()), "pool"]


@mark.parametrize(
    ("latitudes", "lines"),
    [([41.0, 44.39, 41.0, 44.45, 41.5], range(1, 4)), ([41.0, 41.5], range(0))],
    ids = ["one run", "none"]
)
def test_the_lines_crossing_the_box_run_from_the_first_to_the_last(
    latitudes : list[float],
    lines     : range,
    subset    : Subset
):
    """
    Asserts that the lines crossing the box run from the first holding a
    pixel inside it to the last, a line between them included, and hold no
    line where no pixel sits inside the box.
    """
    latitude = array([[north] * 2 for north in latitudes])

    assert subset.reach.windowed(
        latitude,
        full(latitude.shape, BAR_HARBOR.longitude),
        boxed  = True,
        lines  = range(len(latitudes)),
        pixels = {"": range(2)}
    ).lines == lines


def test_a_subset_slices_the_window_once_and_names_the_variables_asked_for(
    answering : Answering,
    tmp_path  : Path
):
    """
    Asserts that a request for a pass's window slices the shared `num_lines`
    and `num_pixels` dimensions once and then names each variable the DMR
    named that the request asks for, and that the response is written as
    it arrived.
    """
    answering(OpendapPass, reply(content=b"the response"))
    written = OpendapPass(
        sizes     = {"/num_lines": 9866, "/num_pixels": 69},
        url       = f"{OPENDAP}/pass",
        variables = ("/latitude", "/sig0_karin", "/ssh_karin")
    ).subset(
        ["latitude", "ssh_karin"],
        tmp_path / "part.nc",
        Window(range(7324, 7497), {"": range(10, 30)})
    )

    assert answering.calls(OpendapPass) == [
        {
            "timeout" : 60,
            "url"     : f"{OPENDAP}/pass.dap.nc4",
            "params"  : {
                "dap4.ce":
                    "/num_lines=[7324:7496];/num_pixels=[10:29];/latitude;/ssh_karin"
            }
        }
    ]
    assert written.read_bytes() == b"the response"


@mark.parametrize(("status", "raised"), [(404, Unserved), (500, HTTPError)])
def test_the_opendap_service_refusing_a_request_raises(
    answering : Answering,
    raised    : type[Exception],
    status    : int
):
    """
    Asserts that a request the OPeNDAP service answers with a 404 raises
    `Unserved`, which sends the pass to the whole download, whereas the 500
    it answers a refused login with raises `HTTPError`.
    """
    answering(OpendapPass, reply(status_code=status))

    with raises(raised):
        OpendapPass.answered(f"{OPENDAP}/pass.dmr")


def test_a_track_names_the_orbit_beside_the_pass_number():
    """
    Asserts that a track names the orbit a pass was flown on beside its pass
    number, so the daily orbit's pass 9 and the 21-day orbit's pass 9 fall
    on two tracks while two cycles of one pass fall on one.
    """
    (daily,)   = listed(9, cycle_number=405)
    (nominal,) = listed(9)
    (later,)   = listed(9, cycle_number=30)

    assert daily.track == (Orbit.DAILY, 9)
    assert nominal.track == later.track == (Orbit.NOMINAL, 9)


@mark.parametrize("served", [True, False])
def test_a_granule_reads_only_the_entry_the_opendap_service_is_named_by(served: bool):
    """
    Asserts that a granule reads its OPeNDAP address from the entry subtyped
    `OPENDAP DATA` alone, passing over another service's entry of the same
    `USE SERVICE API` type, and reads none where that other entry is the
    only one the record carries.
    """
    record = result(served=served)
    record["umm"]["RelatedUrls"].insert(
        0,
        {
            "Subtype" : "WEB MAP SERVICE (WMS)",
            "Type"    : "USE SERVICE API",
            "URL"     : "https://gibs.earthdata.nasa.gov/wms"
        }
    )
    granule = Granule.model_validate(record)

    assert granule.opendap == (
        f"{OPENDAP}/{granule.name.removesuffix('.nc')}" if served else None
    )


def test_a_window_asked_for_names_the_first_line_and_pixel_of_an_empty_run():
    """
    Asserts that the window a request names holds the first line or pixel in
    place of each run holding none, and every other run as it was.
    """
    assert Window(range(0), {"/left": range(0), "/right": range(2, 5)}).asked == Window(
        range(1),
        {"/left": range(1), "/right": range(2, 5)}
    )


@mark.usefixtures("archive")
def test_the_parts_a_listing_no_longer_names_are_pruned(search: Search, subset: Subset):
    """
    Asserts that once the archive makes a newer file of a pass, the part of
    the older one is removed, so the table never reads the pass twice.
    """
    (older,) = Listing.model_validate([result(counter=1)])
    parted(older, subset)
    search.found = [result(counter=1), result(counter=2)]
    newer        = Listing.searched(subset)

    assert subset.prune(newer) == 1
    assert subset.passes == []
    assert subset.absent(newer) == list(newer)


def test_a_window_holds_the_lines_and_each_groups_pixels_within_reach(subset: Subset):
    """
    Asserts that a window runs over the lines holding a position within
    reach, from the first to the last, and over the pixels of each group
    laid side by side apart, leaving a group holding no position within
    reach with no pixel.
    """
    latitude         = full((5, 6), 41.0)
    latitude[2:4, 4] = BAR_HARBOR.latitude

    assert subset.reach.windowed(
        latitude,
        full((5, 6), BAR_HARBOR.longitude),
        lines  = range(5),
        pixels = {"/left": range(3), "/right": range(3)}
    ) == Window(range(2, 4), {"/left": range(0), "/right": range(1, 2)})


def test_an_unsmoothed_cut_with_one_half_swath_out_of_reach_keeps_the_other(
    monkeypatch : MonkeyPatch,
    smoothed    : Subset
):
    """
    Asserts that a whole Unsmoothed pass whose lines cross the box while
    only the left half swath holds a pixel within reach is cut to those
    lines in both groups, the right holding no pixel, on a pass ten times as
    long as the stand-in, holding a long run of lines beside no pixel.
    """
    granule = listed(214, variant=Variant.UNSMOOTHED)[0]

    with open_datatree(
        whole(smoothed.directory / "original.nc", variant=Variant.UNSMOOTHED),
        decode_times   = False,
        engine         = "netcdf4",
        mask_and_scale = False
    ) as stored:
        stored.load().map_over_datasets(
            lambda dataset: concat(
                [dataset] * 10,
                dim = "num_lines"
            ) if dataset.sizes else dataset
        ).to_netcdf(smoothed.directory / granule.name, engine="netcdf4")

    monkeypatch.setattr(
        Reach,
        "windowed",
        lambda self, *positions, **given: Window(
            range(1, 39),
            {"/left": range(2), "/right": range(0)}
        )
    )
    part = smoothed.cut(granule, smoothed.directory / granule.name)

    with open_datatree(part, engine="netcdf4") as kept:
        assert [dict(kept[side].sizes) for side in ("left", "right")] == [
            {"num_lines": 38, "num_pixels": 2},
            {"num_lines": 38, "num_pixels": 0}
        ]


@mark.usefixtures("archive")
def test_the_tracks_hold_every_part_the_directory_holds(
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that the tracks table holds the lines of every part in the
    fetch's directory, in the columns `TrackSchema` declares.
    """
    for granule in granules[:2]:
        parted(granule, subset)

    tracks = subset.tracks(cores, subset.passes)

    assert tracks.columns == TrackSchema.columns()
    assert tracks.height == 4
    assert sorted(tracks["pass_number"].unique().to_list()) == [214, 242]


def test_an_unsmoothed_part_joins_the_newest_expert_file_of_its_pass(
    smoothed : Subset,
    subset   : Subset
):
    """
    Asserts that an Unsmoothed part takes its terms from the newest of
    the Expert files its pass holds, the one whose name sorts last, as the
    archive names a file it makes again.
    """
    (expert,) = listed(214)
    older     = subset.directory / expert.name
    newer     = older.with_name(older.name.replace("PGD0", "PGD1"))
    part      = smoothed.directory / kin(expert, Variant.UNSMOOTHED).name

    for path in (older, newer, part):
        path.touch()

    assert smoothed.joined(part) == newer
    assert smoothed.experts == {smoothed.numbered(part): newer}


def test_each_thread_holds_a_session_sending_the_token(monkeypatch: MonkeyPatch):
    """
    Asserts that the session a thread opens on the OPeNDAP service sends the
    token the login holds as a bearer token.
    """
    auth       = Auth()
    auth.token = {"access_token": "token"}
    monkeypatch.setattr(schemas, "__auth__", auth)

    assert OpendapPass.opened.__wrapped__(get_ident()).headers["Authorization"] == (
        "Bearer token"
    )


@mark.usefixtures("service")
def test_an_unsmoothed_pass_keeps_the_lines_its_strided_positions_find(
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    smoothed    : Subset
):
    """
    Asserts that an Unsmoothed pass the OPeNDAP service serves keeps, in
    both of its groups, every line from one stride before the first line
    whose strided positions sit inside the box to one stride past the last,
    held to the end of the pass, here with a stride of two lines over the
    four the stand-in pass holds.
    """
    monkeypatch.setattr(Variant, "stride", property(lambda variant: 2))
    granules = listed(214, served=True, variant=Variant.UNSMOOTHED)

    assert dict(fetched(cores, smoothed, granules, threads=2)) == {granules[0]: None}

    with open_datatree(smoothed.passes[0], engine="netcdf4") as kept:
        assert {side: kept[side].sizes["num_lines"] for side in ("left", "right")} == {
            "left"  : 3,
            "right" : 3
        }

    assert smoothed.read(smoothed.passes[0]).height == 12


@mark.usefixtures("archive")
def test_an_unsmoothed_part_takes_its_corrections_from_the_nearest_expert_sample(
    smoothed : Subset,
    subset   : Subset
):
    """
    Asserts that each sample of an Unsmoothed part takes the terms of the
    corrections from the Expert sample of the same pass on the line nearest
    in time and the pixel nearest across the track, which on the stand-in's
    left half swath is the pixel at the same place.
    """
    parted(listed(214)[0], subset)
    samples = smoothed.read(
        parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    )
    left = samples.filter(col("ssh_karin_2") < 20)

    assert samples.columns == SampleSchema.columns()
    assert (samples.height, left.height, samples["dac"].null_count()) == (12, 6, 0)
    assert left["dac"].to_list() == left["cross_track_distance"].to_list()


@mark.usefixtures("archive")
def test_an_unsmoothed_sample_takes_no_ocean_tide_from_an_expert_cell_over_land(
    smoothed : Subset,
    subset   : Subset
):
    """
    Asserts that a sample of an Unsmoothed part takes the ocean tide of
    the Expert cell nearest it where the Expert file reads that cell as
    open ocean or floating ice and none where it reads it as land, whatever
    surface the Unsmoothed file gives the sample itself.
    """
    path = parted(listed(214)[0], subset)

    with open_dataset(path, engine="netcdf4") as expert:
        classed = expert.load()

    classed["ancillary_surface_classification_flag"].values[:] = [0, 1, 5]
    classed.to_netcdf(path, engine="netcdf4")

    left = smoothed.read(
        parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    ).filter(col("ssh_karin_2") < 20)

    assert left["ocean_tide_fes"].is_null().to_list() == [False, True, False] * 2


@mark.usefixtures("archive")
def test_an_unsmoothed_part_reads_in_the_order_of_its_lines_and_across_the_track(
    smoothed : Subset,
    subset   : Subset
):
    """
    Asserts that the samples of an Unsmoothed part keep their lines in the
    order they were measured, and each line's samples in order across the
    track, once each has taken its terms from the Expert part.
    """
    parted(listed(214)[0], subset)
    samples = smoothed.read(
        parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    )

    assert samples.height == 12
    assert samples.equals(samples.sort("time", "cross_track_distance"))


@mark.usefixtures("archive")
def test_an_unsmoothed_part_without_an_expert_part_leaves_its_corrections_empty(
    smoothed: Subset
):
    """
    Asserts that every term an Unsmoothed sample takes from the Expert file
    stays empty where the fetch kept no Expert part of the pass.
    """
    carried = SampleSchema.held(Held.EXPERT, Level.L2)
    samples = smoothed.read(
        parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    )

    assert (
        samples.select(carried)
               .null_count()
               .row(0)
    ) == (samples.height,) * len(carried)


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
    outcomes       = dict(fetched(cores, subset, granules, threads=2))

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
    outcomes        = dict(fetched(cores, subset, granules, threads=2))

    assert sorted(archive.asked) == sorted(granule.name for granule in granules)
    assert outcomes[granules[0]] is None
    assert isinstance(outcomes[granules[1]], ConnectionError)
    assert subset.absent(Listing(granules)) == [granules[1]]
    assert not (subset.directory / ".partial").exists()


def test_loading_the_module_registers_the_engine_a_cut_opens_a_file_through():
    """
    Asserts that a fresh interpreter of the environment, whose imports load
    lazily, lists xarray's `netcdf4` engine once it loads this module, as
    each worker process a fetch settles parts on does before `Subset.cut`
    opens a whole pass through that engine.
    """
    printed = started(
        "from tidemark.sources.swot import schemas; schemas.Subset; "
        "from xarray.backends.plugins import list_engines; print(*list_engines())"
    )

    assert "netcdf4" in printed.stdout.split()


@mark.usefixtures("archive")
def test_an_unsmoothed_pass_crossing_none_of_the_box_keeps_both_groups_empty(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    smoothed : Subset
):
    """
    Asserts that an Unsmoothed pass downloaded whole whose track crosses
    none of the box is kept with no line in either half swath, and reads as
    no sample, so a later fetch counts it as present.
    """
    granules       = listed(214, variant=Variant.UNSMOOTHED)
    archive.remote = {granules[0].name}

    assert dict(fetched(cores, smoothed, granules, threads=2)) == {granules[0]: None}

    with open_datatree(smoothed.passes[0], engine="netcdf4") as kept:
        assert [kept[side].sizes["num_lines"] for side in ("left", "right")] == [0, 0]

    assert smoothed.read(smoothed.passes[0]).height == 0
    assert smoothed.absent(Listing(granules)) == []


@mark.usefixtures("data", "service")
def test_a_strided_crossing_holds_its_run_inside_the_pass(
    monkeypatch : MonkeyPatch,
    smoothed    : Subset,
    tmp_path    : Path
):
    """
    Asserts that a run found on the first strided line and pixel of an
    Unsmoothed pass reaches back no further than the pass's first line and
    pixel and on no further than its last, here the four lines and five
    pixels of each group the stand-in pass holds beneath a stride of eight.
    """
    monkeypatch.setattr(Reach, "run", staticmethod(lambda marked: range(0, 1)))
    _, window = smoothed.crossing(
        tmp_path,
        listed(214, served=True, variant=Variant.UNSMOOTHED)
    )

    assert window == Window(range(0, 4), {"/left": range(0, 5), "/right": range(0, 5)})


def test_reading_and_writing_a_part_holds_the_lock(
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset,
    tmp_path    : Path
):
    """
    Asserts that every thread but the one cutting a whole pass, reading
    a part through `opened`, or writing one through `written` finds
    `Parts.lock` held until the cut, the read, or the write ends.
    """
    seen = []

    def windowed(self: Reach, *positions: object, **given: object) -> Window:
        """
        Records whether another thread finds the lock held while the cut
        finds its window, and gives the window of three lines and two
        pixels.
        """
        seen.append(taken())

        return Window(range(0, 3), {"": range(0, 2)})

    monkeypatch.setattr(Reach, "windowed", windowed)
    load = DataTree.load

    def loaded(self: DataTree, **given: object) -> DataTree:
        """
        Records whether another thread finds the lock held while the cut
        reads its window of the whole pass.
        """
        seen.append(taken())

        return load(self, **given)

    monkeypatch.setattr(DataTree, "load", loaded)

    with Parts.opened(subset.cut(granules[0], whole(tmp_path / granules[0].name))):
        seen.append(taken())

    Parts.written(
        Mock(to_netcdf=lambda path, engine: seen.append(taken())),
        tmp_path / "written.nc"
    )
    seen.append(taken())

    assert seen == [True, True, True, True, False]


def test_stopping_a_fetch_partway_cancels_every_cut_not_yet_started(
    archive     : Archive,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    subset      : Subset,
    subtests    : Subtests
):
    """
    Asserts that closing a fetch while its cuts still wait cancels each of
    them, keeps no part of their passes, and removes the directory the whole
    passes were downloaded into.

    The last pass's download fails only once the cuts of the passes before
    it wait on the pool, since a fetch reads the passes that land together
    in no set order.
    """
    stalled         = Stalled()
    archive.failing = {granules[-1].name}
    handed          = Event()

    def download(**given: object) -> list[Path]:
        """
        Waits for every earlier pass's cut to reach the pool before the last
        pass's download fails.
        """
        if given["granules"][0].endswith(granules[-1].name):
            handed.wait(timeout=10)

        return archive(**given)

    def submit(fn: Callable, /, *args: object, **kwargs: object) -> Future:
        """
        Holds the cut as `Stalled` does, and marks the pool handed every
        earlier pass's cut once it holds them all.
        """
        try:
            return Stalled.submit(stalled, fn, *args, **kwargs)
        finally:
            if len(stalled.waiting) == len(granules) - 1:
                handed.set()

    monkeypatch.setattr(schemas, "download", download)
    monkeypatch.setattr(stalled, "submit", submit)
    fetching       = fetched(stalled, subset, granules, threads=1)
    granule, error = next(fetching)
    fetching.close()

    assert granule == granules[-1]
    assert isinstance(error, ConnectionError)
    assert stalled.waiting

    for number, future in enumerate(stalled.waiting):
        with subtests.test(future=number):
            assert future.cancelled()

    assert subset.passes == []
    assert not (subset.directory / ".partial").exists()


@mark.usefixtures("archive")
def test_a_directory_recording_another_fetch_lacks_every_pass_and_stays_in_place(
    granules : list[Granule],
    subset   : Subset
):
    """
    Asserts that a fetch whose manifest the directory does not record counts
    every listed pass as absent, since preparing it empties the directory,
    and leaves the parts in place until it is prepared.
    """
    parted(granules[0], subset)
    wider = subset.model_copy(update={"reach": subset.reach.widened(1000)})

    assert subset.absent(Listing(granules)) == granules[1:]
    assert wider.absent(Listing(granules)) == granules
    assert (subset.directory / granules[0].name).is_file()


def test_the_box_holds_every_point_within_reach_of_a_gauge(subset: Subset):
    """
    Asserts that the box reaches the reach north and south of the gauge,
    and further east and west, since a degree of longitude spans less than a
    degree of latitude away from the equator.
    """
    box     = subset.reach.box
    widened = degrees(50_000 / Reach.RADIUS)

    assert box.north - BAR_HARBOR.latitude == approx(widened)
    assert BAR_HARBOR.latitude - box.south == approx(widened)
    assert box.east - BAR_HARBOR.longitude > widened
    assert BAR_HARBOR.longitude - box.west == approx(box.east - BAR_HARBOR.longitude)


@mark.parametrize(
    ("latitudes", "widening"),
    [
        param([], 1.0, id="no-gauge"),
        param([10.0, 60.0], 2.0, id="farthest-to-the-north"),
        param([10.0, -60.0], 2.0, id="farthest-to-the-south")
    ]
)
def test_a_reach_spans_longitude_widened_for_the_gauge_farthest_from_the_equator(
    latitudes : list[float],
    widening  : float
):
    """
    Asserts that a reach spans more degrees of longitude than of latitude
    by what the latitude of the gauge farthest from the equator takes, in
    either hemisphere, and the same degrees of each with no gauge at all.
    """
    north_south, east_west = Reach.spans(latitudes, 5_000)

    assert east_west == approx(widening * north_south, rel=1e-2)


@mark.parametrize(
    "gauges",
    [
        param(((44.0, -68.0), (44.8, -67.5)), id="mid-latitude"),
        param(((10.0, 179.9), (11.0, -179.9)), id="antimeridian"),
        param(((89.0, 20.0), (-89.0, -100.0)), id="poles")
    ]
)
@mark.parametrize("wrapped", [False, True])
def test_near_marks_each_position_as_the_distances_do(
    gauges  : tuple[tuple[float, float], ...],
    wrapped : bool
):
    """
    Asserts that `Reach.near` marks every position as `Reach.distances`
    measures it against `meters`, over a scatter of positions that
    includes each at either edge of the band `near` measures again through
    `distances`, the longitudes written either way, across the antimeridian
    and near the poles.
    """
    reach    = Reach(gauges=gauges, meters=50_000)
    rng      = default_rng(659)
    gauge    = array(gauges)[rng.integers(len(gauges), size=4000)]
    reached  = reach.meters / Reach.RADIUS
    angles   = reached * rng.uniform(0.9, 1.1, size=4000)
    azimuths = rng.uniform(0, 2 * pi, size=4000)
    band     = 3 * Reach.TOLERANCE

    angles[:200]    = reached * (1 + rng.uniform(-band, band, size=200))
    angles[200:400] = reached

    latitude, longitude = Position(*gauge.T).toward(angles, azimuths)
    latitude            = clip(latitude, -90, 90)
    written             = longitude % 360 if wrapped else longitude

    assert_array_equal(
        reach.near(latitude, written),
        reach.distances(latitude, written) <= reach.meters
    )


def test_the_box_widens_at_the_gauge_furthest_from_the_equator():
    """
    Asserts that a point 49 km from the northernmost gauge along the great
    circle leaving it due east stays within reach, which holds only because
    the box widens each longitude edge at the latitude where a degree of
    longitude is shortest.
    """
    reach               = Reach(gauges=((43.0, -70.0), (45.0, -67.0)), meters=50_000)
    latitude, longitude = Position(45.0, -67.0).toward(
        49_000 / Reach.RADIUS,
        radians(90.0)
    )

    assert reach.box.east > longitude
    assert reach.near(array([latitude]), array([longitude])).tolist() == [True]


@mark.parametrize(
    "status, refused",
    [
        *(param(status, True, id=f"{status}") for status in (429, 502, 503, 504)),
        param(500, False, id="500")
    ]
)
def test_the_opendap_service_is_asked_again_after_every_refusal_but_a_500(
    refused : bool,
    status  : int
):
    """
    Asserts that a refusal of the OPeNDAP service is sent again as every
    record's is, apart from the 500 the service answers a refused login
    with.
    """
    assert OpendapPass.refused(refusal(reply(status_code=status))) is refused


@mark.parametrize(
    "packed",
    [
        param("swot/l2/expert", id="under its level and file"),
        param("swot/SWOT_L2_LR_SSH_D/Expert", id="under the collection's name")
    ]
)
@mark.parametrize("other", [param(False, id="same request"), param(True, id="another")])
def test_a_seed_moves_in_the_part_of_each_absent_pass_the_release_holds(
    granules : list[Granule],
    other    : bool,
    packed   : str,
    subset   : Subset,
    tmp_path : Path
):
    """
    Asserts that a seed moves into the fetch's directory the part the
    unpacked release holds of each pass the directory lacks, whether the
    release packed the directory under its level and its file or under the
    collection's name as a release once did, leaving none of them behind
    in the release and leaving out a pass the release holds no part of,
    and moves nothing where the release's `manifest.json` records another
    request.
    """
    staged = tmp_path / "staged" / packed
    staged.mkdir(parents=True)
    Store.manifest(staged).write_text(
        subset.manifest.replace("50000", "20000") if other else subset.manifest
    )
    for granule in granules[:2]:
        (staged / granule.name).write_bytes(granule.name.encode())

    assert subset.seed(granules, tmp_path / "staged") == (0 if other else 2)
    assert subset.absent(granules) == (granules if other else granules[2:])
    assert [granule for granule in granules if (staged / granule.name).is_file()] == (
        granules[:2] if other else []
    )


@mark.parametrize(
    "variant, pack",
    [
        param(Variant.EXPERT, Pack.SWOT_EXPERT, id="expert"),
        param(Variant.UNSMOOTHED, Pack.SWOT_UNSMOOTHED, id="unsmoothed"),
        param(Variant.BASIC, None, id="another file")
    ]
)
def test_each_level_2_file_the_fetch_keeps_takes_a_tar_of_its_own(
    pack    : Pack | None,
    variant : Variant
):
    """
    Asserts that the Expert and the Unsmoothed file each take the tar a
    release carries them in, and that a file the fetch does not keep by
    default takes none.
    """
    assert around().beside(variant).pack is pack


def test_the_lines_are_found_once_for_each_track(
    cores   : ThreadPoolExecutor,
    service : Service,
    subset  : Subset,
    track   : list[Granule]
):
    """
    Asserts that the positions of the middle pixel of every line, and then
    of every pixel of the lines that pixel finds, are requested once for
    each track among the passes a fetch requests, however many cycles of a
    pass it holds.
    """
    dict(fetched(cores, subset, [*track, *listed(242, served=True)], threads=3))
    asked = [constraint for _, constraint in service.asked]

    assert [
        asked.count(f"/latitude{lines}{pixels};/longitude{lines}{pixels}")
        for lines, pixels in (("[0:1:3]", "[2:1:2]"), ("[1:1:2]", "[0:1:4]"))
    ] == [2, 2]


def test_the_lines_crossing_the_box_read_every_pixel_of_a_line(subset: Subset):
    """
    Asserts that a line counts as crossing the box where any one of its
    pixels sits inside it, since a swath crosses the box's edges at a slant.
    """
    longitude = array(
        [
            [BAR_HARBOR.longitude] * 2,
            [-75.0, BAR_HARBOR.longitude],
            [BAR_HARBOR.longitude, -75.0]
        ]
    )

    assert subset.reach.windowed(
        array([[41.0, 41.0], [44.39, 44.39], [44.45, 44.45]]),
        longitude,
        boxed  = True,
        lines  = range(3),
        pixels = {"": range(2)}
    ).lines == range(1, 3)


@mark.parametrize(
    "ready, read, present, matched",
    [
        param(lambda granule, subset: None, True, True, True, id="a fresh directory"),
        param(holding, False, True, True, id="every pass held"),
        param(recording, False, False, False, id="another fetch recorded"),
        param(
            manifestless,
            False,
            False,
            False,
            id = "an empty directory with no manifest"
        )
    ]
)
def test_a_seed_fills_only_an_absent_directory_or_one_recording_this_fetch(
    data        : Store,
    granules    : list[Granule],
    matched     : bool,
    monkeypatch : MonkeyPatch,
    present     : bool,
    read        : bool,
    ready       : Callable[[Granule, Subset], None],
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that a seed moves in a pass the release holds where the fetch's
    directory does not exist yet, writing the manifest beside it, and
    that it reads no release where the directory already holds every pass,
    records another fetch, or exists empty with no `manifest.json`, which it
    leaves as it stands.
    """
    subset    = around()
    published = tmp_path / "published"
    folder    = published / subset.directory.relative_to(data.root)
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text(subset.manifest)
    (folder / granules[0].name).write_bytes(b"part")
    snapshot = released.snapshot(
        carried = {
            Pack.SWOT_EXPERT: tarred(
                Pack.SWOT_EXPERT,
                folder,
                directory = tmp_path / "tars",
                root      = published
            )
        }
    )

    ready(granules[0], subset)

    layers = OciPuller.pull_layers
    pulled = Mock()

    def pull(
        puller    : OciPuller,
        *args     : object,
        **options : object
    ) -> tuple[dict[str, Path], int]:
        pulled()
        return layers(puller, *args, **options)

    monkeypatch.setattr(OciPuller, "pull_layers", pull)
    seeded = Seeded(
        pack    = Pack.SWOT_EXPERT,
        release = f"snapshot {snapshot.digest[:19]}",
        taken   = 1
    )
    assert subset.seeded(granules[:1]) == (seeded if read else None)
    assert (subset.directory / granules[0].name).is_file() is present
    assert pulled.called is read
    assert Store.matches(subset.directory, subset) is matched


@mark.parametrize(
    ("manifest", "boxed"),
    [("subset", True), ("smoothed", False)],
    ids = ["the Expert file", "the Unsmoothed file"]
)
@mark.usefixtures("data", "service")
def test_a_crossing_keeps_every_line_crossing_the_box_on_the_2_km_grid_alone(
    boxed       : bool,
    manifest    : str,
    monkeypatch : MonkeyPatch,
    request     : FixtureRequest,
    tmp_path    : Path
):
    """
    Asserts that the lookup of a pass's window counts every line crossing
    the box on the Expert file, whose nadir track the pass schedule reads
    across the whole box, and only the lines near a gauge on the Unsmoothed
    file.
    """
    parts   = request.getfixturevalue(manifest)
    seen    = []
    scanned = Reach.scanned

    def recorded(self: Reach, read: Callable, **given: object) -> Window:
        """
        Records whether the scan counts the lines crossing the box.
        """
        seen.append(given.get("boxed", False))

        return scanned(self, read, **given)

    monkeypatch.setattr(Reach, "scanned", recorded)
    parts.crossing(tmp_path, listed(214, served=True, variant=parts.variant))

    assert (parts.boxed, seen) == (boxed, [boxed])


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


@mark.parametrize(
    ("east", "boxed", "south"),
    [(0.0, False, 0), (0.0, True, 0), (0.7, False, 0), (0.7, True, 0), (0.0, True, 2)],
    ids = [
        "a gauge beneath the track",
        "a gauge beneath the track, every line crossing the box",
        "a gauge at the swath's edge",
        "a gauge at the swath's edge, every line crossing the box",
        "a box reaching far past the gauge, every line crossing it"
    ]
)
def test_a_scan_finds_the_window_the_whole_strided_read_finds(
    boxed : bool,
    east  : float,
    south : int
):
    """
    Asserts that a scan reading the middle pixel of every fourth line, and
    then every fourth pixel of the lines that pixel finds alone, finds the
    window the positions of every fourth pixel on every fourth line of the
    whole pass give, on a pass of 900 lines running north over a gauge 10 km
    in reach, whose swath spans 70 km either side of its nadir track, even
    where the gauge lies far enough east of that track that the middle pixel
    never comes within reach, and that with one gauge its second read takes
    a small share of the lines. Where a second gauge lies `south` degrees
    south and further east, the box spans lines far from every gauge, which
    a pass on the 2 km grid still keeps.
    """
    reach = Reach(
        gauges = (
            BAR_HARBOR,
            Position(BAR_HARBOR.latitude - south, BAR_HARBOR.longitude + 1.5 * south)
        ),
        meters = 10_000
    )
    across = degrees(10_000 / Reach.RADIUS) / cos(radians(BAR_HARBOR.latitude))
    latitude, longitude = meshgrid(
        40.0 + 0.01 * arange(900),
        BAR_HARBOR.longitude - east + across * (arange(15) - 7),
        indexing = "ij"
    )
    asked = []

    def read(lines: range, pixels: Mapping[str, range]) -> tuple[ndarray, ndarray]:
        """
        Reads the positions of `lines` and of the pixels of the root, as a
        request to the service answers them, recording what was asked.
        """
        asked.append((lines, pixels[""]))

        return latitude[lines][:, pixels[""]], longitude[lines][:, pixels[""]]

    found = reach.scanned(read, boxed=boxed, lines=900, stride=4, widths={"": 15})
    whole = reach.windowed(
        latitude[::4, ::4],
        longitude[::4, ::4],
        boxed  = boxed,
        lines  = range(0, 900, 4),
        pixels = {"": range(0, 15, 4)}
    )

    assert found == whole
    assert found.lines
    assert [pixels for _, pixels in asked] == [range(7, 8), range(0, 15, 4)]
    assert asked[0][0] == range(0, 900, 4)
    assert south or len(asked[1][0]) < len(asked[0][0]) / 4


@mark.parametrize("variant", [Variant.BASIC, Variant.WINDWAVE])
def test_a_file_no_tar_carries_seeds_nothing_from_a_named_release(variant: Variant):
    """
    Asserts that a fetch of a Level 2 file no release's tar carries seeds
    nothing from a named release and asks `gh` for nothing.
    """
    assert Subset.over(variant=variant).restored(
        Release(publishedAt="2026-10-29T00:00:00Z", tagName="1.1.0")
    ) is None


@mark.parametrize("variant", [Variant.BASIC, Variant.WINDWAVE])
@mark.usefixtures("data")
def test_a_file_no_tar_carries_seeds_nothing_from_the_snapshot(
    granules : list[Granule],
    variant  : Variant
):
    """
    Asserts that a fetch of a Level 2 file no pack carries seeds nothing
    from the pinned snapshot, even where its directory does not exist yet
    and lacks every pass.
    """
    assert Subset.over(variant=variant).seeded(granules[:1]) is None


def test_the_manifest_of_a_fetch_names_only_the_collection_the_file_and_the_reach(
    subset: Subset
):
    """
    Asserts that the manifest a fetch writes holds the collection, the file,
    the reach, and the variables each part keeps alone, and the box rather
    than each gauge's position, so a directory an earlier fetch filled stays
    in place.
    """
    assert subset.model_dump() == {
        "short_name" : "SWOT_L2_LR_SSH_D",
        "variables"  : subset.variables,
        "variant"    : "Expert",
        "version"    : "D",
        "reach"      : {"box": subset.reach.box, "meters": 50_000}
    }


def test_the_opendap_service_describes_every_variable_of_a_pass(answering: Answering):
    """
    Asserts that a pass's DMR names every variable beneath its dataset
    by its path, leaving out the dimensions, whose sizes it reads, and
    the global attributes, and that it is requested beside the pass's own
    address.
    """
    answering(
        OpendapPass,
        reply(
            content = (
                b'<Dataset xmlns="http://xml.opendap.org/ns/DAP/4.0#" name="pass">'
                b'<Dimension name="num_lines" size="4"/>'
                b'<Int32 name="ssh_karin"><Dim name="/num_lines"/></Int32>'
                b'<String name="polarization_karin"/>'
                b'<Attribute name="crid" type="String"><Value>PGD0</Value></Attribute>'
                b"</Dataset>"
            )
        )
    )
    described = OpendapPass.described(f"{OPENDAP}/pass")

    assert described.sizes == {"/num_lines": 4}
    assert described.variables == ("/ssh_karin", "/polarization_karin")
    assert described.url == f"{OPENDAP}/pass"
    assert [call["url"] for call in answering.calls(
        OpendapPass
    )] == [f"{OPENDAP}/pass.dmr"]


def test_the_opendap_session_is_one_per_thread():
    """
    Asserts that each thread reads a session of its own on the OPeNDAP
    service, so two requests in flight never share one, while one thread
    reads the same session each time.
    """
    with ThreadPoolExecutor(2) as workers:
        threaded = workers.submit(OpendapPass.connection).result()

    assert OpendapPass.connection() is OpendapPass.connection()
    assert threaded is not OpendapPass.connection()


def test_the_tracks_of_a_directory_holding_no_part_hold_no_line(
    cores  : ThreadPoolExecutor,
    subset : Subset
):
    """
    Asserts that a directory holding no part yields a tracks table with no
    row in the columns and types `TrackSchema` declares, rather than failing
    on nothing to join.
    """
    tracks = subset.tracks(cores, subset.passes)

    assert tracks.is_empty()
    assert tracks.schema == TrackSchema.empty().schema


def test_the_unsmoothed_lines_are_found_once_for_each_pass(
    cores    : ThreadPoolExecutor,
    service  : Service,
    smoothed : Subset
):
    """
    Asserts that the positions of an Unsmoothed pass are requested once for
    each pass rather than once for each track, since the file's grid follows
    each pass's own timing, so two cycles of one pass request them twice,
    and that each pass's DMR is requested once, its own request taking the
    one its lookup read.
    """
    passes = [
        *listed(214, served=True, variant=Variant.UNSMOOTHED),
        *listed(214, cycle_number=30, served=True, variant=Variant.UNSMOOTHED)
    ]

    dict(fetched(cores, smoothed, passes, threads=2))

    stems = sorted(map(stem, passes))

    assert sorted(
        name
        for name, constraint in service.asked
        if constraint.startswith("/left/latitude[")
    ) == stems
    assert sorted(name for name, constraint in service.asked if not constraint) == stems


@mark.parametrize(
    "held, evidence",
    [
        param({}, None, id="the same file"),
        param({"counter": 2}, Evidence.COUNTER, id="another counter"),
        param({"crid": "PIC0"}, Evidence.CRID, id="another crid"),
        param({"counter": 2, "crid": "PIC0"}, Evidence.CRID, id="both")
    ]
)
def test_a_granule_names_what_shows_its_file_revises_a_part_of_its_pass(
    evidence : Evidence | None,
    held     : dict[str, object]
):
    """
    Asserts that a listed file reads as revising the part kept of an older
    file of the same pass by its CRID wherever the two CRIDs differ, by
    its product counter where only the counters do, and as revising nothing
    where the part was made of this very file.
    """
    kept_file = Granule.model_validate(result(**held))

    assert Granule.model_validate(result()).revises(Path(kept_file.name)) == evidence
