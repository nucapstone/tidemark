"""
Pins the records a fetch of AVISO's SWOT Level 3 Unsmoothed product reads
and keeps, covering which passes the THREDDS catalog listing keeps, the run
of lines a pass keeps, each answer cut short being sent again, what a part
holds as the product stores it, the samples a part holds, the seed of each
pass a release carries, what `tidemark fetch swot l3` prints, and what the
pipeline adds to each part ahead of a release.
"""

from collections.abc      import Iterator, Sequence
from common.cli           import invoke
from common.coast         import coasted
from common.granules      import aviso_path, fetched, kin, ledger, level3, listed, whole
from common.releases      import Releasing, tarred
from common.samples       import traced
from common.services      import Answered, Answering
from concurrent.futures   import Future, ThreadPoolExecutor
from contextlib           import AbstractContextManager, nullcontext
from datetime             import UTC, datetime
from filecmp              import cmp
from netCDF4              import Dataset as File
from numpy                import arange, array, asarray, full, int32, nan, ndarray, repeat, tile, uint8
from numpy.testing        import assert_array_equal
from pathlib              import Path
from polars               import DataFrame, read_parquet
from polars.testing       import assert_frame_equal
from pydap.model          import BaseType, DatasetType
from pydap.responses.dds  import DDSResponse
from pydap.responses.dods import DODSResponse
from pytest               import MonkeyPatch, Subtests, approx, fixture, mark, param, raises
from re            import findall
from requests      import ConnectionError as Unreachable, HTTPError
from shutil        import copy
from tenacity      import wait
from threading     import Barrier, Event, current_thread, main_thread
from time_machine  import TimeMachineFixture
from types         import SimpleNamespace
from unittest.mock import MagicMock, Mock, call
from xarray        import Dataset, open_dataset

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.pipeline.config   import Level, Variant
from tidemark.sources.credentials.logins import AvisoLogin
from tidemark.sources.storage.releases   import Credit, Pack
from tidemark.sources.storage.store      import Evidence, Fingerprint, Replacement, Replacements, Store
from tidemark.sources.swot               import schemas
from tidemark.sources.swot.aviso         import AvisoPass, AvisoSubset, tracks
from tidemark.sources.swot.corrections   import RESTORED
from tidemark.sources.swot.exceptions    import Truncated
from tidemark.sources.swot.frames        import SampleSchema
from tidemark.sources.swot.samples       import Footer, Samples, Sampling
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Parts, Reach, Subset, Window

pytestmark = [mark.reads(), mark.usefixtures("shelved")]
GAUGE      = (43.65, -70.25)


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


def described(dataset: DatasetType) -> str:
    """
    Writes the DAS of `dataset` as AVISO's THREDDS server writes one, each
    attribute beside its DAP2 type and the file's own under `NC_GLOBAL`.
    pydap's own `DASResponse` writes every number as `%g` does, which rounds
    an integer fill value such as -2147483647 to -2.14748e+09.
    """
    def block(attributes: dict[str, object], name: str) -> str:
        """
        Writes the block of the attributes one variable or the file holds.
        """
        lines = []

        for key, value in attributes.items():
            values = value if isinstance(value, list) else [value]
            kind   = {int: "Int32", str: "String"}.get(type(values[0]), "Float64")
            text   = ", ".join(
                f'"{each}"' if kind == "String" else repr(each) for each in values
            )
            lines.append(f"        {kind} {key} {text};")

        return "\n".join([f"    {name} {{", *lines, "    }"])

    return "\n".join(
        [
            "Attributes {",
            *(block(dict(dataset[name].attributes), name) for name in dataset.keys()),
            block(dict(dataset.attributes), "NC_GLOBAL"),
            "}"
        ]
    )


