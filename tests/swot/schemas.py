"""
Pins the records a SWOT fetch reads and sends, covering what a granule
reads out of the listing, which passes a directory still lacks, the request
a fetch records and sends to Harmony, where each download lands, and the
samples a subset holds inside the box.
"""

from common.granules    import Harmony, listed, result, subset
from concurrent.futures import Future
from datetime           import UTC, date, datetime
from os                 import environ
from pathlib            import Path
from polars             import DataFrame, col, read_parquet
from polars.exceptions  import InvalidOperationError
from polars.testing     import assert_frame_equal
from pydantic           import ValidationError
from pytest             import MonkeyPatch, fixture, mark, raises
from xarray             import open_dataset

from tidemark.pipeline.config import PipelineConfig, Quality, Span
from tidemark.storage.cache   import Store
from tidemark.swot.frames     import Held, SampleSchema
from tidemark.swot.schemas    import Granule, Listing, Subset

SPAN = Span(date(2025, 3, 4), date(2025, 3, 6))


class Stopped(Harmony):
    """
    Stands in for a Harmony client whose every download stops partway, after
    writing part of a file into the directory it was given.
    """

    def download_batch(
        self,
        jobs      : list[str],
        *,
        directory : str
    ) -> dict[str, list[Future]]:
        """
        Writes a truncated file into `directory` and answers each job with a
        download that failed.
        """
        (Path(directory) / "36097_partial_subsetted.nc").write_bytes(b"\x89HDF")
        failed = Future()
        failed.set_exception(ConnectionError("the connection dropped"))

        return {job: [failed] for job in jobs}


@fixture
def fetch(data: Store) -> Subset:
    """
    Builds the request for `SPAN` over the default settings, creating its
    directory under the test's own data root.
    """
    request = Subset.over(PipelineConfig(), SPAN)
    request.prepare()

    return request


@fixture
def granules() -> list[Granule]:
    """
    Lists three passes of one cycle as the listing reads them.
    """
    return listed(214, 242, 270)


@fixture
def samples(fetch: Subset) -> DataFrame:
    """
    Reads what the fetch keeps of the default subset written into its
    directory.
    """
    return fetch.read(subset(fetch.directory / "pass.nc"))


def test_a_download_lands_each_subset_under_its_granules_file(
    fetch    : Subset,
    granules : list[Granule]
):
    """
    Asserts that each subset lands under the name NASA archives its granule
    by, that nothing of the temporary directory is left behind, and that
    `harmony-py` wrote with its printing turned off.
    """
    client = Harmony(granules)

    fetch.download(client, granules)

    assert sorted(path.name for path in fetch.directory.iterdir()) == sorted(
        ["manifest.json", *(granule.file for granule in granules)]
    )
    assert client.verbose == ["FALSE"]
    assert "VERBOSE" not in environ


def test_a_download_stopped_partway_leaves_nothing_behind(
    fetch    : Subset,
    granules : list[Granule]
):
    """
    Asserts that a download failing after it wrote part of a file reaches
    the caller, leaves no file under any granule's name, and takes the
    temporary directory with it.
    """
    with raises(ConnectionError, match="dropped"):
        fetch.download(Stopped(granules), granules)

    assert [path.name for path in fetch.directory.iterdir()] == ["manifest.json"]


def test_a_flag_code_the_file_does_not_name_fails_the_read(fetch: Subset):
    """
    Asserts that a flag holding a code its `flag_values` never declare fails
    the read rather than reading as empty, so a change to the flags the
    product publishes stops the fetch that meets it.
    """
    with open_dataset(
        subset(fetch.directory / "pass.nc"),
        engine = "h5netcdf"
    ) as granule:
        drifted = granule.load()

    drifted["rain_flag"].values[:] = 7
    drifted.to_netcdf(fetch.directory / "drifted.nc", engine="h5netcdf")

    with raises(InvalidOperationError, match="incomplete mapping"):
        fetch.read(fetch.directory / "drifted.nc")


