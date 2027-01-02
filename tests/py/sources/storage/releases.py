"""
Pins the release a fetch seeds from and the tars it carries, covering the
newest release carrying a tar that `gh release list` and `gh release view`
read and the line each refusal names, how long ago a release reads as
published, the digest check and the staging directory a download unpacks in,
the bytes and the names a tar is written with, beside the numbered pieces
it is written across and read back from one at a time, and the line a seed
prints.
"""

from collections.abc   import Callable, Iterator
from common.clock      import NOON
from common.releases   import Releasing, tarred, uploaded, viewed
from common.repo       import ROOT
from compression.zstd  import CompressionParameter
from hashlib           import sha256
from io                import StringIO
from json              import dumps
from numpy.random      import default_rng
from os                import chmod, utime
from pathlib           import Path
from pytest            import MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from subprocess        import PIPE, Popen
from sys               import executable
from tarfile           import OutsideDestinationError, TarInfo, open as opened
from typing            import BinaryIO
from unittest.mock     import Mock, call

from tidemark.site.identity.schemas      import Terminal
from tidemark.site.identity.terminal     import Status
from tidemark.sources.storage            import releases
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import (
    Asset, Milestone, Pack, Packed, Packs, Pin, Release, Seeded, Tar, _Joined
)
from tidemark.sources.storage.shipped import Worktrees
from tidemark.sources.storage.store   import Fingerprint, Store
from tidemark.sources.swot.origins    import Origins

pytestmark = mark.reads("pyproject.toml")

MONTH = "20250101T000000Z--20250201T000000Z.parquet"


@fixture
def coops(tmp_path: Path) -> Path:
    """
    Writes a stand-in tar of the NOAA stations into `tmp_path`, which a case
    lists a release as carrying.
    """
    tar = tmp_path / Pack.COOPS.asset
    tar.write_bytes(b"tar")

    return tar


@fixture
def station(tmp_path: Path) -> Path:
    """
    Writes a station's directory of two files under `data/` in `tmp_path`,
    as a gauge fetch leaves one under `data/gauges/`, and returns that
    directory.
    """
    station = tmp_path / "data" / "gauges" / "NWLON_8418150"
    station.mkdir(parents=True)
    (station / "manifest.json").write_text('{"station": "8418150"}\n', encoding="utf-8")
    (station / MONTH).write_bytes(b"levels")

    return station


@mark.parametrize(
    "digest",
    [param("sha256:0000", id="another"), param(None, id="none listed")]
)
def test_an_asset_reading_otherwise_than_its_listed_digest_is_refused(
    digest   : str | None,
    tmp_path : Path
):
    """
    Asserts that a downloaded file whose SHA-256 digest differs from the one
    GitHub lists, or that GitHub lists no digest for, is refused, naming the
    digest the file reads as beside the listed one.
    """
    read = sha256(b"tar").hexdigest()

    with raises(
        Unseeded,
        match = f"coops.tar.zst reads as sha256:{read}, where GitHub lists"
    ):
        Asset(digest=digest, name="coops.tar.zst", state="uploaded").check(read)


@mark.parametrize(
    "pack, files, counted",
    [
        param(Pack.CATALOG, 48, "48 catalog responses", id="responses"),
        param(Pack.COOPS, 1, "1 NOAA month", id="one-month"),
        param(Pack.COOPS, 1561, "1,561 NOAA months", id="months"),
        param(Pack.COOPS_PREDICTIONS, 1, "1 NOAA prediction year", id="one-year"),
        param(Pack.ERDDAP, 2, "2 ERDDAP ranges", id="ranges"),
        param(Pack.SWOT_EXPERT, 1, "1 Level 2 Expert pass", id="one-pass"),
        param(Pack.SWOT_UNSMOOTHED, 879, "879 Level 2 Unsmoothed passes", id="passes")
    ]
)
def test_a_count_of_a_tars_files_names_what_each_holds(
    counted : str,
    files   : int,
    pack    : Pack
):
    """
    Asserts that a count of a tar's files names the unit each one holds, in
    the singular for one and the plural otherwise.
    """
    assert pack.counted(files) == counted


@mark.parametrize(
    "refresh, commands",
    [
        param(
            False,
            [
                "mise run data:catalog -- --check", "mise run data:fetch:coast",
                "mise run data:fetch:gauges", "mise run data:fetch:tides",
                "mise run data:fetch:geoid", "mise run data:fetch:gnss --refresh",
                "mise run data:fetch:swot --yes", "mise run data:fetch:swot l3 --yes"
            ],
            id = "update"
        ),
        param(
            True,
            [
                "mise run data:catalog -- --check",
                "mise run data:fetch:coast --refresh",
                "mise run data:fetch:gauges --refresh",
                "mise run data:fetch:tides --refresh",
                "mise run data:fetch:geoid --refresh",
                "mise run data:fetch:gnss --refresh",
                "mise run data:fetch:swot --yes --refresh",
                "mise run data:fetch:swot l3 --yes --refresh"
            ],
            id = "refresh"
        )
    ]
)
def test_each_tar_names_the_command_that_fills_it(commands: list[str], refresh: bool):
    """
    Asserts that the tars name each command filling them, in their order,
    asking NGL for its newest table on every update and every other source
    for every file again under `refresh` alone, the catalog's check asking
    no source at all.
    """
    assert list(dict.fromkeys(pack.fetch(refresh=refresh) for pack in Pack)) == commands


@mark.parametrize(
    "days, ago",
    [
        param(0, "today", id="today"),
        param(1, "1 day ago", id="yesterday"),
        param(9, "9 days ago", id="days")
    ]
)
def test_a_release_names_how_many_days_ago_it_was_published(
    ago      : str,
    coops    : Path,
    days     : int,
    released : Releasing
):
    """
    Asserts that a release reads as its tag beside how many whole days ago
    it was published.
    """
    released(carried={Pack.COOPS: [coops]}, days=days)

    assert Release.carrying(Pack.COOPS).named == f"release 0.4.0, published {ago}"


def _split_legacy(*, size: int, tar: Path) -> list[Path]:
    """
    Splits `tar` into legacy 1.x `.1`, `.2`, ... pieces of `size` bytes each
    to exercise read-only historical 1.x release extraction.
    """
    raw    = tar.read_bytes()
    pieces = []
    for index, start in enumerate(range(0, len(raw), size), start=1):
        piece = tar.with_name(f"{tar.name}.{index}")
        piece.write_bytes(raw[start : start + size])
        pieces.append(piece)
    tar.unlink()
    return pieces


@mark.parametrize(
    "refused, line",
    [
        param(
            "HTTP 404: Not Found (https://api.github.com/repos/nucapstone/tidemark)\n",
            "gh answered HTTP 404: Not Found "
                "(https://api.github.com/repos/nucapstone/tidemark)",
            id = "no access"
        ),
        param(
            "release not found\nmore\n",
            "gh answered release not found",
            id = "first line"
        ),
        param("", "gh answered exit status 1", id="silent")
    ]
)
def test_a_release_gh_refuses_names_the_first_line_it_answered(
    line     : str,
    refused  : str,
    released : Releasing
):
    """
    Asserts that a release `gh` refuses to read, as for a login that cannot
    read the private repository, stops the seed naming the first line `gh`
    answered, or its exit status where it answered nothing.
    """
    released(refused=refused)

    with raises(Unseeded) as stopped:
        Release.carrying(Pack.COOPS)

    assert str(stopped.value) == line


@mark.parametrize(
    "names, pieces",
    [
        param({"coops.tar.zst", "coops.tar.zst.1"}, ["coops.tar.zst"], id="whole"),
        param(
            {
                "coops.tar.zst.1",
                "coops.tar.zst.10",
                "coops.tar.zst.12",
                "coops.tar.zst.2",
                "erddap.tar.zst",
                *(f"coops.tar.zst.{piece}" for piece in range(3, 10))
            },
            [f"coops.tar.zst.{piece}" for piece in range(1, 11)],
            id = "pieces up to the first number missing"
        ),
        param({"coops.tar.zst.x", "erddap.tar.zst"}, [], id="none")
    ]
)
def test_a_tar_reads_back_from_itself_or_from_its_pieces_in_their_order(
    names  : set[str],
    pieces : list[str]
):
    """
    Asserts that a tar a release carries reads back from the tar itself
    where the release holds it whole, and otherwise from its numbered pieces
    in the order of their numbers up to the first number missing, leaving
    out every other file.
    """
    assert Pack.COOPS.tar.pieces(names) == pieces