def remote(
    latitudes   : list[float],
    *,
    flags       : Sequence[int | str] = ("0", "3", "101"),
    longitude   : float               = -70.25,
    pixels      : int                 = 3,
    temporality : str                 = "forward"
) -> DatasetType:
    """
    Builds the pass AVISO's DAP2 service describes, one line per latitude
    in `latitudes` and `pixels` pixels across, each 0.01 degrees east of
    the last, with every variable the samples table reads packed as the
    product packs it, the quality flag's values written as `flags` gives
    them, as text by default, the way pydap hands them back, and the file's
    `temporality` naming the directory the catalog lists it under.
    """
    lines   = len(latitudes)
    shape   = (lines, pixels)
    grid    = ("num_lines", "num_pixels")
    dataset = DatasetType(
        "pass",
        attributes = {"product_version": "3.0", "temporality": temporality}
    )
    packed = {"_FillValue": -2147483647, "scale_factor": 1e-4}

    dataset["latitude"] = BaseType(
        "latitude",
        attributes = {"scale_factor": 1e-5},
        data = repeat(array(latitudes) * 1e5, pixels).reshape(shape).astype(int32),
        dims = grid
    )
    dataset["longitude"] = BaseType(
        "longitude",
        attributes = {"scale_factor": 1e-5},
        data       = tile((0.01 * arange(pixels) + longitude + 360) * 1e5, (lines, 1))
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
        data       = -30.0 + 0.25 * arange(pixels),
        dims       = ("num_pixels",)
    )
    dataset["quality_flag"] = BaseType(
        "quality_flag",
        attributes = {
            "flag_meanings" : "good eclipse not_on_sea",
            "flag_values"   : list(flags)
        },
        data = tile(
            array([0, 3, 101], dtype=uint8),
            (lines, pixels // 3 + 1)
        )[:, :pixels],
        dims = grid
    )

    for name in (
        "calibration", "dac", "internal_tide", "mss",
        "ocean_tide", "ssha_unedited", "ssha_unfiltered"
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
def served(monkeypatch: MonkeyPatch) -> Iterator[dict[str, DatasetType]]:
    """
    Answers every request to the DAP2 service for the passes a test places
    under their `dodsC` address, through the session each thread's requests
    go through, so `AvisoPass.answered` sends each request and reads each
    answer as it does against the server, describing each pass in its `.dds`
    and `.das` answers and answering each `.dods` request with the slices
    its constraint names, each encoded as the server's DAP2 service encodes
    it, and yields that mapping.
    """
    passes: dict[str, DatasetType] = {}

    def get(
        url     : str,
        *,
        headers : dict[str, str] | None,
        params  : dict[str, str],
        stream  : bool,
        timeout : int
    ) -> Answered:
        """
        Answers a `.dds` or a `.das` request with the pass's description,
        and a `.dods` request for the pass under its address with each
        variable its constraint names, cut to the slices beside it.
        """
        if url.endswith(".dds"):
            return Answered(
                content = b"".join(DDSResponse(passes[url.removesuffix(".dds")]))
            )
        if url.endswith(".das"):
            return Answered(text=described(passes[url.removesuffix(".das")]))

        address, _, constraint = url.partition(".dods?")
        stored                 = passes[address]
        answer                 = DatasetType("pass")

        for clause in constraint.split(","):
            name   = clause.partition("[")[0]
            slices = tuple(
                slice(int(first), int(last) + 1, int(stride or 1))
                for first, stride, last in findall(
                    r"\[(\d+):(?:(\d+):)?(\d+)\]",
                    clause
                )
            )
            answer[name] = BaseType(
                name,
                data = asarray(stored[name].data)[slices],
                dims = stored[name].dims
            )

        return Answered(content=b"".join(DODSResponse(answer)))

    monkeypatch.setattr(
        AvisoPass,
        "connection",
        classmethod(lambda cls: SimpleNamespace(get=get))
    )

    yield passes


@fixture
def unstrided(monkeypatch: MonkeyPatch):
    """
    Reads the position of every pixel on every line of a pass, since the
    stand-in passes hold too few lines for the stride of the 250 meter grid.
    """
    monkeypatch.setattr(Variant, "stride", property(lambda variant: 1))


@mark.parametrize("stream", ["forward", "reproc"])
def test_a_name_reads_its_cycle_and_pass(stream: str):
    """
    Asserts that a file named as the handbook spells it reads back its
    cycle, its pass, the directory the catalog lists it under, and the
    instant it begins, and names the file the part takes.
    """
    found = AvisoPass.named(aviso_path(53, 7, stream))

    assert (found.cycle_number, found.pass_number, found.stream) == (53, 7, stream)
    assert found.start == datetime(2026, 6, 28, 22, 32, 5, tzinfo=UTC)
    assert found.name == aviso_path(53, 7, stream).rsplit("/", 1)[1]


@mark.usefixtures("unstrided")
def test_a_part_keeps_the_values_as_the_product_stores_them(
    reach    : Reach,
    served   : dict[str, DatasetType],
    tmp_path : Path
):
    """
    Asserts that a part holds every variable on the lines within reach of
    the gauge as the packed integers the product stores, beside the scale
    and the fill value that decode them, compressed with deflate at level
    4 and the byte shuffle, and the cycle, the pass, the version, and the
    `temporality` its file carries.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([40.0, 43.6, 43.7, 48.0])

    with open_dataset(
        AvisoSubset.written(
            found.subset(SampleSchema.stored(Level.L3), reach),
            tmp_path / found.name
        ),
        decode_times   = False,
        engine         = "netcdf4",
        mask_and_scale = False
    ) as kept:
        assert kept.sizes["num_lines"] == 2
        assert kept["ssha_unfiltered"].dtype == int32
        assert kept["ssha_unfiltered"].attrs["scale_factor"] == 1e-4
        assert kept["ssha_unfiltered"].attrs["_FillValue"] == -2147483647
        assert {
            key: kept["ssha_unfiltered"].encoding[key]
            for key in ("complevel", "shuffle", "zlib")
        } == {"complevel": 4, "shuffle": True, "zlib": True}
        assert {
            key: kept.attrs[key]
            for key in ("cycle_number", "pass_number", "product_version", "temporality")
        } == {
            "cycle_number"    : 52,
            "pass_number"     : 270,
            "product_version" : "3.0",
            "temporality"     : "forward"
        }


@mark.usefixtures("served")
def test_the_box_holds_every_sample_within_reach(
    reach  : Reach,
    served : dict[str, DatasetType]
):
    """
    Asserts that the lines and the pixels a pass keeps, found from positions
    eight lines and eight pixels apart, hold every pixel within reach of the
    gauge while leaving out most of a pass that runs well past it.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote(
        latitudes = list(43.40 + 0.01 * arange(48)),
        longitude = -70.37,
        pixels    = 24
    )
    stored = served[found.address]
    near   = reach.near(
        *(AvisoPass.decoded(stored[name]) for name in ("latitude", "longitude"))
    )
    window        = found.boxed(reach, stored)
    rows, columns = near.nonzero()

    assert set(rows) <= set(window.lines)
    assert set(columns) <= set(window.pixels[""])
    assert len(window.lines) * len(window.pixels[""]) < near.size / 2


def test_a_part_holding_a_variable_dropped_reads_as_plain(
    derivable : Path,
    reach     : Reach,
    shore     : Coastline
):
    """
    Asserts that a part holding what `added` names beside a variable
    `dropped` names reads as plain, so `unmodified` names it in a tar.
    """
    AvisoSubset(reach=reach).derived(shore, derivable)

    with File(derivable, "a") as part:
        part.createVariable("height", "f4", part["latitude"].dimensions)

        assert AvisoSubset.plain(part)


@mark.usefixtures("served")
def test_a_pass_far_from_every_gauge_keeps_no_box(
    reach  : Reach,
    served : dict[str, DatasetType]
):
    """
    Asserts that a pass whose positions all lie far from the gauge finds no
    line and no pixel to keep.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([10.0, 11.0, 12.0])

    assert found.boxed(reach, served[found.address]) == Window(range(0), {"": range(0)})


@mark.parametrize(
    "answers, outcome, waits",
    [
        param(["whole"], nullcontext(), [], id="whole on its first attempt"),
        param(
            ["one byte short", "whole"],
            nullcontext(),
            [1],
            id = "one byte short and then whole"
        ),
        param(
            ["empty", "inside its DDS", "at its data line", "one byte short", "whole"],
            nullcontext(),
            [1, 2, 4, 8],
            id = "every cut before whole"
        ),
        param(
            ["one byte short"] * 10,
            raises(Truncated, match="ending before the data its DDS names"),
            [1, 2, 4, 8, 16, 32, 64, 120, 120],
            id = "still one byte short when patience stops"
        ),
        param(
            ["a 404"],
            raises(HTTPError, match="404"),
            [],
            id = "an error status raises at once, its body never decoded"
        ),
        param(
            ["undecodable"],
            raises(Exception, check=lambda error: not isinstance(error, Truncated)),
            [],
            id = "a whole answer no parser reads raises at once"
        )
    ]
)
def test_a_dods_answer_cut_short_is_sent_again_until_it_decodes_whole(
    answering   : Answering,
    answers     : list[str],
    monkeypatch : MonkeyPatch,
    outcome     : AbstractContextManager[object],
    waited      : list[float],
    waits       : list[float]
):
    """
    Asserts that a `.dods` answer AVISO cuts short, empty, inside its
    DDS, at its `Data:` line, or partway through its data, is sent again
    as a refused request is and read from the first answer holding every
    byte, each variable as the pass stores it beside the attributes its
    description gives it, and that one still cut short on the tenth attempt
    raises `Truncated` with no eleventh request sent, the host closing after
    each for a wait drawn from a window that starts at 1 s and doubles with
    each refusal up to 2 minutes, whereas a whole answer no parser reads
    raises pydap's own error and an error status raises `HTTPError` with its
    body never decoded, each on its first attempt.
    """
    monkeypatch.setattr(wait.random, "uniform", lambda low, high: high)
    stored = remote([43.65, 43.66])
    names  = list(stored.keys())
    found  = AvisoPass.named(aviso_path(52, 270))
    body   = b"".join(DODSResponse(stored))
    marker = body.index(b"\nData:\n")
    bodies = {
        "a 404"            : Answered(
            reason      = "Not Found",
            status_code = 404,
            text        = "Not Found"
        ),
        "at its data line" : Answered(content=body[:marker]),
        "empty"            : Answered(),
        "inside its DDS"   : Answered(content=body[: marker // 2]),
        "one byte short"   : Answered(content=body[:-1]),
        "undecodable"      : Answered(content=b"Datum" + body.removeprefix(b"Dataset")),
        "whole"            : Answered(content=body)
    }
    answering(AvisoPass, *(bodies[answer] for answer in answers))

    with outcome:
        answer = found.requested(names, stored)

        assert {
            name: (asarray(answer[name].data).tolist(), dict(answer[name].attributes))
            for name in answer.keys()
        } == {
            name: (asarray(stored[name].data).tolist(), dict(stored[name].attributes))
            for name in names
        }

    assert [sent["url"] for sent in answering.calls(AvisoPass)] == [
        f"{found.address}.dods?{','.join(names)}"
    ] * len(answers)
    assert waited == approx(waits)


@mark.parametrize(
    "flags",
    [["0", "3", "101"], [0, 3, 101]],
    ids = ["values as text", "values as integers"]
)
@mark.usefixtures("unstrided")
def test_a_part_reads_back_as_samples_within_reach(
    flags    : list[int] | list[str],
    reach    : Reach,
    served   : dict[str, DatasetType],
    shore    : Coastline,
    tmp_path : Path
):
    """
    Asserts that the samples read out of a part sit within reach, carry
    the name its `flag_meanings` gives each quality value, whether the
    part carries the flag's values as text, as pydap hands them back,
    or as integers, read longitude from -180 to 180, decode each packed
    height into meters, read each cross-track distance the product gives in
    kilometers in meters, name the level and the file, and pass the schema
    once each is measured from the coastline.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote(
        flags     = flags,
        latitudes = [43.63, 43.65, 43.67]
    )

    samples = AvisoSubset(reach=reach).read(
        AvisoSubset.written(
            found.subset(SampleSchema.stored(Level.L3), reach),
            tmp_path / found.name
        )
    )

    assert SampleSchema.validate(shore.measured(samples)).height == 9
    assert set(samples["quality_flag"]) == {"eclipse", "good", "not_on_sea"}
    assert (
        samples.select("level", "file")
               .unique()
               .rows()
    ) == [(Level.L3, Variant.UNSMOOTHED)]
    assert (
        samples["cross_track_distance"]
        .unique()
        .sort()
        .to_list()
    ) == [-30_000.0, -29_750.0, -29_500.0]
    assert samples["longitude"].max() < 0
    assert samples["ssha_unfiltered"].unique().to_list() == [approx(0.1234)]
    assert samples["time"].dtype.time_zone == "UTC"


@mark.usefixtures("unstrided")
def test_a_part_rewritten_under_its_name_with_other_bytes_is_staged_again(
    reach  : Reach,
    served : dict[str, DatasetType],
    shore  : Coastline
):
    """
    Asserts that a Level 3 part replaced under its own name by a file
    holding other bytes, as the `reproc` file of a pass carries the name its
    `forward` file does, is read into its samples file again from the new
    bytes, since each file records the SHA-256 of the part it was read from
    rather than the part's name or the time it was written.
    """
    forward = AvisoPass.named(aviso_path(32, 120))
    reproc  = AvisoPass.named(aviso_path(32, 120, "reproc"))
    served[forward.address] = remote([43.63, 43.65, 43.67])
    served[reproc.address]  = remote([43.63, 43.65, 43.67], longitude=-70.24)
    table = Samples(
        coastline  = shore,
        expert     = Subset.over(variant=Variant.EXPERT),
        level3     = AvisoSubset(reach=reach),
        unsmoothed = Subset.over(variant=Variant.UNSMOOTHED)
    )
    table.level3.prepare()
    part = table.level3.directory / forward.name
    read = []

    with ThreadPoolExecutor(1) as cores:
        for found in (forward, reproc):
            AvisoSubset.written(
                found.subset(SampleSchema.stored(Level.L3), reach),
                part
            )
            table.update(cores)
            read.append(read_parquet(table.tables)["longitude"].min())

    assert reproc.name == forward.name
    assert read == approx([-70.25, -70.24])
    assert Footer.read(table.table(part)).records({"part": Fingerprint.digest(part)})


@mark.usefixtures("unstrided")
def test_the_samples_manifest_names_every_definition_a_read_of_any_level_runs(
    reach  : Reach,
    served : dict[str, DatasetType],
    shore  : Coastline
):
    """
    Asserts that `Sampling.definitions` names exactly the `tidemark`
    functions staging a part of each file calls, a Level 2 Expert part, a
    Level 2 Unsmoothed part joining the Expert part of its pass, and a Level
    3 part, beside the class holding each method among them and each class
    the samples schema or a fetch record inherits, and the functions a read
    calls only on a reach's first read or for a position within a relative
    `Reach.TOLERANCE` of `meters`, so a read calling a function the list
    leaves out fails here.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.63, 43.65, 43.67])
    level3                = AvisoSubset(reach=reach)
    expert                = Subset.over(variant=Variant.EXPERT)
    smoothed              = Subset.over(variant=Variant.UNSMOOTHED)
    granule, *_           = listed(214)

    folder = Samples.folder()

    for parts in (expert, level3, smoothed):
        parts.directory.mkdir(parents=True)

    folder.mkdir()

    staged = [
        (
            level3,
            AvisoSubset.written(
                found.subset(SampleSchema.stored(Level.L3), reach),
                level3.directory / found.name
            )
        ),
        *(
            (
                parts,
                whole(parts.directory / kin(granule, variant).name, variant=variant)
            )
            for parts, variant in (
                (expert, Variant.EXPERT),
                (smoothed, Variant.UNSMOOTHED)
            )
        )
    ]

    called = set().union(
        *(
            traced(
                lambda: parts.staged(shore, part, {}, folder / f"{part.stem}.parquet")
            )
            for parts, part in staged
        )
    )
    declared = {
        f"{record.__module__}:{record.__qualname__}"
        for record in (*SampleSchema.__mro__, *AvisoSubset.__mro__, *Subset.__mro__)
        if record.__module__.startswith("tidemark.")
    }

    assert {
        *called,
        "tidemark.analysis.geodesy.sphere:Position.separation",
        "tidemark.sources.swot.schemas:Reach.distances",
        "tidemark.sources.swot.schemas:Reach.tree",
        *declared,
        *(name.rpartition(".")[0] for name in called if "." in name.partition(":")[2])
    } == set(Sampling.definitions)


@mark.usefixtures("saved")
def test_each_thread_holds_a_session_sending_the_login_over_https():
    """
    Asserts that the session a thread opens on AVISO's server carries the
    login `AvisoLogin.saved` reads, on an address served over HTTPS.
    """
    assert AvisoPass.opened.__wrapped__(1).auth == ("mira", "secret")
    assert AvisoPass.service.startswith("https://")


@mark.usefixtures("data")
def test_every_part_is_built_on_a_thread_and_written_on_the_pool_settling_it(
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    reach       : Reach,
    subtests    : Subtests
):
    """
    Asserts that a fetch imports `netCDF4` on the thread that runs it before
    any part is built, and that the threads of its pool build each part in
    memory, whereas the pool settling parts writes each one, as a worker
    process imports `netCDF4` on the one thread writing there.
    """
    subset  = AvisoSubset(reach=reach)
    passes  = [AvisoPass.named(aviso_path(52, number)) for number in (7, 270, 313)]
    built   = set()
    loaded  = []
    written = []
    subset.directory.mkdir(parents=True)

    def imported(name: str):
        """
        Records the module named, the thread importing it, and how many
        threads have built a part by then.
        """
        loaded.append((name, current_thread(), len(built)))

    def wrote(path: Path, *, engine: str):
        """
        Writes a stand-in part's bytes to `path`, recording the thread that
        writes them.
        """
        written.append(current_thread().name)
        path.write_bytes(b"part")

    def part(self: AvisoPass, names: list[str], reach: Reach) -> Mock:
        """
        Builds a stand-in part, recording the thread that builds it.
        """
        built.add(current_thread())

        return Mock(to_netcdf=wrote)

    monkeypatch.setattr(AvisoPass, "subset", part)
    monkeypatch.setattr(schemas, "import_module", imported)

    assert dict(fetched(cores, subset, passes, threads=3)) == dict.fromkeys(passes)
    assert (loaded, main_thread() in built) == ([("netCDF4", main_thread(), 0)], False)
    assert len(written) == 3

    for name in written:
        with subtests.test(name=name):
            assert name.startswith("cores")


@mark.parametrize("failing", ["subset", "written"])
@mark.usefixtures("data")
def test_a_failed_pass_leaves_nothing_under_its_name(
    cores       : ThreadPoolExecutor,
    failing     : str,
    monkeypatch : MonkeyPatch,
    reach       : Reach
):
    """
    Asserts that a pass whose request or whose write fails is reported
    beside its error and leaves no file under its own name, whereas a pass
    that lands sits in the directory under the name the catalog gives its
    file, and that the fetch leaves no `.partial` directory behind.
    """
    subset = AvisoSubset(reach=reach)
    subset.directory.mkdir(parents=True)
    passes = [
        AvisoPass.named(aviso_path(52, 270)),
        AvisoPass.named(aviso_path(52, 313))
    ]

    def built(self: AvisoPass, names: list[str], reach: Reach) -> Dataset:
        """
        Builds a stand-in part carrying its pass number, where the request
        for pass 313 fails as a refused connection does when the case fails
        the request.
        """
        if self.pass_number == 313 and failing == "subset":
            raise Unreachable("refused")

        return Dataset(attrs={"pass_number": self.pass_number})

    def written(part: Dataset, path: Path) -> Path:
        """
        Writes a stand-in part's bytes to `path`, where the write of pass
        313 fails as a refused connection does.
        """
        if part.attrs["pass_number"] == 313:
            raise Unreachable("refused")

        path.write_bytes(b"part")

        return path

    monkeypatch.setattr(AvisoPass, "subset", built)
    monkeypatch.setattr(AvisoSubset, "written", staticmethod(written))

    outcome = {
        found.pass_number: error
        for found, error in fetched(cores, subset, passes, threads=2)
    }

    assert outcome[270] is None
    assert isinstance(outcome[313], Unreachable)
    assert [p.name for p in subset.passes] == [passes[0].name]
    assert sorted(path.name for path in subset.directory.iterdir()) == [passes[0].name]


@mark.usefixtures("release", "shore")
def test_the_fetch_stops_without_a_login_where_the_seed_leaves_a_pass(
    catalogued: MagicMock
):
    """
    Asserts that `tidemark fetch swot l3` with no login saved exits 1 on a
    failure line naming the entry and the task that saves one, once the seed
    leaves a pass to fetch, before it requests any.
    """
    catalogued.return_value = [AvisoPass.named(aviso_path(52, 270))]

    result = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert result.refused.startswith(
        "No AVISO+ login is saved in the tds-odatis.aviso.altimetry.fr entry in "
        "~/.netrc."
    )
    assert "mise run data:login:aviso" in result.reported
    assert not AvisoSubset.over().directory.exists()


@mark.usefixtures("release", "saved", "shore", "threaded", "unstrided")
def test_a_fetch_seeds_each_absent_pass_the_newest_release_holds_without_a_login(
    catalogued  : MagicMock,
    data        : Store,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    served      : dict[str, DatasetType],
    tmp_path    : Path
):
    """
    Asserts that `tidemark fetch swot l3` lacking a pass that began before
    the newest release was published moves in the part the release's tar
    holds of it, in the same bytes, prints the release and how many passes
    it seeded, and writes the table, with no AVISO+ login set or saved and
    no request to AVISO's server.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.6, 43.65, 43.7])
    subset                = AvisoSubset.over()
    catalogued.return_value = [found]
    invoke("fetch", "swot", "l3")
    part = (subset.directory / found.name).read_bytes()
    released(
        carried = {
            Pack.SWOT_L3_UNSMOOTHED: tarred(
                Pack.SWOT_L3_UNSMOOTHED,
                subset.directory,
                directory = tmp_path,
                root      = data.root
            )
        }
    )
    (subset.directory / found.name).unlink()
    monkeypatch.setattr(AvisoLogin, "saved", classmethod(lambda cls: None))
    served.clear()

    result = invoke("fetch", "swot", "l3")

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Seeded 1 Level 3 Unsmoothed pass from release 0.4.0, published 2 days ago "
        "Fetched "
    )
    assert (subset.directory / found.name).read_bytes() == part
    assert read_parquet(Samples.over().tables).height == 9
    assert not list(data.root.rglob(Credit.path))


@mark.usefixtures("saved", "shore", "threaded", "unstrided")
def test_a_fetch_holding_every_pass_reads_no_release_and_needs_no_login(
    catalogued  : MagicMock,
    monkeypatch : MonkeyPatch,
    release     : Releasing,
    served      : dict[str, DatasetType]
):
    """
    Asserts that `tidemark fetch swot l3` whose directory holds every listed
    pass reads no release, asks for no AVISO+ login, and requests nothing,
    writing the table from the parts it holds.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.6, 43.65, 43.7])
    catalogued.return_value = [found]
    invoke("fetch", "swot", "l3")
    monkeypatch.setattr(AvisoLogin, "saved", classmethod(lambda cls: None))
    served.clear()
    release.calls.clear()

    result = invoke("fetch", "swot", "l3")

    assert (result.code, list(release.calls)) == (0, [])
    assert result.unwrapped.startswith("Fetched ")


@mark.usefixtures("release", "saved", "threaded", "unstrided")
def test_the_fetch_adds_to_each_part_it_keeps_what_the_pack_adds(
    catalogued : MagicMock,
    served     : dict[str, DatasetType],
    shore      : Coastline
):
    """
    Asserts that `tidemark fetch swot l3` adds to each part it keeps what
    `tidemark pack` adds ahead of packing, so a table recording the parts it
    read records each as the pack leaves it.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.6, 43.65, 43.7])
    catalogued.return_value = [found]
    invoke("fetch", "swot", "l3")
    subset = AvisoSubset.over()

    assert (subset.passes, subset.underived(shore)) == (
        [subset.directory / found.name],
        []
    )


