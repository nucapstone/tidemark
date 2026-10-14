"""
Pins the records a fetch of AVISO's SWOT Level 3 Unsmoothed product reads
and keeps, covering which passes the THREDDS catalog listing keeps, the
run of lines a pass keeps, what a part holds as the product stores it, the
samples a part holds, and what `tidemark fetch swot l3` prints.
"""

from collections.abc import Iterator, Sequence
from common.cli      import invoke
from common.services import Answered
from numpy           import arange, array, full, int32, repeat, tile, uint8
from pathlib         import Path
from polars          import read_parquet
from pydap.model     import BaseType, DatasetType
from pytest          import MonkeyPatch, approx, fixture, mark, param
from requests        import ConnectionError as Unreachable
from xarray          import open_dataset

from tidemark.credentials.logins import AvisoLogin
from tidemark.swot               import aviso
from tidemark.swot.aviso         import AvisoPass, AvisoSubset, tracks
from tidemark.swot.frames        import AvisoSampleSchema
from tidemark.swot.schedule      import Schedule
from tidemark.swot.schemas       import Reach

GAUGE = (43.65, -70.25)


def catalog(*hrefs: str, datasets: tuple[str, ...] = ()) -> Answered:
    """
    Writes the THREDDS catalog answer referring to `hrefs` and listing
    `datasets`, in the namespaces AVISO's server writes.
    """
    refs = "".join(
        f'<catalogRef xlink:href="{href}" xlink:title="x"/>' for href in hrefs
    )
    files = "".join(f'<dataset name="f" urlPath="{path}"/>' for path in datasets)

    return Answered(
        content = (
            '<catalog xmlns="http://www.unidata.ucar.edu/namespaces/thredds/'
            'InvCatalog/v1.0" xmlns:xlink="http://www.w3.org/1999/xlink">'
            f'<dataset name="root">{refs}{files}</dataset></catalog>'
        ).encode()
    )


def path(cycle: int, number: int, stream: str = "forward") -> str:
    """
    Spells the path the catalog gives a pass's file.
    """
    return (
        f"{AvisoPass.folder}/{stream}/cycle_{cycle:03d}/SWOT_L3_LR_SSH_Unsmoothed_"
        f"{cycle:03d}_{number:03d}_20260628T223205_20260628T232250_v3.0.nc"
    )


def remote(
    latitudes : list[float],
    *,
    flags     : Sequence[int | str] = ("0", "3", "101"),
    longitude : float               = -70.25
) -> DatasetType:
    """
    Builds the pass AVISO's DAP2 service describes, one line per latitude in
    `latitudes` and three pixels across, each pixel 0.01 degrees east of the
    last, with every variable the samples table reads packed as the product
    packs it, and the quality flag's values written as `flags` gives them,
    as text by default, the way pydap hands them back.
    """
    lines   = len(latitudes)
    shape   = (lines, 3)
    grid    = ("num_lines", "num_pixels")
    dataset = DatasetType("pass", attributes={"product_version": "3.0"})
    packed  = {"_FillValue": -2147483647, "scale_factor": 1e-4}

    dataset["latitude"] = BaseType(
        "latitude",
        attributes = {"scale_factor": 1e-5},
        data       = repeat(array(latitudes) * 1e5, 3).reshape(shape).astype(int32),
        dims       = grid
    )
    dataset["longitude"] = BaseType(
        "longitude",
        attributes = {"scale_factor": 1e-5},
        data       = tile((array([0, 0.01, 0.02]) + longitude + 360) * 1e5, (lines, 1))
        .astype(int32),
        dims = grid
    )
    dataset["time"] = BaseType(
        "time",
        attributes = {"units": "seconds since 2000-01-01 00:00:00.0"},
        data       = 836_000_000.0 + arange(lines),
        dims       = ("num_lines",)
    )
    dataset["cross_track_distance"] = BaseType(
        "cross_track_distance",
        attributes = {"units": "km"},
        data       = array([-30.0, -29.75, -29.5]),
        dims       = ("num_pixels",)
    )
    dataset["quality_flag"] = BaseType(
        "quality_flag",
        attributes = {
            "flag_meanings" : "good eclipse not_on_sea",
            "flag_values"   : list(flags)
        },
        data = tile(array([0, 3, 101], dtype=uint8), (lines, 1)),
        dims = grid
    )

    for name in (
        "calibration", "dac", "internal_tide", "mss", "ocean_tide", "ssha_unfiltered"
    ):
        dataset[name] = BaseType(
            name,
            attributes = packed,
            data       = full(shape, 1234, int32),
            dims       = grid
        )

    return dataset


@fixture
def reach() -> Reach:
    """
    Draws the 5 km reach around one gauge near Portland.
    """
    return Reach(gauges=(GAUGE,), meters=5000)


@fixture
def saved(monkeypatch: MonkeyPatch):
    """
    Stands in a saved AVISO+ login, so a fetch of Level 3 passes reaches the
    catalog without one in `~/.netrc`.
    """
    monkeypatch.setattr(AvisoLogin, "saved", lambda self: ("mira", "secret"))