@mark.parametrize(
    "sizes, held",
    [
        param({"coops.tar.zst": Release.largest}, True, id="whole"),
        param(
            {"coops.tar.zst.1": Release.largest, "coops.tar.zst.2": 9},
            True,
            id = "pieces ending short of a release file"
        ),
        param(
            {"coops.tar.zst.1": Release.largest, "coops.tar.zst.2": Release.largest},
            False,
            id = "pieces ending on a full one"
        ),
        param(
            {
                "coops.tar.zst.1" : Release.largest,
                "coops.tar.zst.2" : 9,
                "coops.tar.zst.3" : 9
            },
            False,
            id = "a short piece ahead of the last"
        ),
        param({"erddap.tar.zst": 9}, False, id="none")
    ]
)
def test_a_tar_is_whole_alone_or_in_pieces_ending_short_of_a_release_file(
    held  : bool,
    sizes : dict[str, int]
):
    """
    Asserts that the files of a tar hold it whole where they hold the tar
    itself, or pieces each holding as many bytes as a release file allows
    but the last, which holds fewer, and that pieces ending on a full one or
    holding a short one ahead of the last leave the tar missing a piece.
    """
    assert Pack.COOPS.tar.held(sizes) is held


def test_a_joined_stream_reads_each_file_in_turn_and_leaves_each_in_place(
    tmp_path: Path
):
    """
    Asserts that the legacy 1.x joined stream reads each stream it is given
    in turn as one, asking for the next only once it reads to the end of the
    one before, closing each it read, and leaves every file in place.
    """
    paths = [tmp_path / f"coops.tar.zst.{piece}" for piece in (1, 2, 3)]
    asked = []

    for path, data in zip(paths, (b"abc", b"de", b"f"), strict=True):
        path.write_bytes(data)

    streams = []

    def given() -> Iterator[BinaryIO]:
        """
        Yields each file opened, recording each as it is asked for.
        """
        for path in paths:
            asked.append(path.name)
            streams.append(path.open("rb"))
            yield streams[-1]

    with _Joined(given()) as stream:
        unread   = list(asked)
        readable = stream.readable()
        read     = stream.read()

    assert (unread, readable, read, asked) == (
        [],
        True, b"abcdef",
        [path.name for path in paths]
    )
    assert [each.name for each in streams if not each.closed] == []
    assert sorted(path.name for path in tmp_path.iterdir()) == asked


def test_a_named_release_github_reads_as_unpublished_is_refused(fp: FakeProcess):
    """
    Asserts that a release named by its tag is refused where GitHub reads it
    as unpublished.
    """
    fp.register(
        ["gh", "release", "view", "0.4.0", fp.any()],
        stdout = dumps({"publishedAt": None, "tagName": "0.4.0", "assets": []})
    )

    with raises(Unseeded, match="^release 0.4.0 is not published$"):
        Release.chosen("0.4.0")


def test_a_pack_is_served_as_often_as_the_most_served_of_its_cycle_tars():
    """
    Asserts that a SWOT pack counts the downloads of each cycle's tar beside
    its own tar's, and no other pack's.
    """
    release = Release.model_validate(
        {
            "assets"      : [
                uploaded(Pack.SWOT_UNSMOOTHED.asset, downloadCount=3),
                uploaded("swot-unsmoothed-012.tar.zst", downloadCount=9),
                uploaded(Pack.COOPS.asset, downloadCount=50)
            ],
            "publishedAt" : "2026-10-10T00:00:00Z",
            "tagName"     : "0.4.0"
        }
    )

    assert release.served(Pack.SWOT_UNSMOOTHED) == 9