@mark.usefixtures("release", "saved", "shore", "threaded", "unstrided")
def test_the_fetch_keeps_the_samples_and_closes_on_its_ledger(
    catalogued : MagicMock,
    served     : dict[str, DatasetType]
):
    """
    Asserts that `tidemark fetch swot l3` fetches each listed pass, keeps
    the samples beside the parts within 50 km of the Portland gauge, and
    closes on the file's ledger and the page that explains the passes,
    naming no task to run next, beneath the notice naming why the seed
    seeded no pass.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.6, 43.65, 43.7])
    catalogued.return_value = [found]
    result = invoke("fetch", "swot", "l3")

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Notice ▌ swot-l3-unsmoothed.tar.zst no Level 3 Unsmoothed pass seeded, "
        "since no release the repository has published carries "
        "swot-l3-unsmoothed.tar.zst"
    )
    assert result.unwrapped.endswith(
        f"{ledger(fetched=1, listed=1, reach_km=10, samples=9)} "
        "Read tidemark.fyi/data/swot"
    )
    assert read_parquet(Samples.over().tables).height == 9


def test_a_part_is_added_to_again_only_for_another_coastline(
    data     : Store,
    reach    : Reach,
    tmp_path : Path
):
    """
    Asserts that a part lacking what `added` names, or read against another
    coastline, is listed to add to, and one read against this one is not.
    """
    subset = AvisoSubset(reach=reach)
    subset.prepare()
    level3(subset.directory / "pass.nc")
    coastline = coasted()

    assert subset.underived(coastline) == [subset.directory / "pass.nc"]

    subset.derived(coastline, subset.directory / "pass.nc")

    assert subset.underived(coastline) == []

    other = coasted(((-70.0, 45.0), (-70.0, 44.0)))

    assert subset.underived(other) == [subset.directory / "pass.nc"]


def test_a_part_keeps_every_term_and_flag_the_comparisons_weigh(reach: Reach):
    """
    Asserts that each part keeps each term a Level 3 height restores, the
    quality flag, the calibration, the cross-track distance, and the anomaly
    no flag has edited, which the choice of corrections, the tuning of a
    height, and a sweep of the flag from no flags each read, and that a read
    decodes every one of them but the last.
    """
    subset = AvisoSubset(reach=reach)

    assert {
        *RESTORED,
        "calibration",
        "cross_track_distance",
        "quality_flag",
        "ssha_unedited",
        "ssha_unfiltered"
    } <= {*subset.variables}
    assert {*subset.variables} - {*subset.stored} == {"ssha_unedited"}


@mark.usefixtures("catalogued", "shore")
def test_the_fetch_refuses_where_the_catalog_lists_no_pass():
    """
    Asserts that `tidemark fetch swot l3` exits 1 on a failure line naming
    the task that rebuilds the pass schedule where AVISO's catalog lists no
    pass on a covering track, writing nothing.
    """
    result = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ Level 3 Unsmoothed AVISO's catalog lists no pass on a track the pass "
        "schedule covers · mise run data:schedule"
    )
    assert not AvisoSubset.over().directory.exists()


@mark.usefixtures("shore")
def test_the_fetch_names_a_catalog_that_does_not_answer(catalogued: MagicMock):
    """
    Asserts that `tidemark fetch swot l3` exits 1 on a failure line naming
    the error and the fetch that lists the passes again where AVISO's
    catalog does not answer, rather than a traceback.
    """
    catalogued.side_effect = Unreachable("Connection reset by peer")
    result                 = invoke("fetch", "swot", "l3")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ Level 3 Unsmoothed AVISO's catalog could not be read "
        "(ConnectionError) · mise run data:fetch:swot l3"
    )


@mark.usefixtures("release", "saved", "shore", "threaded", "unstrided")
def test_the_fetch_removes_a_part_the_catalog_no_longer_lists(
    catalogued : MagicMock,
    served     : dict[str, DatasetType]
):
    """
    Asserts that a Level 3 part whose file the catalog no longer lists is
    removed by the next fetch, so the table never reads a pass the listing
    has dropped.
    """
    found   = AvisoPass.named(aviso_path(52, 270))
    dropped = AvisoPass.named(aviso_path(52, 313))
    subset  = AvisoSubset.over()
    subset.prepare()
    (subset.directory / dropped.name).write_bytes(b"a part of a dropped pass")
    served[found.address]   = remote([43.6, 43.65, 43.7])
    catalogued.return_value = [found]

    assert invoke("fetch", "swot", "l3").code == 0
    assert [part.name for part in subset.passes] == [found.name]


@mark.usefixtures("data")
def test_stopping_a_fetch_partway_cancels_every_pass_not_yet_started(
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    reach       : Reach
):
    """
    Asserts that closing a fetch once its first pass lands cancels every
    pass still waiting for a thread, rather than waiting on each in turn.
    """
    subset    = AvisoSubset(reach=reach)
    passes    = [AvisoPass.named(aviso_path(52, number)) for number in (7, 270, 313)]
    started   = []
    cancelled = Event()
    submitted = AvisoSubset.submitted
    subset.directory.mkdir(parents=True)

    def built(self: AvisoPass, names: list[str], reach: Reach) -> Dataset:
        """
        Builds a stand-in part, the second pass's once the last pass's
        request is cancelled, within 10 s.
        """
        started.append(self.pass_number)

        if self.pass_number == 270:
            cancelled.wait(timeout=10)

        return Dataset()

    def watched(self: AvisoSubset, *args: object) -> dict[Future, AvisoPass]:
        """
        Submits the passes as `submitted` does, setting `cancelled` once the
        last pass's request is cancelled.
        """
        requests = submitted(self, *args)

        for request, found in requests.items():
            if found.pass_number == 313:
                request.add_done_callback(lambda _: cancelled.set())

        return requests

    monkeypatch.setattr(AvisoPass, "subset", built)
    monkeypatch.setattr(AvisoSubset, "submitted", watched)
    fetching = fetched(cores, subset, passes, threads=1)

    assert next(fetching) == (passes[0], None)

    fetching.close()

    assert 313 not in started


@mark.usefixtures("release", "saved", "shore")
def test_the_fetch_requests_as_many_passes_at_once_as_threads_names(
    catalogued  : MagicMock,
    monkeypatch : MonkeyPatch,
    pools       : Mock
):
    """
    Asserts that `tidemark fetch swot l3 --threads` sets how many Level 3
    passes are requested at once, as it does for Level 2.
    """
    catalogued.return_value = [
        AvisoPass.named(aviso_path(52, number)) for number in (7, 214, 270, 313)
    ]
    monkeypatch.setattr(AvisoSubset, "submitted", lambda self, *given: {})
    invoke("fetch", "swot", "l3", "--threads", "3")

    assert pools.call_args_list == [call(3)]


@mark.parametrize("name", AvisoSubset.added)
def test_a_part_of_no_lines_gains_each_variable_empty(
    name     : str,
    reach    : Reach,
    served   : dict[str, DatasetType],
    shore    : Coastline,
    tmp_path : Path
):
    """
    Asserts that a part holding no line, which a pass within reach of no
    gauge writes, still gains the variable `name`, so no tar counts it as
    a copy.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([10.0, 10.1])
    empty                 = AvisoSubset.written(
        found.subset(SampleSchema.stored(Level.L3), reach),
        tmp_path / found.name
    )

    AvisoSubset(reach=reach).derived(shore, empty)

    with File(empty) as part:
        assert part[name].shape[0] == 0