@fixture
def served(monkeypatch: MonkeyPatch) -> Iterator[dict[str, DatasetType]]:
    """
    Replaces the DAP2 client with the passes a test places under their
    `dodsC` address, and yields that mapping.
    """
    passes: dict[str, DatasetType] = {}
    monkeypatch.setattr(aviso, "open_url", lambda url, **_: passes[url])

    yield passes


def test_a_name_reads_its_cycle_and_pass():
    """
    Asserts that a file named as the handbook spells it reads back its cycle
    and its pass, and names the file the part takes.
    """
    found = AvisoPass.named(path(53, 7), "forward")

    assert (found.cycle_number, found.pass_number) == (53, 7)
    assert found.name == path(53, 7).rsplit("/", 1)[1]


def test_a_part_keeps_the_values_as_the_product_stores_them(
    reach    : Reach,
    served   : dict[str, DatasetType],
    tmp_path : Path
):
    """
    Asserts that a part holds every variable on the lines crossing the box
    as the packed integers the product stores, beside the scale and the fill
    value that decode them, and the cycle, the pass, and the version.
    """
    found                 = AvisoPass.named(path(52, 270), "forward")
    served[found.address] = remote([40.0, 43.6, 43.7, 48.0])

    with open_dataset(
        found.subset(AvisoSampleSchema.stored(), tmp_path / found.name, reach),
        decode_times   = False,
        engine         = "h5netcdf",
        mask_and_scale = False
    ) as kept:
        assert kept.sizes["num_lines"] == 2
        assert kept["ssha_unfiltered"].dtype == int32
        assert kept["ssha_unfiltered"].attrs["scale_factor"] == 1e-4
        assert kept["ssha_unfiltered"].attrs["_FillValue"] == -2147483647
        assert {key: kept.attrs[key] for key in ("cycle_number", "pass_number")} == {
            "cycle_number" : 52,
            "pass_number"  : 270
        }


@mark.parametrize(
    "latitudes, expected",
    [
        param([40.0, 41.0, 43.0, 43.5, 44.0, 47.0, 48.0], slice(3, 5), id="crossing"),
        param([10.0, 11.0, 12.0], slice(0, 0), id="far")
    ]
)
def test_the_crossing_keeps_the_lines_near_the_box(
    expected  : slice,
    latitudes : list[float],
    reach     : Reach
):
    """
    Asserts that the lines kept run from the first whose pixels sit within
    the margin of the box to the last, and that a pass far from it keeps
    none.
    """
    assert AvisoPass.crossing(reach=reach, remote=remote(latitudes)) == expected


@mark.parametrize(
    "flags",
    [["0", "3", "101"], [0, 3, 101]],
    ids = ["values as text", "values as integers"]
)
def test_a_part_reads_back_as_samples_within_reach(
    flags    : list[int] | list[str],
    reach    : Reach,
    served   : dict[str, DatasetType],
    tmp_path : Path
):
    """
    Asserts that the samples read out of a part sit within reach, carry
    the name its `flag_meanings` gives each quality value, whether the
    part carries the flag's values as text, as pydap hands them back, or
    as integers, read longitude from -180 to 180, decode each packed height
    into meters, and pass the schema.
    """
    found                 = AvisoPass.named(path(52, 270), "forward")
    served[found.address] = remote(
        flags     = flags,
        latitudes = [43.63, 43.65, 43.67]
    )

    samples = AvisoSubset(reach=reach).read(
        found.subset(AvisoSampleSchema.stored(), tmp_path / found.name, reach)
    )

    assert AvisoSampleSchema.validate(samples).height == 9
    assert set(samples["quality_flag"]) == {"eclipse", "good", "not_on_sea"}
    assert samples["longitude"].max() < 0
    assert samples["ssha_unfiltered"].unique().to_list() == [approx(0.1234)]
    assert samples["time"].dtype.time_zone == "UTC"