@mark.parametrize(
    "largest, files",
    [param(Release.largest, 1, id="whole"), param(64, 2, id="in pieces")]
)
def test_unpacking_a_release_stages_its_tar_under_the_root_and_removes_it_after(
    files       : int,
    largest     : int,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a release's tar, whole or in pieces, is downloaded through
    `gh release download` one file at a time, each named alone and in order,
    and read as one stream into a staging directory under the root given, so
    the directory holds what the tar unpacks, each file under its path below
    `data/`, and nothing once the block ends.
    """
    written = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
    if largest < Release.largest:
        written = _split_legacy(size=largest, tar=written[0])
    released(carried={Pack.COOPS: written})
    root = tmp_path / "store"

    with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root) as staged:
        unpacked = sorted(
            str(path.relative_to(staged)) for path in staged.rglob(
                "*"
            ) if path.is_file()
        )
        within = staged.parent == root

    assert (min(len(written), 2), unpacked, within, list(root.iterdir())) == (
        files,
        [f"gauges/NWLON_8418150/{MONTH}", "gauges/NWLON_8418150/manifest.json"],
        True,
        []
    )
    assert [
        call[call.index("--pattern") + 1]
        for call in released.calls
        if call[:3] == ["gh", "release", "download"]
    ] == [path.name for path in written]


@mark.parametrize(
    "carried, digest, kept, largest, refusal",
    [
        param(
            Pack.COOPS,
            "sha256:0000",
            slice(None),
            Release.largest,
            "coops.tar.zst reads as sha256:",
            id = "another digest"
        ),
        param(
            Pack.COOPS,
            "sha256:0000",
            slice(None),
            64,
            "coops.tar.zst.1 reads as sha256:",
            id = "a piece reading another digest"
        ),
        param(
            Pack.COOPS,
            None,
            slice(-1),
            64,
            "release 0.4.0, published 2 days ago, carries no whole coops.tar.zst",
            id = "a tar missing its last piece"
        ),
        param(
            Pack.COOPS,
            None,
            slice(1),
            64,
            "release 0.4.0, published 2 days ago, carries no whole coops.tar.zst",
            id = "a tar holding its first piece alone"
        )
    ]
)
def test_unpacking_a_tar_the_release_lacks_or_that_differs_moves_nothing(
    carried     : Pack,
    digest      : str | None,
    kept        : slice,
    largest     : int,
    monkeypatch : MonkeyPatch,
    refusal     : str,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a tar whose digest or whose piece's digest differs from the
    one GitHub lists, or one the release holds only the pieces `kept` picks
    out of, all but its last or its first alone, stops the seed before the
    block runs, leaving no staging directory behind.
    """
    written = tarred(
        carried,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
    if largest < Release.largest:
        written = _split_legacy(size=largest, tar=written[0])
    released(carried={carried: written[kept]}, digest=digest)
    root = tmp_path / "store"
    root.mkdir()

    with raises(Unseeded, match=refusal):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []


def test_a_piece_gh_fails_to_stream_stops_the_seed_naming_why(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a piece whose download `gh` ends with an error stops the
    seed on the first line `gh` wrote to its standard error before the block
    runs, keeping nothing in the cache.
    """
    released(
        carried = {
            Pack.COOPS: tarred(
                Pack.COOPS,
                station,
                directory = tmp_path,
                root      = tmp_path / "data"
            )
        }
    )
    monkeypatch.setattr(
        Release,
        "streamed",
        classmethod(
            lambda cls, asset, tag: Popen(
                [executable, "-c", "raise SystemExit('HTTP 404: Not Found')"],
                stderr = PIPE,
                stdout = PIPE
            )
        )
    )

    with raises(
        Unseeded,
        match = r"^gh answered HTTP 404: Not Found downloading coops\.tar\.zst$"
    ):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, tmp_path / "store"):
            raise AssertionError("the block ran")

    assert list(Release.cache().iterdir()) == []


def test_a_release_carrying_a_cycle_s_tar_beside_no_record_seeds_nothing(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a release carrying a cycle's tar, read in a clone holding
    no `packs.json` at its tag, seeds nothing and names the fetch of the
    tags, since only that record names the tars earlier releases carry.
    """
    tar = tmp_path / Tar(cycle="012", pack=Pack.SWOT_EXPERT).asset
    tar.write_bytes(b"tar")
    released(carried={Pack.SWOT_EXPERT: [tar]})

    seeded = Pack.SWOT_EXPERT.seed(
        lagging = lambda instant: [instant],
        release = Release.chosen("0.4.0"),
        take    = lambda lacking, staged: len(lacking)
    )

    assert "no pinned OCI snapshot" in seeded.why


@mark.parametrize(
    "skipped",
    [param((), id="newest"), param(("0.6.0", "0.5.0"), id="older")]
)
def test_a_tar_is_read_from_the_newest_release_carrying_it(
    coops    : Path,
    released : Releasing,
    skipped  : tuple[str, ...],
    subtests : Subtests,
    tmp_path : Path
):
    """
    Asserts that a release is read through `gh release list` and then `gh
    release view` on each tag it lists, newest first, on the repository
    `[project.urls]` names, passing over each release that carries
    other tars but not this one, and holding the tag, the instant it
    was published, and each asset beside its digest of the first release
    carrying it.
    """
    other = tmp_path / "erddap.tar.zst"
    other.write_bytes(b"other")
    released(
        carried = {Pack.COOPS: [coops]},
        others  = {Pack.ERDDAP: [other]},
        skipped = skipped
    )
    release = Release.carrying(Pack.COOPS)

    assert (release.tag, [asset.name for asset in release.assets]) == (
        "0.4.0",
        ["coops.tar.zst"]
    )
    assert release.assets[0].digest == f"sha256:{sha256(b'tar').hexdigest()}"
    assert [call[:4] for call in released.calls] == [
        ["gh", "release", "list", "--exclude-drafts"],
        *(["gh", "release", "view", tag] for tag in (*skipped, "0.4.0"))
    ]
    assert released.calls[0][4:7] == ["--exclude-pre-releases", "--limit", "1000"]

    for command in released.calls:
        with subtests.test(command=" ".join(command)):
            assert command[-2:] == ["--repo", "nucapstone/tidemark"]


def test_a_release_downloads_each_file_only_as_the_reader_takes_it(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that the files of a tar in pieces are downloaded through `gh
    release download` one for each file the reader takes, none before the
    first is taken, each once it reads as its listed digest.
    """
    written = _split_legacy(
        tar = tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )[0],
        size = 64
    )
    released(carried={Pack.COOPS: written})
    release = Release.carrying(Pack.COOPS)
    files   = release.downloaded([path.name for path in written])

    def downloads() -> int:
        """
        Counts the downloads `gh` has been asked for.
        """
        return sum(call[:3] == ["gh", "release", "download"] for call in released.calls)

    taken = [downloads(), next(files).name, downloads(), next(files).name, downloads()]

    assert taken == [
        0,
        release.carried[written[0].name].hexdigest,
        1,
        release.carried[written[1].name].hexdigest,
        2
    ]


@mark.parametrize(
    "pack, directory, filename",
    [
        (
            Pack.SWOT_EXPERT, "swot/SWOT_L2_LR_SSH_D/Expert",
            "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T005112_PIC2_01.nc"
        ),
        (
            Pack.SWOT_UNSMOOTHED,
            "swot/SWOT_L2_LR_SSH_D/Unsmoothed",
            "SWOT_L2_LR_SSH_Unsmoothed_012_007_"
            "20250601T000000_20250601T005112_PIC2_01.nc"
        ),
        (
            Pack.SWOT_L3_UNSMOOTHED, "swot/SWOT_L3_LR_SSH/Unsmoothed",
            "SWOT_L3_LR_SSH_Unsmoothed_012_007_20250601T000000_20250601T005112_v3.0.nc"
        )
    ]
)
def test_a_release_from_1_0_0_restores_the_original_swot_directory(
    pack      : Pack,
    directory : str,
    filename  : str,
    released  : Releasing,
    tmp_path  : Path
):
    """
    The original release stored each product under its collection name.
    """
    root = tmp_path / "root"
    path = Path(directory, filename)
    (root / path.parent).mkdir(parents=True)
    (root / path).write_bytes(b"pass")
    Store.manifest(root / path.parent).write_text("{}")
    released(
        others  = {pack: tarred(pack, root, directory=tmp_path / "tars", root=root)},
        skipped = ("1.0.0",)
    )
    clone = tmp_path / "clone"
    clone.mkdir()
    Release.tagged("1.0.0").restored(pack, clone)
    assert (clone / path).read_bytes() == b"pass"
    assert Store.manifest(clone / path.parent).is_file()
    assert not Pack.payloads([path.as_posix()], clone)
    assert Pack.payloads([path.as_posix()], clone, tag="1.0.0") == {pack}


def test_a_release_moves_every_file_of_its_tar_beneath_a_root_whatever_it_records(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `restored` moves each file of a tar to its path below the
    root, its `manifest.json` among them, whichever manifest it records,
    over a file the root already holds, leaving no staging directory.
    """
    root = tmp_path / "root"
    held = root / "gauges" / "noaa"
    held.mkdir(parents=True)
    Store.manifest(held).write_text('{"recorded": "by no code running"}')
    (held / MONTH).write_bytes(b"month")
    pack = Pack.COOPS
    released(
        carried = {pack: tarred(pack, root, directory=tmp_path / "tars", root=root)}
    )
    clone = tmp_path / "clone"
    (clone / "gauges" / "noaa").mkdir(parents=True)
    (clone / "gauges" / "noaa" / MONTH).write_bytes(b"older")

    Release.tagged("0.4.0").restored(pack, clone)

    assert sorted(
        path.relative_to(clone).as_posix() for path in clone.rglob(
            "*"
        ) if path.is_file()
    ) == [f"gauges/noaa/{MONTH}", "gauges/noaa/manifest.json"]
    assert (clone / "gauges" / "noaa" / MONTH).read_bytes() == b"month"
    assert not [*clone.glob(".seed-*")]


@mark.parametrize(
    "names, matching",
    [
        param(
            [
                "coops.tar.zst.3", "erddap.tar.zst", "coops.tar.zst",
                "coops.tar.zst.x", "coops.tar.zst.12", "notes.txt"
            ],
            ["coops.tar.zst.3", "coops.tar.zst", "coops.tar.zst.12"],
            id = "the tar and every numbered piece"
        ),
        param(["erddap.tar.zst", "xcoops.tar.zst"], [], id="none")
    ]
)
def test_every_file_of_a_tar_is_picked_out_whatever_its_number(
    matching : list[str],
    names    : list[str]
):
    """
    Asserts that every file of a tar is picked out of a release's files in
    their order, the tar itself and each numbered piece, a piece past the
    first number missing among them, leaving out every other tar's file and
    a name that only starts like one of the tar's.
    """
    assert Pack.COOPS.matching(names) == matching


def test_a_release_pinning_every_tar_to_an_earlier_one_still_seeds(
    coops       : Path,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that a release carrying no file of a pack itself, its
    `packs.json` pinning each to an earlier release, is the release a seed
    reads, rather than the earlier release carrying the tar.
    """
    geoid = tmp_path / Pack.GEOID.asset
    geoid.write_bytes(b"geoid")
    released(
        carried = {Pack.GEOID: [geoid]},
        others  = {Pack.COOPS: [coops]},
        skipped = ("0.3.0",)
    )
    record = Packs(
        assets = frozendict(
            {
                Pack.COOPS.asset: Pin(
                    digest  = f"sha256:{sha256(b'tar').hexdigest()}",
                    release = "0.3.0",
                    size    = 3
                )
            }
        ),
        parts = "pp"
    )
    monkeypatch.setattr(
        Packs,
        "at",
        classmethod(lambda cls, ref: record if ref == "0.4.0" else None)
    )

    assert Release.carrying(Pack.COOPS).tag == "0.4.0"


@mark.parametrize("spoiled", [False, True], ids=["kept", "spoiled"])
def test_a_second_seed_takes_each_file_from_the_cache_under_its_digest(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    spoiled     : bool,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a second read of a tar in pieces downloads nothing, taking
    each piece from the cache under the SHA-256 GitHub lists for it, and
    that a piece in the cache no longer reading as its digest is downloaded
    again.
    """
    written = _split_legacy(
        tar = tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )[0],
        size = 64
    )
    asked = []
    gh    = Release.gh
    released(carried={Pack.COOPS: written})
    released(carried={Pack.COOPS: written})
    monkeypatch.setattr(
        Release,
        "gh",
        classmethod(
            lambda cls, *arguments: asked.append(arguments[1]) or gh(*arguments)
        )
    )
    names     = [path.name for path in written]
    release   = Release.carrying(Pack.COOPS)
    first, *_ = release.downloaded(names)

    if spoiled:
        chmod(first, 0o644)
        first.write_bytes(b"spoiled")

    assert [path.name for path in release.downloaded(names)] == [
        release.carried[name].hexdigest for name in names
    ]
    assert asked.count("download") == len(written) + spoiled


def test_a_release_unpacks_each_tar_from_the_release_its_record_names(
    gathered    : Callable[[int, str, type], None],
    monkeypatch : MonkeyPatch,
    pools       : Mock,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that a release whose `packs.json` pins a cycle's tar to an
    earlier release unpacks that tar from the earlier release and its own
    tar from itself at once, each checked against its pin, so the release
    reads back whole from the files it pins.
    """
    root      = tmp_path / "data"
    directory = root / "swot" / "l2" / "expert"
    part = "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T005112_PIC2_01.nc"
    directory.mkdir(parents=True)
    (directory / "manifest.json").write_text("{}\n", encoding="utf-8")
    (directory / part).write_bytes(b"part")
    own = Pack.SWOT_EXPERT.tar.write(
        [directory / "manifest.json"],
        directory = tmp_path / "newer",
        root      = root
    )
    cycle = Tar(cycle="012", pack=Pack.SWOT_EXPERT).write(
        [directory / part],
        directory = tmp_path / "older",
        root      = root
    )
    released(
        carried = {Pack.SWOT_EXPERT: cycle},
        others  = {Pack.SWOT_EXPERT: own},
        skipped = ("0.5.0",)
    )
    record = Packs(
        assets = frozendict(
            {
                path.name: Pin(
                    digest  = f"sha256:{Fingerprint.digest(path)}",
                    release = None if path in own else "0.4.0",
                    size    = path.stat().st_size
                )
                for path in [*own, *cycle]
            }
        ),
        parts = "0" * 64
    )
    monkeypatch.setattr(
        Packs,
        "at",
        classmethod(lambda cls, ref: record if ref == "0.5.0" else None)
    )

    gathered(2, "extracted", Release)

    with Release.tagged("0.5.0").unpacked(
        Pack.SWOT_EXPERT,
        tmp_path / "store"
    ) as staged:
        unpacked = sorted(
            path.relative_to(staged).as_posix()
            for path in staged.rglob("*")
            if path.is_file()
        )

    assert unpacked == [f"swot/l2/expert/{part}", "swot/l2/expert/manifest.json"]
    assert sorted(each[3] for each in released.calls if each[2] == "download") == [
        "0.4.0", "0.5.0"
    ]
    assert pools.call_args_list == [call(2)]


def test_a_release_whose_record_pins_none_of_a_pack_spans_the_tars_it_carries(
    coops       : Path,
    monkeypatch : MonkeyPatch,
    released    : Releasing
):
    """
    Asserts that a release whose `packs.json` pins no file of a pack spans
    the tars of that pack it carries itself, as a release published before a
    release could span another's files reads.
    """
    released(carried={Pack.COOPS: [coops]})
    record = Packs(
        assets = frozendict({"erddap.tar.zst": Pin(digest="sha256:00", size=1)}),
        parts  = "0" * 64
    )
    monkeypatch.setattr(Packs, "at", classmethod(lambda cls, ref: record))
    release = Release.tagged("0.4.0")

    assert release.spanned(Pack.COOPS) == [[(release.carried[coops.name], "0.4.0")]]


@mark.parametrize(
    "seeded, line, status",
    [
        param(
            Seeded(pack=Pack.COOPS, release="release 0.4.0, published today", taken=2),
            "Seeded 2 NOAA months from release 0.4.0, published today",
            Status.FINISHED,
            id = "seeded"
        ),
        param(
            Seeded(pack=Pack.COOPS, release="release 0.4.0, published today"),
            "Seeded 0 NOAA months from release 0.4.0, published today",
            Status.UNCHANGED,
            id = "nothing moved"
        ),
        param(
            Seeded(pack=Pack.COOPS, why="gh answered release not found"),
            "Notice ▌ coops.tar.zst no NOAA month seeded, since gh answered "
                "release not found",
            Status.NOTICE,
            id = "unseeded"
        )
    ]
)
def test_a_seed_prints_one_line_in_the_color_of_what_it_did(
    line   : str,
    seeded : Seeded,
    status : Status
):
    """
    Asserts that a seed prints the files it moved beside the release after
    `Seeded`, in the color of a finished step where it moved any and of one
    that found nothing new otherwise, or the tar beside why it moved nothing
    after `Notice` and a stripe, in the color of a notice.
    """
    console = Terminal.shipped().console(file=StringIO(), width=120)
    console.print(seeded)
    word = next(iter(seeded.__rich__().columns[0].cells))

    assert (" ".join(console.file.getvalue().split()), word.style) == (line, status)


@mark.parametrize(
    "digest, hexdigest",
    [param("sha256:ab12", "ab12", id="listed"), param(None, None, id="none listed")]
)
def test_an_asset_names_the_hexadecimal_digest_github_lists(
    digest    : str | None,
    hexdigest : str | None
):
    """
    Asserts that an asset reads its SHA-256 out of the digest GitHub lists
    without its prefix, and none where GitHub lists none.
    """
    assert Asset(
        digest = digest,
        name   = "coops.tar.zst",
        state  = "uploaded"
    ).hexdigest == hexdigest


@mark.parametrize(
    "named, chosen",
    [
        param("0.4.0", "0.4.0", id="tag"),
        param("2026-10-22", "0.4.0", id="day of"),
        param("2026-10-28", "0.5.0", id="day after"),
        param("2026-10-21", None, id="day before")
    ]
)
@mark.usefixtures("dated")
def test_a_named_release_is_read_by_its_tag_or_the_newest_published_by_a_day(
    chosen : str | None,
    fp     : FakeProcess,
    named  : str,
    coops  : Path
):
    """
    Asserts that a release named by its tag is read as that release, and
    that a day names the newest release published by the end of that day in
    UTC, refusing a day before every release.
    """
    fp.register(
        ["gh", "release", "list", fp.any()],
        stdout = dumps(
            [
                {"publishedAt": "2026-10-28T23:59:00Z", "tagName": "0.5.0"},
                {"publishedAt": "2026-10-22T05:40:41Z", "tagName": "0.4.0"}
            ]
        )
    )
    for tag in ("0.4.0", "0.5.0"):
        fp.register(
            ["gh", "release", "view", tag, fp.any()],
            stdout = viewed({Pack.COOPS: [coops]}, days=2, tag=tag)
        )

    if chosen is None:
        with raises(
            Unseeded,
            match = "^no release was published by the end of 2026-10-21$"
        ):
            Release.chosen(named)
    else:
        assert Release.chosen(named).tag == chosen


def test_a_release_whose_tag_reads_as_no_version_is_passed_over(
    coops    : Path,
    released : Releasing
):
    """
    Asserts that a release whose tag reads as no version, as one published
    from the browser can, is passed over rather than stopping every seed.
    """
    released(carried={Pack.COOPS: [coops]}, skipped=("browser-notes",))

    assert Release.carrying(Pack.COOPS).tag == "0.4.0"


@mark.usefixtures("data")
def test_a_release_keeps_its_downloads_in_the_repository_s_cache():
    """
    Asserts that a seed keeps each file it downloads under the repository's
    `.cache/releases/`.
    """
    assert Release.cache() == Store.repository() / ".cache" / "releases"


@mark.usefixtures("dated")
def test_a_seed_from_a_chosen_release_lacking_the_tar_seeds_nothing(
    coops    : Path,
    fp       : FakeProcess,
    released : Releasing
):
    """
    Asserts that a seed from a chosen release carrying no tar of its pack,
    whole or in pieces, moves nothing and names the release and the tar.
    """
    fp.register(
        ["gh", "release", "view", "0.4.0", fp.any()],
        stdout = viewed({Pack.COOPS: [coops]}, days=2)
    )

    assert Pack.ERDDAP.seed(
        lagging = lambda instant: [instant],
        release = Release.chosen("0.4.0"),
        take    = lambda lacking, staged: len(lacking)
    ) == Seeded(pack=Pack.ERDDAP, why="0.4.0 has no pinned OCI snapshot")


@mark.parametrize(
    "state, digest, holds",
    [
        param("uploaded", "sha256:ab", True, id="uploaded with the digest"),
        param("uploaded", "sha256:cd", False, id="another digest"),
        param("uploaded", None, False, id="no digest listed"),
        param("open", "sha256:ab", False, id="another state")
    ]
)
def test_an_asset_holds_a_digest_only_uploaded_and_listing_it(
    digest : str | None,
    holds  : bool,
    state  : str
):
    """
    Asserts that GitHub holds a file under a digest only where the asset
    reads `uploaded` and lists that digest, so an asset listing no digest or
    another, or one an upload left in another state, holds none.
    """
    assert Asset(digest=digest, name="coops.tar.zst", state=state).holds("ab") is holds


def test_a_restored_file_keeps_the_time_it_was_unpacked_while_its_tar_keeps_time_zero(
    released : Releasing,
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that each file `restored` moves out of a tar, its
    `manifest.json` among them, carries a modification time no earlier than
    a file written just before the restore, while every entry of the tar
    keeps time zero.
    """
    tars   = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    clone  = tmp_path / "clone"
    before = tmp_path / "before"
    released(carried={Pack.COOPS: tars})
    before.touch()

    Release.tagged("0.4.0").restored(Pack.COOPS, clone)

    with opened(tars[0]) as tar:
        assert {entry.mtime for entry in tar} == {0}
    assert (clone / "gauges" / "NWLON_8418150" / "manifest.json").is_file()
    assert all(
        path.stat().st_mtime_ns >= before.stat().st_mtime_ns
        for path in clone.rglob("*")
    )


@mark.parametrize(
    "seeding",
    [
        param(lambda: Release.carrying(Pack.COOPS), id="listing the releases"),
        param(
            lambda: Release.streamed(
                Asset(digest=None, name="coops.tar.zst", state="uploaded"),
                "0.4.0"
            ),
            id = "streaming a piece"
        )
    ]
)
def test_a_seed_where_gh_cannot_run_names_why(
    monkeypatch : MonkeyPatch,
    seeding     : Callable[[], object],
    tmp_path    : Path
):
    """
    Asserts that a machine whose path holds no `gh` stops the seed naming
    why `gh` could not run, whether listing the releases or streaming
    a piece.
    """
    monkeypatch.setenv("PATH", str(tmp_path))

    with raises(Unseeded, match=r"^gh could not run \("):
        seeding()


def test_a_tar_holds_each_file_under_its_path_below_data_in_the_same_bytes_each_time(
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that a tar holds each file under its path below the store's
    root, in the order of those paths, every entry with no time, owner, or
    group of its own and with mode `0o644` whatever mode the file holds, so
    packing the same files again writes the same bytes.
    """
    (station / MONTH).chmod(0o755)
    (first,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "first",
        root      = tmp_path / "data"
    )

    for file in station.iterdir():
        utime(file, (0, NOON.timestamp()))

    (again,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "again",
        root      = tmp_path / "data"
    )

    with opened(first, "r:zst") as tar:
        entries = [
            (entry.name, entry.mtime, entry.uid, entry.uname, entry.mode)
            for entry in tar
        ]

    assert entries == [
        (f"gauges/NWLON_8418150/{MONTH}", 0, 0, "", 0o644),
        ("gauges/NWLON_8418150/manifest.json", 0, 0, "", 0o644)
    ]
    assert first.read_bytes() == again.read_bytes()


def test_a_tar_is_read_by_version_rather_than_by_when_it_was_published(
    coops    : Path,
    released : Releasing
):
    """
    Asserts that a patch of an earlier release, listed first since it was
    published last, does not stand in for a release of a higher version.
    """
    released(
        carried = {Pack.COOPS: [coops]},
        others  = {Pack.COOPS: [coops]},
        skipped = ("0.3.1", "0.3.0")
    )

    assert Release.carrying(Pack.COOPS).tag == "0.4.0"


def test_a_tar_matches_bytes_repeated_past_the_window_zstd_keeps_by_default(
    tmp_path: Path
):
    """
    Asserts that a tar holding the same 6 MB twice, farther apart than the
    4 MB window zstd's level 10 keeps by default, packs to little more than
    one copy, as the 2^27-byte window `Tar.write` opens finds the repeat.
    """
    station = tmp_path / "data" / "gauges" / "NWLON_8418150"
    station.mkdir(parents=True)
    block = default_rng(1).bytes(6_000_000)

    for name in ("first.parquet", "second.parquet"):
        (station / name).write_bytes(block)

    (tar,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "packs",
        root      = tmp_path / "data"
    )

    assert tar.stat().st_size < 7_000_000


def test_a_tar_no_published_release_carries_is_named(released: Releasing):
    """
    Asserts that a tar no release the repository has published carries
    stops the seed naming it, whether no release is published or each one
    published carries no tar.
    """
    released(skipped=("0.5.0",))

    with raises(
        Unseeded,
        match = "^no release the repository has published carries geoid"
    ):
        Release.carrying(Pack.GEOID)


def test_a_tar_of_the_largest_file_github_attaches_is_written_whole(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that the largest file written is one byte under the 2 GiB GitHub
    allows a release file, and that a tar of exactly that size is written
    whole under its own name.
    """
    assert Release.largest == 2 * 1024**3 - 1

    (written,) = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    monkeypatch.setattr(Release, "largest", written.stat().st_size)

    assert tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "again",
        root      = tmp_path / "data"
    ) == [tmp_path / "again" / "coops.tar.zst"]


def test_a_tar_uses_level_3_clamped_window_and_ldm_only_above_16_mib():
    """
    Asserts that `Tar.zstd_options` selects level 3 with checksum, clamps
    `window_log` to the archive's uncompressed size within `[10, 27]`, and
    enables long-distance matching only at or above 16 MiB.
    """
    huge = Tar.zstd_options(512 * 1024 * 1024)

    assert Tar.zstd_options(4096) == {
        CompressionParameter.checksum_flag                 : True,
        CompressionParameter.compression_level             : 3,
        CompressionParameter.enable_long_distance_matching : False,
        CompressionParameter.window_log: 12
    }
    assert Tar.zstd_options(32 * 1024 * 1024) == {
        CompressionParameter.checksum_flag                 : True,
        CompressionParameter.compression_level             : 3,
        CompressionParameter.enable_long_distance_matching : True,
        CompressionParameter.window_log: 25
    }
    assert huge[CompressionParameter.window_log] == 27
    assert huge[CompressionParameter.enable_long_distance_matching] is True


def test_an_asset_reading_as_its_listed_digest_passes():
    """
    Asserts that a downloaded file whose SHA-256 digest is the one GitHub
    lists passes the check.
    """
    read = sha256(b"tar").hexdigest()

    Asset(digest=f"sha256:{read}", name="swot-expert.tar.zst", state="uploaded").check(
        read
    )


@mark.usefixtures("unshared")
def test_pin_held_verifies_sha256_not_size_alone(tmp_path: Path):
    """
    Asserts that `Pin.held` rejects a cached file matching byte size but
    holding tampered bytes.
    """
    content = b"good"
    pin     = Pin(digest=f"sha256:{sha256(content).hexdigest()}", size=len(content))
    pin.kept.parent.mkdir(exist_ok=True, parents=True)
    pin.kept.write_bytes(b"evil")

    assert not pin.held
    pin.kept.write_bytes(content)
    assert pin.held


@fixture
def recorded(monkeypatch: MonkeyPatch, tmp_path: Path) -> Packed:
    """
    Writes the NOAA stations' tar into `tmp_path` as two pieces, one holding
    as many bytes as a release file allows, set at 4, and one holding fewer,
    beside the record of what it was packed from.

    Returns:
        That record.
    """
    packed = Packed(
        fingerprints = {
            "gauges/NWLON_8418150": Fingerprint(
                digests  = {"20250601T000000Z--20250701T000000Z.parquet": "ab"},
                manifest = '{"station": "8418150"}'
            )
        }
    )
    monkeypatch.setattr(Release, "largest", 4)
    (tmp_path / "coops.tar.zst.1").write_bytes(b"full")
    (tmp_path / "coops.tar.zst.2").write_bytes(b"pa")
    packed.write(tmp_path, Pack.COOPS.tar)

    return packed


@mark.parametrize(
    "update",
    [param({"fingerprints": {}}, id="other fingerprints")]
)
def test_a_tar_is_written_again_under_a_record_reading_otherwise(
    recorded : Packed,
    tmp_path : Path,
    update   : dict
):
    """
    Asserts that a tar whose record of what it was packed from reads
    otherwise in the fingerprint of a record whose files it holds is not
    kept, where the same record keeps the tar's pieces in order.
    """

    assert (
        recorded.kept(tmp_path, Pack.COOPS.tar),
        recorded.model_copy(update=update).kept(tmp_path, Pack.COOPS.tar)
    ) == ([tmp_path / "coops.tar.zst.1", tmp_path / "coops.tar.zst.2"], [])


@mark.parametrize(
    "altered",
    [
        param(lambda folder: (folder / "coops.json").unlink(), id="no record"),
        param(lambda folder: (folder / "coops.json").write_text("{"), id="not JSON"),
        param(
            lambda folder: (folder / "coops.json").write_text('{"code": ""}'),
            id = "a record of another shape"
        ),
        param(
            lambda folder: (folder / "coops.tar.zst.2").unlink(),
            id = "a piece missing"
        ),
        param(
            lambda folder: (folder / "coops.tar.zst.1").write_bytes(b"fu"),
            id = "a full piece cut short"
        )
    ]
)
def test_a_tar_is_written_again_without_its_record_or_short_of_a_piece(
    altered  : Callable[[Path], object],
    recorded : Packed,
    tmp_path : Path
):
    """
    Asserts that a tar is not kept where its record of what it was packed
    from is missing, is not JSON, or is JSON of another shape, or where its
    pieces no longer read as a whole tar, as one missing its last piece or
    holding a full piece cut short.
    """
    altered(tmp_path)

    assert recorded.kept(tmp_path, Pack.COOPS.tar) == []


@mark.parametrize(
    "title, version, successor",
    [
        param("0.4", "0.4.0", "0.5", id="minor"),
        param("0.9", "0.9.0", "0.10", id="two-digit-minor"),
        param("1.0", "1.0.0", "1.1", id="major"),
        param("1.0.1", "1.0.1", "1.1", id="patch")
    ]
)
def test_a_milestone_names_the_release_it_ships_and_the_next_minor_line(
    successor : str,
    title     : str,
    version   : str
):
    """
    Asserts that the release a milestone ships is its title padded to
    three parts, so a title naming a patch ships that patch, and that the
    milestone after it is named for the next minor release.
    """
    milestone = Milestone(
        description = None,
        number      = 4,
        title       = title
    )

    assert (milestone.version, milestone.successor) == (version, successor)


@mark.parametrize("title", ["Backlog", "1.3 cleanup", "Fall 2026"])
def test_a_milestone_titled_outside_the_version_form_stops_on_one_line(title: str):
    """
    Asserts that reading the version of a milestone whose title is no
    version exits with one line naming the milestone and the form its title
    takes, rather than raising `InvalidVersion`.
    """
    milestone = Milestone(
        description = None,
        number      = 4,
        title       = title
    )

    with raises(
        SystemExit,
        match = f"^Milestone {escape(title)} is titled outside the version form "
        "a milestone takes, such as 1.3.$"
    ):
        milestone.line


@mark.parametrize(
    "running, read",
    [
        param("0.3.0", None, id="earlier than every release"),
        param("0.4.0", "0.4.0", id="its own tag"),
        param("0.6.0", "0.6.0", id="its own tag ahead of a later release"),
        param("0.7.0", "0.7.0", id="the newest")
    ]
)
def test_a_seed_reads_no_release_later_than_the_code_running(
    coops       : Path,
    monkeypatch : MonkeyPatch,
    read        : str | None,
    released    : Releasing,
    running     : str
):
    """
    Asserts that a tar is read from the newest release at or before the
    version of the package running, so a checkout of a tag reads its own tar
    however many releases are published after it.
    """
    monkeypatch.setattr(releases, "version", lambda name: running)
    released(
        carried = {Pack.COOPS: [coops]},
        others  = {Pack.COOPS: [coops]},
        skipped = ("0.7.0", "0.6.0")
    )

    if read is None:
        with raises(Unseeded, match="no release the repository has published"):
            Release.carrying(Pack.COOPS)
    else:
        assert Release.carrying(Pack.COOPS).tag == read


def test_pack_segment_for_and_settled_through_bucket_calval_and_decades():
    """
    Asserts that `Pack.settled_through` and `Pack.segment_for` bundle
    frozen CalVal cycles (`>= 400`) under `calval`, group completed 10-cycle
    science decades (`001-010`, `041-050`) once a newer decade has begun,
    and keep active science cycles individual.
    """
    assert Pack.settled_through([1, 5, 10]) == 0
    assert Pack.settled_through([1, 11]) == 10
    assert Pack.settled_through([1, 52, 474]) == 50
    assert Pack.settled_through([474, 500]) == 0

    assert Pack.segment_for("474", settled_through=50) == "calval"
    assert Pack.segment_for("001", settled_through=10) == "001-010"
    assert Pack.segment_for("010", settled_through=10) == "001-010"
    assert Pack.segment_for("011", settled_through=10) == "011"
    assert Pack.segment_for("050", settled_through=50) == "041-050"
    assert Pack.segment_for("051", settled_through=50) == "051"


def test_pack_segment_for_bundles_calval_cycles_400_and_above():
    """
    Asserts that `Pack.segment_for` keeps science cycles (`< 400`) under
    their three-digit cycle string and bundles frozen CalVal cycles (`>=
    400`) under `calval`.
    """
    assert Pack.segment_for("001") == "001"
    assert Pack.segment_for("399") == "399"
    assert Pack.segment_for("400") == "calval"
    assert Pack.segment_for("578") == "calval"


@mark.parametrize(
    ("cycle", "settled"),
    [
        param("001", 10, id="settled-decade"),
        param("474", 0, id="calval")
    ]
)
def test_the_swot_page_names_each_archive_a_seed_reads(cycle: str, settled: int):
    """
    Asserts that the section of the SWOT page on seeding names the archive
    `Pack.segment_for` packs a settled decade and a CalVal cycle under, and
    seeds from the snapshot `data.toml` pins rather than the newest release.
    """
    page    = (ROOT / "docs/pages/data/swot.md").read_text(encoding="utf-8")
    seeding = page.partition("### Seeding From a Release")[2].partition("\n### ")[0]

    assert f"`{Pack.segment_for(cycle, settled_through=settled)}`" in seeding
    assert "the OCI snapshot `data.toml` pins" in seeding
    assert "newest release" not in seeding


@mark.parametrize(
    ("heading", "page"),
    [
        param("### The First Fetch", "data/series.md", id="noaa-stations"),
        param("### A USGS Gauge's Windows", "data/series.md", id="usgs-gauges"),
        param("## Rebuilding the Table", "data/stations.md", id="catalog-answers"),
        param("## Save the AVISO+ Login", "reproduce/clone.md", id="level-3-passes")
    ]
)
def test_each_section_on_a_seed_names_the_pinned_snapshot(heading: str, page: str):
    """
    Asserts that each section of a page setting out what a fetch seeds names
    the OCI snapshot `data.toml` pins as the seed's source, and none names
    the newest release.
    """
    text    = (ROOT / "docs/pages" / page).read_text(encoding="utf-8")
    section = text.partition(f"{heading}\n")[2].partition("\n#")[0]

    assert "the OCI snapshot `data.toml` pins" in section
    assert "newest release" not in section


def test_unpacking_a_pack_the_release_spans_no_tar_of_is_refused(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that unpacking a pack of which the release spans no tar stops
    before it stages anything, naming the release and the tar.
    """
    release = Release.model_validate(
        {"publishedAt": "2026-10-10T00:00:00Z", "tagName": "0.4.0", "assets": []}
    )

    with (
        raises(Unseeded, match=r"^release 0\.4\.0, .*carries no whole coops"),
        release.unpacked(Pack.COOPS, tmp_path / "data")
    ):
        pass

    assert not (tmp_path / "data").exists()


def test_unpacking_a_piece_a_worktree_keeps_in_other_bytes_names_its_path(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a piece a worktree's own cache keeps no longer reading as
    its listed digest stops the seed before the block runs, naming the path
    that keeps it and leaving it in place.
    """
    written = _split_legacy(
        tar = tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )[0],
        size = 64
    )
    worktree = tmp_path / "worktrees" / "main"
    (held := worktree / ".cache" / "releases").mkdir(parents=True)
    (spoiled := held / Fingerprint.digest(written[-1])).write_bytes(b"other")
    monkeypatch.setattr(
        Worktrees,
        "read",
        classmethod(lambda cls, checkout: Worktrees(paths=(worktree,), root=tmp_path))
    )
    released(carried={Pack.COOPS: written})

    with raises(Unseeded, match=rf", as {spoiled} keeps it$"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, tmp_path / "store"):
            raise AssertionError("the block ran")

    assert spoiled.read_bytes() == b"other"


def test_unpacking_a_release_removes_no_file_from_the_cache(
    pins     : Path,
    released : Releasing,
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that once a tar is read whole, the download cache still holds a
    file the package's `packs.json` does not pin, such as a tar an earlier
    record pinned, beside each file the record pins.
    """
    written = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    released(carried={Pack.COOPS: written})
    record = Packs(
        assets = frozendict(
            {
                path.name: Pin(
                    digest = f"sha256:{Fingerprint.digest(path)}",
                    size   = path.stat().st_size
                )
                for path in written
            }
        ),
        parts = "0" * 64
    )
    Packs.destination().write_text(record.model_dump_json())

    Release.cache().mkdir(parents=True)
    (Release.cache() / ("0" * 64)).write_bytes(b"earlier")

    with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, tmp_path / "store"):
        pass

    assert sorted(path.name for path in Release.cache().iterdir()) == sorted(
        ["0" * 64, *(pin.hexdigest for pin in record.assets.values())]
    )


@fixture
def worktrees(monkeypatch: MonkeyPatch, tmp_path: Path) -> dict[str, Path]:
    """
    Poses a bare clone in `tmp_path` holding the worktrees `main` and
    `7-update`, the package installed from `main`, whose `packs.json` sits
    at its root, and no tag a replay seeded.

    Returns:
        The `.cache/releases/` the clone shares under `shared`, and that of
        each worktree under its name.
    """
    paths = (tmp_path / "worktrees" / "main", tmp_path / "worktrees" / "7-update")
    monkeypatch.setattr(
        Worktrees,
        "read",
        classmethod(lambda cls, checkout: Worktrees(paths=paths, root=tmp_path))
    )
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: paths[0]))
    monkeypatch.setattr(
        Packs,
        "destination",
        classmethod(lambda cls: paths[0] / "packs.json")
    )

    folders = {"shared": tmp_path / ".cache" / "releases"} | {
        path.name: path / ".cache" / "releases" for path in paths
    }
    for folder in folders.values():
        folder.mkdir(parents=True)

    return folders


@mark.parametrize(
    ("held", "found"),
    [
        param(("shared", "main"), "shared", id="shared first"),
        param(("main",), "main", id="a worktree's own"),
        param((), "shared", id="held nowhere")
    ]
)
def test_a_pinned_file_is_read_from_the_shared_cache_or_a_worktree_s_own(
    found     : str,
    held      : tuple[str, ...],
    worktrees : dict[str, Path]
):
    """
    Asserts that the cache every worktree shares sits beside the clone's git
    directory, and that a pinned file is read from it, or from the cache of
    a worktree holding it where the shared one lacks it, and is placed in
    the shared one where none holds it.
    """
    for name in held:
        (worktrees[name] / "ab").write_bytes(b"tar")

    assert (Release.cache(), Release.kept("ab")) == (
        worktrees["shared"],
        worktrees[found] / "ab"
    )


def test_unpacking_a_tar_closing_on_another_checksum_moves_nothing(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a tar whose zstd frame closes on a checksum its content
    does not read as, though the file reads as its listed digest, stops the
    seed before the block runs, leaving no staging directory behind.
    """
    station = tmp_path / "data" / "gauges" / "NWLON_8418150"
    station.mkdir(parents=True)
    # The tar ends within the first 128 KiB ZstdFile reads, short of its checksum.
    (station / MONTH).write_bytes(default_rng(1).bytes(125_000))
    (tar,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "packs",
        root      = tmp_path / "data"
    )
    tar.write_bytes(tar.read_bytes()[:-1] + bytes([tar.read_bytes()[-1] ^ 0xFF]))
    released(carried={Pack.COOPS: [tar]})
    root = tmp_path / "store"

    with raises(Unseeded, match="carries no whole coops.tar.zst$"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []


def test_unpacking_a_tar_naming_a_path_outside_its_staging_directory_is_refused(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a tar holding an entry whose path climbs out of the staging
    directory is refused while it is unpacked, even where it reads as the
    digest GitHub lists, writing nothing under the root and leaving no
    staging directory behind.
    """
    tar = tmp_path / Pack.COOPS.asset
    with opened(tar, "w:zst") as packed:
        packed.addfile(TarInfo("../escaped"))
    released(carried={Pack.COOPS: [tar]})
    root = tmp_path / "store"

    with raises(OutsideDestinationError):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []


def test_unpacking_a_tar_whose_later_piece_differs_from_its_digest_moves_nothing(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a tar whose last piece the download cache keeps no longer
    reading as the digest GitHub lists for it stops the seed on that piece
    before the block runs, removing the piece from the cache.
    """
    written = _split_legacy(
        tar = tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )[0],
        size = 64
    )
    released(carried={Pack.COOPS: written})
    kept = Release.cache() / Fingerprint.digest(written[-1])
    kept.parent.mkdir(parents=True)
    kept.write_bytes(b"other")

    with raises(Unseeded, match=rf"^{written[-1].name} reads as sha256:"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, tmp_path / "store"):
            raise AssertionError("the block ran")

    assert not kept.exists()


def test_unpacking_pieces_of_two_tars_moves_nothing(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that the first piece of one tar beside the later pieces of
    another tar of the same files in other bytes, each piece reading as its
    listed digest, stops the seed before the block runs, since the joined
    tar differs from the checksum its frame closes on, leaving no staging
    directory behind.
    """
    tars = []

    for seed in (1, 2):
        station = tmp_path / str(seed) / "data" / "gauges" / "NWLON_8418150"
        station.mkdir(parents=True)
        (station / MONTH).write_bytes(default_rng(seed).bytes(40_000))
        tars.append(
            _split_legacy(
                tar = tarred(
                    Pack.COOPS,
                    station,
                    directory = tmp_path / str(seed) / "packs",
                    root      = tmp_path / str(seed) / "data"
                )[0],
                size = 4096
            )
        )

    released(carried={Pack.COOPS: [tars[0][0], *tars[1][1:]]})
    root = tmp_path / "store"

    with raises(Unseeded, match="carries no whole coops.tar.zst$"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []


def test_unpacking_reads_in_place_each_piece_a_worktree_keeps(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a tar whose pieces only a worktree's own `.cache/releases/`
    keeps unpacks from those files in place, downloading none, linking none
    into the shared cache, and leaving each as it was.
    """
    written = _split_legacy(
        tar = tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )[0],
        size = 64
    )
    worktree = tmp_path / "worktrees" / "main"
    held     = worktree / ".cache" / "releases"
    held.mkdir(parents=True)
    for piece in written:
        (held / Fingerprint.digest(piece)).write_bytes(piece.read_bytes())
    monkeypatch.setattr(
        Worktrees,
        "read",
        classmethod(lambda cls, checkout: Worktrees(paths=(worktree,), root=tmp_path))
    )
    released(carried={Pack.COOPS: written})
    kept = {path.name: path.stat().st_ino for path in held.iterdir()}

    with Release.carrying(Pack.COOPS).unpacked(
        Pack.COOPS,
        tmp_path / "store"
    ) as staged:
        unpacked = sorted(path.name for path in staged.rglob("*") if path.is_file())

    assert (
        unpacked,
        [call for call in released.calls if call[:3] == ["gh", "release", "download"]],
        list(Release.cache().glob("*")),
        {path.name: path.stat().st_ino for path in held.iterdir()}
    ) == (sorted(path.name for path in station.iterdir()), [], [], kept)


@mark.usefixtures("unshared")
def test_release_download_anonymous_caches_verifies_seals_and_refuses_mismatch(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Release.download_anonymous` downloads a historical release
    asset over plain HTTPS without `gh`, verifies SHA-256, seals it at
    `0o444`, hits cache on a second call, and rejects digest mismatches and
    transport failures as `Unseeded`.
    """
    from stat import S_IMODE
    from tidemark.sources.services.schemas import Fetched

    payload = b"historical-tar-bytes"
    digest  = f"sha256:{sha256(payload).hexdigest()}"
    asset   = Asset(digest=digest, name="coops.tar.zst", state="uploaded")
    calls   = 0

    class _Stream:

        def __enter__(self) -> _Stream:
            return self

        def __exit__(self, *args: object) -> bool:
            return False

        def iter_content(self, chunk_size: int = 1024) -> Iterator[bytes]:
            yield payload

    def fake_answered(
        url      : str,
        *,
        deadline : object = None,
        read     : Callable[[_Stream], object] | None = None,
        stream   : bool = False
    ) -> object:
        nonlocal calls
        calls += 1
        assert "/releases/download/1.4.0/coops.tar.zst" in url
        assert read is not None
        return read(_Stream())

    monkeypatch.setattr(Fetched, "answered", staticmethod(fake_answered))

    cached = Release.download_anonymous(asset, "1.4.0")
    assert cached.read_bytes() == payload
    assert S_IMODE(cached.stat().st_mode) == 0o444
    assert calls == 1

    # Second call hits cache with zero network requests.
    assert Release.download_anonymous(asset, "1.4.0") == cached
    assert calls == 1

    # Digest mismatch raises Unseeded.
    bad = Asset(digest="sha256:" + "0" * 64, name="coops.tar.zst", state="uploaded")
    with raises(Unseeded, match="reads as sha256:"):
        Release.download_anonymous(bad, "1.4.0")

    # Transport error raises Unseeded.
    def _boom(
        url      : str,
        *,
        deadline : object = None,
        read     : Callable[[_Stream], object] | None = None,
        stream   : bool = False
    ):
        raise RuntimeError("connection reset")

    monkeypatch.setattr(Fetched, "answered", staticmethod(_boom))
    with raises(Unseeded, match="could not download"):
        Release.download_anonymous(bad, "1.4.0")


@mark.usefixtures("data", "pins")
def test_pack_seed_with_snapshot_manifest_computes_cutoff_from_origins(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that `Pack.seed()` with `SnapshotManifest` computes its cutoff
    from `Origins.shipped()` (newest gauge reading / newest SWOT pass start)
    instead of `datetime.now(UTC)`, skipping OCI pulls when local data is
    already caught up, and pulling and unpacking layers when lagging.
    """
    from datetime                      import UTC, datetime, timedelta
    from tidemark.sources.storage.oci  import (
        LayerDescriptor, OciLayout, OciPuller,
        PACK_LAYER_MEDIA_TYPE, SnapshotManifest
    )
    from tidemark.sources.storage.store import Pinned

    monkeypatch.setattr(
        Origins,
        "destination",
        classmethod(lambda cls: tmp_path / "parts.json")
    )

    (tar_path,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "built",
        root      = tmp_path / "data"
    )
    layout       = OciLayout(root=tmp_path / "oci")
    digest, size = layout.put_file(tar_path)
    blob_path    = layout.blob(digest)
    swot_layer   = LayerDescriptor(
        digest            = digest,
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.SWOT_EXPERT),
        size              = size,
        title             = Pack.SWOT_EXPERT.asset,
        uncompressed_size = size
    )
    coops_layer = LayerDescriptor(
        digest            = digest,
        files             = 2,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.COOPS),
        size              = size,
        title             = Pack.COOPS.asset,
        uncompressed_size = size
    )
    gnss_layer = LayerDescriptor(
        digest            = digest,
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.GNSS),
        size              = size,
        title             = Pack.GNSS.asset,
        uncompressed_size = size
    )
    notice = tmp_path / "NOTICE.md"
    notice.write_bytes(b"notice")
    parts = tmp_path / "parts.json"
    parts.write_bytes(b"{}")
    monkeypatch.setenv("ORAS_CACHE", str(layout.root))
    snapshot = SnapshotManifest.assembled(
        [coops_layer, gnss_layer, swot_layer],
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
    snapshot.write()

    gauge_through = datetime(2026, 6, 15, 12, 0, tzinfo=UTC)
    pass_start    = datetime(2026, 5, 10, 8, 30, 0, tzinfo=UTC)
    swot_name     = (
        "SWOT_L2_LR_SSH_Expert_012_007_"
        "20260510T083000_20260510T092000_PGD0_01.nc"
    )
    Origins(
        compare = frozendict(
            {
                "gauges/8419317": Fingerprint(
                    digests  = frozendict(),
                    manifest = None,
                    readings = Pinned(
                        columns = frozendict({"water_level": "a" * 64}),
                        digest  = "a" * 64,
                        rows    = 10,
                        through = gauge_through
                    )
                ),

                "swot/l2/expert": Fingerprint(
                    digests = frozendict(
                        {
                            "manifest.json" : "c" * 64,
                            swot_name       : "b" * 64
                        }
                    ),
                    manifest = None,
                    readings = None
                )
            }
        )
    ).write()

    pull_calls: list[list[str]] = []

    def fake_pull_layers(
        self,
        layers     : list[LayerDescriptor],
        *,
        registry   : str,
        repository : str,
        progress   : bool = False
    ) -> tuple[dict[str, Path], int]:
        pull_calls.append([layer.title for layer in layers])
        return {layer.title: blob_path for layer in layers}, 0

    monkeypatch.setattr(OciPuller, "pull_layers", fake_pull_layers)

    # COOPS cutoff equals gauge_through: already caught up skips OCI pull.
    seen_instant: list[datetime] = []
    skipped = Pack.COOPS.seed(
        lagging = lambda instant: seen_instant.append(instant) or (
            ["station"] if gauge_through < instant else []
        ),
        take = lambda chosen, staged: len(chosen)
    )
    assert skipped is None
    assert seen_instant == [gauge_through]
    assert pull_calls == []

    # COOPS behind gauge_through pulls from OCI and unpacks into staging.
    seeded = Pack.COOPS.seed(
        lagging = lambda instant: ["station"]
        if gauge_through - timedelta(hours=1) < instant
        else [],
        take = lambda chosen, staged: len(
            list((staged / "gauges" / "NWLON_8418150").iterdir())
        )
    )
    assert seeded == Seeded(
        pack    = Pack.COOPS,
        release = f"snapshot {snapshot.digest[:19]}",
        taken   = 2
    )
    assert pull_calls == [[Pack.COOPS.asset]]

    # SWOT cutoff is pass_start + 1s: newer pass skips OCI pull.
    swot_seen: list[datetime] = []
    assert Pack.SWOT_EXPERT.seed(
        lagging = lambda instant: swot_seen.append(instant) or (
            ["newer"] if pass_start + timedelta(minutes=50) < instant else []
        ),
        take = lambda chosen, staged: 1
    ) is None
    assert swot_seen == [pass_start + timedelta(seconds=1)]

    # Non-timestamped pack falls back to overall max; empty Origins gives datetime.min.
    gnss_seen: list[datetime] = []
    Pack.GNSS.seed(
        lagging = lambda instant: gnss_seen.append(instant) or [],
        take    = lambda chosen, staged: 0
    )
    assert gnss_seen == [gauge_through]

    Origins().write()
    empty_seen: list[datetime] = []
    Pack.GNSS.seed(
        lagging = lambda instant: empty_seen.append(instant) or [],
        take    = lambda chosen, staged: 0
    )
    assert empty_seen == [datetime.min.replace(tzinfo=UTC)]

    # An explicit release uses its own pin and publication date.
    explicit = Release(
        assets      = [],
        publishedAt = datetime(2026, 7, 1, tzinfo=UTC),
        tagName     = "2.0.0"
    )
    monkeypatch.setattr(
        SnapshotManifest,
        "resolved",
        classmethod(lambda cls, ref: snapshot if ref == "2.0.0" else None)
    )
    rel_seen: list[datetime] = []
    rel_seeded               = Pack.COOPS.seed(
        lagging = lambda instant: rel_seen.append(instant) or ["station"],
        release = explicit,
        take    = lambda chosen, staged: 1
    )
    assert rel_seen == [explicit.published]
    assert rel_seeded == Seeded(pack=Pack.COOPS, release=explicit.named, taken=1)


@mark.usefixtures("unshared")
def test_release_anonymous_rest_metadata_and_public_fallbacks(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `Release.listed_anonymous`, `Release.tagged_anonymous`,
    `Release.tagged_public`, and `Release.downloaded_public` parse GitHub
    REST API payloads without `gh` auth, skip drafts/prereleases, fall back
    when `gh` fails, and preserve `gh`'s error when both fail.
    """
    from tidemark.sources.services.schemas import Fetched

    payload      = b"site-index"
    rest_entries = [
        {
            "draft"        : True,
            "prerelease"   : False,
            "published_at" : "2026-11-02T00:00:00Z",
            "tag_name"     : "2.1.0",
            "assets"       : []
        },
        {
            "assets"       : [
                {
                    "digest"         : f"sha256:{sha256(payload).hexdigest()}",
                    "download_count" : 7,
                    "name"           : "site-index.json",
                    "state"          : "uploaded"
                }
            ],
            "draft"        : False,
            "prerelease"   : False,
            "published_at" : "2026-11-01T00:00:00Z",
            "tag_name"     : "2.0.0"
        }
    ]

    class _FakeResp:

        def __enter__(self) -> _FakeResp:
            return self

        def __exit__(self, *args: object) -> bool:
            return False

        def __init__(self, data: object):
            self._data = data

        def iter_content(self, chunk_size: int = 1024) -> Iterator[bytes]:
            yield payload

        def json(self) -> object:
            return self._data

    def fake_answered(
        url  : str,
        *,
        read : Callable[[_FakeResp], object] | None = None,
        **kw : object
    ) -> object:

        if url.endswith("/releases"):
            return read(_FakeResp(rest_entries))
        if url.endswith("/releases/tags/2.0.0"):
            return read(_FakeResp(rest_entries[1]))
        if url.endswith("/releases/tags/draft"):
            return read(_FakeResp(rest_entries[0]))
        if "/releases/download/2.0.0/site-index.json" in url:
            return read(_FakeResp(payload))
        raise RuntimeError("404")

    monkeypatch.setattr(Fetched, "answered", staticmethod(fake_answered))

    listed = Release.listed_anonymous()
    assert [rel.tag for rel in listed] == ["2.0.0"]
    assert listed[0].carried["site-index.json"].downloads == 7

    # tagged_public falls back to tagged_anonymous when gh fails.
    fp.register(["gh", fp.any()], returncode=1, stderr="not logged in\n")
    rel = Release.tagged_public("2.0.0")
    assert rel.tag == "2.0.0"

    # downloaded_public falls back to download_anonymous when gh fails.
    fp.register(["gh", fp.any()], returncode=1, stderr="not logged in\n")
    (downloaded,) = rel.downloaded_public(["site-index.json"])
    assert downloaded.read_bytes() == payload

    # Draft rejected by tagged_anonymous; both failing preserves gh error.
    with raises(Unseeded, match="is not published"):
        Release.tagged_anonymous("draft")

    fp.register(["gh", fp.any()], returncode=1, stderr="gh refused\n")
    with raises(Unseeded, match="gh refused"):
        Release.tagged_public("9.9.9")

    # Non-list / transport error in listed_anonymous raises Unseeded.
    monkeypatch.setattr(
        Fetched,
        "answered",
        staticmethod(lambda url, *, read=None, **kw: read(_FakeResp({"bad": 1})))
    )
    with raises(Unseeded, match="non-list"):
        Release.listed_anonymous()