@mark.parametrize(
    "stream, held, evidence",
    [
        param("reproc", "forward", Evidence.REPROC, id="reprocessed"),
        param("reproc", "reproc", None, id="reproc held"),
        param("forward", "forward", None, id="forward listed"),
        param("reproc", None, None, id="no temporality")
    ]
)
def test_a_reproc_file_revises_a_part_reading_forward(
    evidence : Evidence | None,
    held     : str | None,
    stream   : str,
    tmp_path : Path
):
    """
    Asserts that a pass the catalog lists under `reproc` revises the part
    kept of it where that part reads `forward` as its `temporality`, and
    that a pass listed under `forward`, a part reading `reproc`, and a part
    carrying no `temporality` read as nothing revised.
    """
    found = AvisoPass.named(aviso_path(52, 270, stream))
    part  = tmp_path / found.name
    Dataset(attrs={} if held is None else {"temporality": held}).to_netcdf(
        part,
        engine = "netcdf4"
    )

    assert found.revises(part) == evidence


def test_a_part_lacking_the_addition_reads_as_plain(
    derivable : Path,
    reach     : Reach,
    shore     : Coastline
):
    """
    Asserts that a part lacking what `added` names reads as plain, and one
    holding it does not.
    """
    with File(derivable) as part:
        assert AvisoSubset.plain(part)

    AvisoSubset(reach=reach).derived(shore, derivable)

    with File(derivable) as part:
        assert not AvisoSubset.plain(part)