def test_the_fetch_stops_without_a_saved_login(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark fetch swot l3` exits 1 naming the missing entry
    and the task that saves one, before it lists anything.
    """
    monkeypatch.setattr(AvisoLogin, "saved", lambda self: None)
    monkeypatch.setattr(AvisoPass, "listed", classmethod(lambda cls, tracks: []))

    result = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert "No AVISO+ login is saved" in result.reported
    assert "mise run data:login:aviso" in result.reported


@mark.usefixtures("data")
def test_a_failed_pass_leaves_nothing_under_its_name(
    monkeypatch : MonkeyPatch,
    reach       : Reach
):
    """
    Asserts that a pass whose request fails is reported beside its error and
    leaves no file under its own name, whereas a pass that lands sits in the
    directory under the name the catalog gives its file, and that the fetch
    leaves no `.partial` directory behind.
    """
    subset = AvisoSubset(reach=reach)
    subset.directory.mkdir(parents=True)
    passes = [
        AvisoPass.named(path(52, 270), "forward"),
        AvisoPass.named(path(52, 313), "forward")
    ]

    def written(self: AvisoPass, names: list[str], part: Path, reach: Reach) -> Path:
        """
        Writes a stand-in part for every pass but 313, whose request fails
        as a refused connection does.
        """
        if self.pass_number == 313:
            raise Unreachable("refused")

        part.write_bytes(b"part")

        return part

    monkeypatch.setattr(AvisoPass, "subset", written)

    outcome = {found.pass_number: error for found, error in subset.fetched(passes, 2)}

    assert outcome[270] is None
    assert isinstance(outcome[313], Unreachable)
    assert [p.name for p in subset.passes] == [passes[0].name]
    assert sorted(path.name for path in subset.directory.iterdir()) == [passes[0].name]


def test_the_listing_keeps_covered_tracks_on_the_nominal_orbit(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the listing keeps only the passes on the tracks it is
    given, leaves out the daily orbit, whose pass numbers name other tracks,
    a catalog that is not a cycle's, and a dataset that is not a NetCDF
    file, and takes a pass's `reproc` file over its `forward` file.
    """
    answers = {
        "forward": catalog(
            "cycle_052/catalog.xml",
            "cycle_577/catalog.xml",
            "latest/catalog.xml"
        ),

        "forward/cycle_052": catalog(
            datasets = (
                path(52, 270),
                path(52, 313),
                path(52, 99),
                path(52, 270).replace(".nc", ".nc.md5")
            )
        ),

        "forward/cycle_577" : catalog(datasets=(path(577, 270),)),
        "reproc"            : catalog("cycle_052/catalog.xml"),
        "reproc/cycle_052"  : catalog(datasets=(path(52, 313, "reproc"),))
    }
    monkeypatch.setattr(
        AvisoPass,
        "answered",
        classmethod(
            lambda cls, url: answers[url.split(f"{cls.folder}/")[1].rsplit("/", 1)[0]]
        )
    )

    listing = AvisoPass.listed([270, 313])

    assert [(p.cycle_number, p.pass_number, p.stream) for p in listing] == [
        (52, 270, "forward"),
        (52, 313, "reproc")
    ]


@mark.usefixtures("data", "saved", "threaded")
def test_the_fetch_writes_the_table_and_prints_its_tally(
    monkeypatch : MonkeyPatch,
    served      : dict[str, DatasetType]
):
    """
    Asserts that `tidemark fetch swot l3` fetches each listed pass, writes
    the samples table beside the parts within 10 km of the Portland gauge,
    and prints the tally line.
    """
    found                 = AvisoPass.named(path(52, 270), "forward")
    served[found.address] = remote([43.6, 43.65, 43.7])
    monkeypatch.setattr(AvisoPass, "listed", classmethod(lambda cls, tracks: [found]))
    result = invoke("fetch", "swot", "l3")

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Listed 1 passes over the box around every gauge's 10 km reach"
    )
    assert read_parquet(AvisoSubset.over().table).height == 9


def test_the_tracks_are_the_ones_the_schedule_covers():
    """
    Asserts that the fetch keeps the pass numbers whose swath covers a gauge
    in the pass schedule the package ships.
    """
    assert tracks() == sorted(Schedule.shipped().covering.to_list())


@mark.usefixtures("data", "saved")
def test_the_fetch_refuses_where_the_catalog_lists_no_pass(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark fetch swot l3` exits 1 naming the reach where
    AVISO's catalog lists no pass on a covering track, writing nothing.
    """
    monkeypatch.setattr(AvisoPass, "listed", classmethod(lambda cls, tracks: []))

    result = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert result.reported == (
        "AVISO's catalog lists no Level 3 Unsmoothed pass over the box around every "
        "gauge's 10 km reach"
    )
    assert not AvisoSubset.over().directory.exists()


@mark.usefixtures("data", "saved")
def test_the_fetch_names_a_catalog_that_does_not_answer(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark fetch swot l3` exits 1 with one line naming the
    error where AVISO's catalog does not answer, rather than a traceback.
    """
    def unanswered(cls: type[AvisoPass], tracks: list[int]) -> list[AvisoPass]:
        """
        Fails as a connection the server resets does.
        """
        raise Unreachable("Connection reset by peer")

    monkeypatch.setattr(AvisoPass, "listed", classmethod(unanswered))

    result = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert result.reported == (
        "AVISO's catalog could not be read (ConnectionError), so no Level 3 Unsmoothed "
        "pass was fetched"
    )


@mark.usefixtures("data", "saved", "threaded")
def test_the_fetch_removes_a_part_the_catalog_no_longer_lists(
    monkeypatch : MonkeyPatch,
    served      : dict[str, DatasetType]
):
    """
    Asserts that a Level 3 part whose file the catalog no longer lists is
    removed by the next fetch, so the table never reads a pass the listing
    has dropped.
    """
    found   = AvisoPass.named(path(52, 270), "forward")
    dropped = AvisoPass.named(path(52, 313), "forward")
    subset  = AvisoSubset.over()
    subset.prepare()
    (subset.directory / dropped.name).write_bytes(b"a part of a dropped pass")
    served[found.address] = remote([43.6, 43.65, 43.7])
    monkeypatch.setattr(AvisoPass, "listed", classmethod(lambda cls, tracks: [found]))

    assert invoke("fetch", "swot", "l3").code == 0
    assert [part.name for part in subset.passes] == [found.name]