def test_a_granule_reads_its_pass_out_of_the_listing():
    """
    Asserts that a granule reads its cycle, pass, CRID, file name, id, and
    time span out of the UMM record the search returns.
    """
    granule = Granule.model_validate(result(crid="PID0"))

    assert (
        granule.cycle_number, granule.pass_number, granule.crid
    ) == (29, 214, "PID0")
    assert granule.file.startswith("SWOT_L2_LR_SSH_Expert_029_214_")
    assert granule.file.endswith("_PID0_02.nc")
    assert granule.identifier == "G029214-POCLOUD"
    assert granule.start == datetime(2025, 3, 4, 1, 13, 58, 180000, tzinfo=UTC)
    assert granule.end > granule.start
    assert granule.stem == granule.file.removesuffix(".nc")


def test_a_listing_leaves_out_the_passes_a_directory_holds(
    fetch    : Subset,
    granules : list[Granule]
):
    """
    Asserts that only the passes whose file is missing count as absent.
    """
    (fetch.directory / granules[1].file).touch()

    assert fetch.absent(Listing(granules)) == [granules[0], granules[2]]


def test_a_listing_searches_with_the_request_it_is_given(
    fetch       : Subset,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the search sends the collection, its version, the box, and
    the span under the keywords `earthaccess.search_data` reads.
    """
    sent = {}

    def search(**given: object) -> list[dict]:
        """
        Records what the search sent and answers with one granule.
        """
        sent.update(given)
        return [result()]

    monkeypatch.setattr("tidemark.swot.schemas.search_data", search)

    assert [granule.pass_number for granule in Listing.searched(fetch)] == [214]
    assert sent == {
        "bounding_box" : PipelineConfig().bounding_box,
        "short_name"   : "SWOT_L2_LR_SSH_EXPERT_D",
        "temporal"     : SPAN,
        "version"      : "D"
    }


def test_a_request_fills_a_directory_per_collection_and_span(data: Store):
    """
    Asserts that a fetch lands under the collection's directory in
    `data/swot/`, named for its span, with the table beside the subsets.
    """
    request = Subset.over(PipelineConfig(), SPAN)

    collection = data.root / "swot" / "SWOT_L2_LR_SSH_EXPERT_D"

    assert request.directory == collection / SPAN.name
    assert request.table == request.directory / "samples.parquet"


@mark.parametrize(("count", "requests"), [(1, 1), (100, 1), (101, 2), (250, 3)])
def test_a_download_names_no_more_than_a_hundred_granules_a_request(
    count    : int,
    fetch    : Subset,
    requests : int
):
    """
    Asserts that the absent passes are split across as many requests as a
    hundred to each takes, and that every one of them lands.
    """
    granules = listed(*range(count))
    client   = Harmony(granules)

    fetch.download(client, granules)

    assert len(client.submitted) == requests
    assert max(len(request.granule_id) for request in client.submitted) <= 100
    assert len(fetch.passes) == count


def test_a_request_keeps_every_variable_the_samples_table_reads():
    """
    Asserts that the request names every product variable the samples table
    reads, sorted, and none of the coordinates or attributes.
    """
    request = Subset.over(PipelineConfig(), SPAN)

    assert request.variables == SampleSchema.held(Held.VARIABLE)
    assert request.variables == sorted(request.variables)
    assert {"crid", "latitude", "longitude"}.isdisjoint(request.variables)


def test_a_request_refuses_a_span_that_ends_before_it_starts():
    """
    Asserts that a span running backward is refused before anything is
    searched or written.
    """
    with raises(ValidationError, match="ends on or after"):
        Subset.over(PipelineConfig(), Span(SPAN.end, SPAN.start))


def test_a_subset_keeps_only_the_samples_inside_the_box(samples: DataFrame):
    """
    Asserts that a read keeps the six samples inside the box, leaving out
    the pixel west of it, the line north of it, and the pixel carrying no
    position, and reads the longitudes from -180 to 180 degrees.
    """

    assert samples["ssh_karin_2"].to_list() == [0.0, 1.0, 3.0, 4.0, 5.0, 7.0]
    assert samples["longitude"].to_list() == [-68.0, -67.5, -67.0, -68.0, -67.5, -67.0]
    assert samples["latitude"].to_list() == [44.0] * 3 + [45.0] * 3


def test_a_subset_names_each_flag_and_bands_each_quality(samples: DataFrame):
    """
    Asserts that each flag declared through `flag_values` reads as its name
    and each quality flag keeps its integer beside the band it falls in, at
    the integers on either side of each band's edge.
    """

    assert samples["rain_flag"].to_list() == ["no_rain"] * 3 + ["probable_rain"] * 3
    assert samples["height_cor_xover_qual"].to_list() == ["good"] * 3 + ["suspect"] * 3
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


def test_a_subset_names_its_pass_and_ellipsoid_on_every_row(fetch: Subset):
    """
    Asserts that every row carries the pass's cycle, pass, and CRID and the
    ellipsoid the file names, and the instant of its own line in UTC.
    """
    samples = fetch.read(subset(fetch.directory / "pass.nc", 30, 285))

    assert (
        samples.select("crid", "cycle_number", "pass_number")
               .unique()
               .rows()
    ) == [("PGD0", 30, 285)]
    assert samples["ellipsoid_semi_major_axis"].unique().to_list() == [6378137.0]
    assert samples["time"].dtype.time_zone == "UTC"
    assert samples["time"].dt.second().to_list() == [0] * 3 + [1] * 3


@mark.network
def test_earthdata_lists_the_passes_over_the_box_by_cycle_pass_and_crid(fetch: Subset):
    """
    Asserts that the live listing for three days in March 2025 names the
    four passes over the box, each on cycle 29 under the `PGD0` release.
    """
    listing = Listing.searched(fetch)

    assert [granule.pass_number for granule in listing] == [214, 242, 270, 285]
    assert {(
        granule.cycle_number, granule.crid
    ) for granule in listing} == {(29, "PGD0")}


@mark.parametrize("kind", ["CRID", "ProducerGranuleId"])
def test_a_granule_refuses_a_record_missing_an_identifier(kind: str):
    """
    Asserts that a UMM record carrying no identifier of `kind` is refused as
    a validation error at the `Identifiers` list it was looked for in.
    """
    record                 = result()
    granule                = record["umm"]["DataGranule"]
    granule["Identifiers"] = [
        entry for entry in granule["Identifiers"] if entry["IdentifierType"] != kind
    ]

    with raises(ValidationError) as refused:
        Granule.model_validate(record)

    assert [(error["loc"], error["type"]) for error in refused.value.errors()] == [
        (("umm", "DataGranule", "Identifiers"), "string_type")
    ]


def test_harmony_is_asked_for_each_granule_cut_to_the_box_and_the_variables(
    granules: list[Granule]
):
    """
    Asserts that the Harmony request names the collection, the box, the
    variables, and each granule by its Earthdata id.
    """
    request = Subset.over(PipelineConfig(), SPAN).requested(granules)

    assert request.collection.id == "SWOT_L2_LR_SSH_EXPERT_D"
    assert request.granule_id == [granule.identifier for granule in granules]
    assert request.spatial == PipelineConfig().bounding_box
    assert request.variables == SampleSchema.held(Held.VARIABLE)


def test_the_samples_table_holds_every_pass_the_directory_holds(fetch: Subset):
    """
    Asserts that the table written beside the subsets holds each pass's
    samples in the order of the files, in the columns `SampleSchema`
    declares, and reads back as written.
    """
    for pass_number in (242, 214):
        subset(fetch.directory / f"SWOT_{pass_number}.nc", pass_number=pass_number)

    written = fetch.write()

    assert written.columns == SampleSchema.columns()
    assert written["pass_number"].unique(maintain_order=True).to_list() == [214, 242]
    assert written.height == 12
    assert written.filter(col("ssh_karin_2_quality") == Quality.BAD).height == 2
    assert fetch.table.is_file()
    assert_frame_equal(read_parquet(fetch.table), written)