def test_a_part_packed_earlier_loses_the_variables_dropped_and_keeps_the_rest(
    derivable : Path,
    reach     : Reach,
    shore     : Coastline
):
    """
    Asserts that `derived` removes each variable `dropped` names from a part
    an earlier pack gave them, leaving every other variable as stored, its
    compression included, and the frame `read` returns equal.
    """
    subset = AvisoSubset(reach=reach)

    with File(derivable, "a") as part:
        for name in ("correction", "gauge_distance", "height"):
            part.createVariable(name, "f4", part["latitude"].dimensions)

    with File(derivable) as part:
        assert subset.plain(part)

    with File(derivable) as part:
        before = {
            name: (variable[...], variable.filters())
            for name, variable in part.variables.items()
            if name not in ("correction", "gauge_distance", "height")
        }

    frames = [subset.read(derivable)]

    subset.derived(shore, derivable)

    with File(derivable) as part:
        assert {"correction", "gauge_distance", "height"}.isdisjoint(part.variables)
        assert not subset.plain(part)

        for name, (values, filters) in before.items():
            assert_array_equal(part[name][...], values)
            assert part[name].filters() == filters

    frames.append(subset.read(derivable))

    assert_frame_equal(*frames)


@mark.parametrize("name", AvisoSubset.added)
def test_the_statement_of_modifications_names_each_variable_added(
    name  : str,
    reach : Reach
):
    """
    Asserts that the statement of a part's modifications names the variable
    `name` that `AvisoSubset.added` declares in a sentence naming the fetch
    as the command that adds it, and that the credit names no pack as one.
    """
    modified = AvisoSubset(reach=reach).declared.modified
    sentence = next(each for each in modified.split(". ") if f"`{name}`" in each)

    assert sentence.startswith("`tidemark fetch swot l3`")
    assert "`tidemark pack`" not in AvisoSubset.credit.cut


@mark.usefixtures("release", "saved", "shore", "threaded", "unstrided")
def test_the_fetch_replaces_a_forward_part_once_the_catalog_lists_it_under_reproc(
    catalogued   : MagicMock,
    served       : dict[str, DatasetType],
    time_machine : TimeMachineFixture
):
    """
    Asserts that a pass whose part reads `forward` is requested again once
    the catalog lists it under `reproc`, keeping the reprocessed part under
    the same name, counting it as replaced in the ledger, and recording it
    among the replacements on the evidence of `reproc`.
    """
    time_machine.move_to(datetime(2026, 7, 2, 9, 30, tzinfo=UTC), tick=False)
    forward = AvisoPass.named(aviso_path(52, 270))
    reproc  = AvisoPass.named(aviso_path(52, 270, "reproc"))
    served[forward.address] = remote([43.6, 43.65, 43.7])
    served[reproc.address]  = remote([43.6, 43.65, 43.7], temporality="reproc")
    catalogued.return_value = [forward]
    invoke("fetch", "swot", "l3")
    catalogued.return_value = [reproc]

    result = invoke("fetch", "swot", "l3")

    assert result.code == 0
    assert ledger(
        fetched  = 0,
        listed   = 1,
        reach_km = 10,
        replaced = 1,
        samples  = 9
    ) in result.unwrapped
    assert Replacements.read(AvisoSubset.over().directory).root == [
        Replacement(
            evidence = Evidence.REPROC,
            fetched  = datetime(2026, 7, 2, 9, 30, tzinfo=UTC),
            revised  = reproc.name
        )
    ]
    assert read_parquet(Samples.over().tables)["temporality"].unique().to_list() == [
        "reproc"
    ]


@mark.parametrize(
    ("held", "fetched", "refreshed"),
    [
        param(True, 0, 1, id="holding-every-pass"),
        param(False, 1, 0, id="holding-no-pass")
    ]
)
@mark.usefixtures("saved", "shore", "threaded", "unstrided")
def test_a_refresh_requests_every_pass_and_reads_no_release(
    catalogued : MagicMock,
    fetched    : int,
    held       : bool,
    refreshed  : int,
    release    : Releasing,
    served     : dict[str, DatasetType]
):
    """
    Asserts that `tidemark fetch swot l3 --refresh` reads no release,
    whether the directory holds every listed pass or none, where a fetch
    holding none seeds from one otherwise, and requests each pass, counting
    it as fetched again where it was held and new where it was not.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.6, 43.65, 43.7])
    catalogued.return_value = [found]

    if held:
        invoke("fetch", "swot", "l3")
        release.calls.clear()

    result = invoke("fetch", "swot", "l3", "--refresh")

    assert (result.code, list(release.calls)) == (0, [])
    assert ledger(
        fetched   = fetched,
        listed    = 1,
        reach_km  = 10,
        refreshed = refreshed,
        samples   = 9
    ) in result.unwrapped


@fixture
def derivable(
    reach     : Reach,
    served    : dict[str, DatasetType],
    tmp_path  : Path,
    unstrided : None
) -> Path:
    """
    Writes one part a fetch cuts of a pass crossing the reach around the
    gauge, three lines of three pixels, with a line far past the reach.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.63, 43.65, 43.67])

    return AvisoSubset.written(
        found.subset(AvisoSubset(reach=reach).variables, reach),
        tmp_path / found.name
    )


def test_a_part_states_its_modifications_producer_and_license(
    derivable : Path,
    reach     : Reach,
    shore     : Coastline
):
    """
    Asserts that a part names the statement of its modifications, its
    producer, its license, and its coastline in global attributes, the
    declaration reading the same.
    """
    subset = AvisoSubset(reach=reach)
    subset.derived(shore, derivable)
    declared = subset.declared

    with File(derivable) as part:
        assert part.history == declared.modified
        assert part.license == declared.terms
        assert part.source == declared.producer
        assert part.coastline_digest == Fingerprint.digest(shore.held())


@mark.usefixtures("unstrided")
def test_a_part_gains_each_samples_distance_to_the_coast(
    reach    : Reach,
    served   : dict[str, DatasetType],
    shore    : Coastline,
    tmp_path : Path
):
    """
    Asserts that `coastline_distance` reads what `Coastline.measured` does,
    in the shape of the part, and that a corner of the window past the reach
    holds no coast distance.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote([43.65, 43.69], pixels=6)
    derivable             = AvisoSubset.written(
        found.subset(SampleSchema.stored(Level.L3), reach),
        tmp_path / found.name
    )
    subset              = AvisoSubset(reach=reach)
    before              = subset.decoded(["latitude", "longitude"], derivable)
    latitude, longitude = before["latitude"].values, before["longitude"].values
    within              = reach.distances(latitude, longitude) <= reach.meters

    subset.derived(shore, derivable)

    with File(derivable) as part:
        coast = part["coastline_distance"][...].filled(nan)

    measured = shore.measured(
        DataFrame(
            {
                "latitude"  : latitude[within],
                "longitude" : Reach.centered(longitude[within])
            }
        )
    )["coastline_distance"].to_numpy()

    assert set(within.ravel().tolist()) == {False, True}
    assert coast[within] == approx(measured, rel=1e-6)
    assert coast[~within] == approx(full((~within).sum(), nan), nan_ok=True)


def test_a_part_stating_another_wording_of_the_modifications_is_added_to_again(
    data        : Store,
    monkeypatch : MonkeyPatch,
    reach       : Reach
):
    """
    Asserts that a part whose `history` reads otherwise than the statement
    `licenses.toml` declares is listed to add to, and takes that statement
    once added to again, so a tar's parts and the release's `NOTICE.md` read
    the same.
    """
    subset = AvisoSubset(reach=reach)
    subset.prepare()
    part      = level3(subset.directory / "pass.nc")
    coastline = coasted()
    subset.derived(coastline, part)

    monkeypatch.setattr(
        AvisoSubset,
        "declared",
        subset.declared.model_copy(update={"modified": "Another wording."})
    )
    reworded = AvisoSubset(reach=reach)

    assert reworded.underived(coastline) == [part]

    reworded.derived(coastline, part)

    assert reworded.underived(coastline) == []

    with File(part) as read:
        assert read.history == "Another wording."


def test_a_part_stays_as_it_stood_where_the_additions_fail_to_write(
    derivable   : Path,
    monkeypatch : MonkeyPatch,
    reach       : Reach,
    shore       : Coastline,
    tmp_path    : Path
):
    """
    Asserts that a part whose additions fail partway through the writing
    stays byte for byte as it stood, beside no copy, so a part never holds
    some of them alone.
    """

    def failing(dataset: Dataset, path: Path, **given: object):
        """
        Writes the first variable of `dataset` to `path` and then fails.
        """
        with File(path, "a") as part:
            part.createVariable(next(iter(dataset)), "f4")

        raise OSError("disk full")

    monkeypatch.setattr(Dataset, "to_netcdf", failing)

    held = tmp_path / "held.nc"

    copy(derivable, held)

    with raises(OSError, match="disk full"):
        AvisoSubset(reach=reach).derived(shore, derivable)

    assert cmp(derivable, held, shallow=False)
    assert not list(derivable.parent.glob(".deriving-*"))


def test_a_tar_is_read_for_any_part_a_fetch_cut(shore: Coastline, tmp_path: Path):
    """
    Asserts that `unmodified` names only the part lacking what `added` names
    when reading a single `.tar.zst` archive.
    """
    root   = tmp_path / "root"
    folder = root / "swot"
    folder.mkdir(parents=True)
    plain, added = level3(folder / "a.nc"), level3(folder / "b.nc")
    AvisoSubset(reach=Reach(gauges=(GAUGE,), meters=5000)).derived(shore, added)

    (tar,) = Pack.SWOT_L3_UNSMOOTHED.tar.write(
        [plain, added],
        directory = tmp_path / "packs",
        root      = root
    )

    assert AvisoSubset.unmodified(tar) == ["swot/a.nc"]


def test_a_tar_names_every_part_a_fetch_cut(tmp_path: Path):
    """
    Asserts that `unmodified` names each part lacking what `added` names,
    rather than stopping at the first.
    """
    folder = tmp_path / "root" / "swot"
    folder.mkdir(parents=True)

    (tar,) = Pack.SWOT_L3_UNSMOOTHED.tar.write(
        [level3(folder / "a.nc"), level3(folder / "b.nc")],
        directory = tmp_path / "packs",
        root      = tmp_path / "root"
    )
    assert AvisoSubset.unmodified(tar) == ["swot/a.nc", "swot/b.nc"]


@mark.parametrize(
    ("name", "stated"),
    [param(name, stated, id=name) for name, stated in AvisoSubset.added.items()]
)
def test_each_addition_is_a_compressed_32_bit_float_stating_what_it_holds(
    derivable : Path,
    name      : str,
    reach     : Reach,
    shore     : Coastline,
    stated    : str
):
    """
    Asserts that the variable `name` that `added` declares is written as a
    32-bit float under deflate and the byte shuffle, in meters, beside the
    `long_name` it declares.
    """
    AvisoSubset(reach=reach).derived(shore, derivable)

    with File(derivable) as part:
        variable = part[name]

        assert (
            variable.dtype, variable.long_name, variable.units
        ) == ("f4", stated, "m")
        assert variable.filters() | {"complevel": 4} == variable.filters()
        assert variable.filters()["zlib"] and variable.filters()["shuffle"]


def test_adding_to_a_part_leaves_every_value_and_sample_it_held(
    derivable : Path,
    reach     : Reach,
    shore     : Coastline
):
    """
    Asserts that what the pipeline adds leaves each variable a fetch kept
    holding the numbers it stored, so the samples a table reads from the
    part read the same, and that the global attributes a read takes stay.
    """
    subset = AvisoSubset(reach=reach)

    def stored() -> dict[str, ndarray]:
        """
        Reads each variable the part keeps as the numbers it stores.
        """
        with Parts.opened(derivable) as part:
            return {name: part[name][...] for name in subset.variables}

    held = stored()
    cut  = derivable.copy(derivable.with_name(f"cut-{derivable.name}"))

    subset.derived(shore, derivable)

    for name, values in stored().items():
        assert_array_equal(values, held[name])

    assert_frame_equal(subset.read(derivable), subset.read(cut))
    assert not list(derivable.parent.glob(".deriving-*"))


def test_the_box_reads_the_middle_pixel_and_then_the_lines_it_finds_alone(
    monkeypatch : MonkeyPatch,
    reach       : Reach,
    served      : dict[str, DatasetType]
):
    """
    Asserts that the lines and the pixels a pass keeps are found from one
    request for the position of the middle pixel on every eighth line, and
    then one for every eighth pixel on a small share of those lines alone,
    on a pass of 700 lines running north over the gauge.
    """
    found                 = AvisoPass.named(aviso_path(52, 270))
    served[found.address] = remote(
        latitudes = list(40.0 + 0.01 * arange(700)),
        longitude = -70.37,
        pixels    = 24
    )
    asked     = []
    requested = AvisoPass.requested

    def recorded(
        self    : AvisoPass,
        clauses : list[str],
        remote  : DatasetType
    ) -> DatasetType:
        """
        Records the clauses each request names before sending it.
        """
        asked.append(clauses)

        return requested(self, clauses, remote)

    monkeypatch.setattr(AvisoPass, "requested", recorded)
    found.boxed(reach, served[found.address])
    (first, second) = (
        [findall(r"\[(\d+):(\d+):(\d+)\]", clause) for clause in clauses]
        for clauses in asked
    )

    assert first == [[("0", "8", "696"), ("12", "1", "12")]] * 2
    assert second[0][1] == ("0", "8", "16")
    assert len(range(*map(int, second[0][0][::2]))) < 700 / 5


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
                aviso_path(52, 270),
                aviso_path(52, 313),
                aviso_path(52, 99),
                aviso_path(52, 270).replace(".nc", ".nc.md5")
            )
        ),

        "forward/cycle_577" : catalog(datasets=(aviso_path(577, 270),)),
        "reproc"            : catalog("cycle_052/catalog.xml"),
        "reproc/cycle_052"  : catalog(datasets=(aviso_path(52, 313, "reproc"),))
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


def test_the_listing_reads_every_catalog_of_a_level_at_once(
    monkeypatch : MonkeyPatch,
    pools       : Mock
):
    """
    Asserts that the listing reads the catalog of both directories at once,
    and then the catalog of every cycle they list at once, each on a pool of
    one thread for each catalog, so no catalog waits on another.
    """
    cycles  = ("forward/cycle_052", "forward/cycle_053", "reproc/cycle_052")
    meeting = Barrier(len(cycles), timeout=5)
    opening = Barrier(2, timeout=5)
    answers = {
        "forward" : catalog("cycle_052/catalog.xml", "cycle_053/catalog.xml"),
        "reproc"  : catalog("cycle_052/catalog.xml")
    }

    def answered(cls: type[AvisoPass], url: str) -> Answered:
        """
        Answers each directory's catalog only once both directories' have
        been asked for, and each cycle's only once every cycle's has.
        """
        folder = url.split(f"{cls.folder}/")[1].rsplit("/", 1)[0]

        if folder in answers:
            opening.wait()

            return answers[folder]

        meeting.wait()

        return catalog(
            datasets = (aviso_path(int(folder[-3:]), 270, folder.split("/")[0]),)
        )

    monkeypatch.setattr(AvisoPass, "answered", classmethod(answered))

    assert [(p.cycle_number, p.stream) for p in AvisoPass.listed([270])] == [
        (52, "reproc"),
        (53, "forward")
    ]
    assert pools.call_args_list == [call(2), call(len(cycles))]


def test_the_manifest_records_the_global_attributes_each_part_keeps(reach: Reach):
    """
    Asserts that the manifest of a Level 3 fetch records the global
    attributes each part keeps beside its variables, so a part written
    before another attribute joined them is fetched again.
    """
    assert AvisoSubset(reach=reach).model_dump()["attributes"] == [
        "cycle_number", "pass_number", "product_version", "temporality"
    ]


def test_the_tracks_are_the_ones_the_schedule_covers():
    """
    Asserts that the fetch keeps the pass numbers whose swath covers a gauge
    in the pass schedule the package ships.
    """
    assert tracks() == sorted(Schedule.shipped().covering.to_list())


def test_underived_stamp_caches_settled_parts(
    derivable   : Path,
    monkeypatch : MonkeyPatch,
    reach       : Reach,
    shore       : Coastline
):
    """
    Asserts that `underived` caches verified settled parts in
    `DerivedStamps` and skips reopening unchanged NetCDF files on a second
    call.
    """
    from os import utime

    subset = AvisoSubset(reach=reach)
    subset.directory.mkdir(exist_ok=True, parents=True)
    part = derivable.copy(subset.directory / derivable.name)
    subset.derived(shore, part)
    utime(part, (1_000_000_000, 1_000_000_000))

    assert subset.underived(shore) == []

    opened = []
    monkeypatch.setattr(
        AvisoSubset,
        "opened",
        classmethod(lambda cls, path: opened.append(path))
    )
    assert subset.underived(shore) == []
    assert opened == []
