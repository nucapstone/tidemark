"""
Pins the release a fetch seeds from and the tars it carries, covering the
newest release carrying a tar that `gh release list` and `gh release view`
read and the line each refusal names, how long ago a release reads as
published, the digest check and the staging directory a download unpacks in,
the bytes and the names a tar is written with and the credits it opens on,
beside the numbered pieces it is written across and read back from one at a
time, and the line a seed prints.
"""

from collections.abc   import Callable, Iterator
from common.releases   import CREDIT, CREDITS, Releasing, tarred, viewed
from compression.zstd  import CompressionParameter, zstd_version_info
from datetime          import UTC, datetime
from hashlib           import sha256
from io                import StringIO
from json              import dumps
from numpy.random      import default_rng
from os                import utime
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from tarfile           import OutsideDestinationError, TarInfo, open as opened
from unittest.mock     import Mock

from tidemark.site.citations.licenses    import Licensing
from tidemark.site.citations.schemas     import Bibliography
from tidemark.site.identity.schemas      import Terminal
from tidemark.site.identity.terminal     import Status
from tidemark.sources.storage            import releases
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import (
    Asset, Compared, Credit, Joined, Milestone, Pack, Packed, Pieces, Release, Seeded
)
from tidemark.sources.storage.store      import Fingerprint, Store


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
    (station / "means.parquet").write_bytes(b"means")

    return station


@mark.parametrize(
    "digest",
    [
        param("sha256:0000", id="another"),
        param(None, id="none listed")
    ]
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
    downloaded = tmp_path / "coops.tar.zst"
    downloaded.write_bytes(b"tar")
    read = f"sha256:{sha256(b'tar').hexdigest()}"

    with raises(Unseeded, match=f"coops.tar.zst reads as {read}, where GitHub lists"):
        Asset(digest=digest, name="coops.tar.zst", state="uploaded").check(downloaded)


def test_a_comparison_names_each_file_differing_once():
    """
    Asserts that the files a draft and a pack hold otherwise are the stale
    ones and then the lacking ones, a file stale on the draft and lacking
    from it named once.
    """
    assert Compared(
        kept    = ("coops.tar.zst.1",),
        lacking = ("coops.tar.zst.2", "coops.tar.zst.3"),
        stale   = ("coops.tar.zst.2", "coops.tar.zst.4")
    ).differing == ["coops.tar.zst.2", "coops.tar.zst.4", "coops.tar.zst.3"]


@mark.parametrize(
    "pack, files, counted",
    [
        param(Pack.CATALOG, 48, "48 catalog responses", id="responses"),
        param(Pack.COOPS, 1, "1 NOAA month", id="one-month"),
        param(Pack.COOPS, 1561, "1,561 NOAA months", id="months"),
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
                "mise run data:fetch:gauges", "mise run data:fetch:geoid",
                "mise run data:fetch:gnss --refresh", "mise run data:fetch:swot --yes",
                "mise run data:fetch:swot l3 --yes"
            ],
            id = "release day"
        ),
        param(
            True,
            [
                "mise run data:catalog -- --check",
                "mise run data:fetch:coast --refresh",
                "mise run data:fetch:gauges --refresh",
                "mise run data:fetch:geoid --refresh",
                "mise run data:fetch:gnss --refresh",
                "mise run data:fetch:swot --yes --refresh",
                "mise run data:fetch:swot l3 --yes --refresh"
            ],
            id = "refresh"
        )
    ]
)
def test_each_tar_names_the_fetch_that_fills_it(commands: list[str], refresh: bool):
    """
    Asserts that the tars name each fetch once, in their order, asking NGL
    for its newest table on every release day and every other source for
    every file again under `refresh` alone, the catalog's check asking no
    source at all.
    """
    assert list(dict.fromkeys(pack.fetch(refresh=refresh) for pack in Pack)) == commands


@mark.parametrize("pack", Pack)
def test_each_tar_is_attached_under_its_sources_name(pack: Pack):
    """
    Asserts that each tar is attached to a release under the name of the
    service its files come from, as a Zstandard tar.
    """
    assert pack.asset == f"{pack.value}.tar.zst"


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


def test_a_joined_stream_reads_each_file_in_turn_and_leaves_each_in_place(
    tmp_path: Path
):
    """
    Asserts that a joined stream reads each file it is given in turn as one
    stream, asking for the next only once it reads to the end of the one
    before, and leaves every file where it found it.
    """
    paths = [tmp_path / f"coops.tar.zst.{piece}" for piece in (1, 2, 3)]
    asked = []

    for path, data in zip(paths, (b"abc", b"de", b"f"), strict=True):
        path.write_bytes(data)

    def given() -> Iterator[Path]:
        """
        Yields each file, recording each as it is asked for.
        """
        for path in paths:
            asked.append(path.name)
            yield path

    with Joined(given()) as stream:
        unread   = list(asked)
        readable = stream.readable()
        read     = stream.read()

    assert (unread, readable, read, asked) == (
        [],
        True, b"abcdef",
        [path.name for path in paths]
    )
    assert sorted(path.name for path in tmp_path.iterdir()) == asked


@mark.parametrize(
    "refused, line",
    [
        param(
            "HTTP 404: Not Found (https://api.github.com/repos/nucapstone/tidemark)\n",
            (
                "gh answered HTTP 404: Not Found "
                "(https://api.github.com/repos/nucapstone/tidemark)"
            ),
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


def test_a_record_reads_this_modules_digest_and_zstds_version():
    """
    Asserts that the record of what a tar was packed from holds, by default,
    the SHA-256 digest of the module writing every tar and the version of
    the zstd library compressing it.
    """
    packed = Packed(credits="", fingerprints={})

    assert (packed.code, packed.zstd) == (
        sha256(Path(releases.__file__).read_bytes()).hexdigest(),
        zstd_version_info
    )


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
    monkeypatch.setattr(Release, "largest", 64)
    written = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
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
    assert Pack.COOPS.pieces(names) == pieces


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
    assert Pack.COOPS.held(sizes) is held


@mark.parametrize(
    "data, names",
    [
        param(b"", [], id="no bytes"),
        param(b"abcd", ["coops.tar.zst"], id="one full piece"),
        param(
            b"abcdefgh",
            ["coops.tar.zst.1", "coops.tar.zst.2"],
            id = "two full pieces"
        ),
        param(
            b"abcdefghi",
            ["coops.tar.zst.1", "coops.tar.zst.2", "coops.tar.zst.3"],
            id = "a last piece part full"
        )
    ]
)
def test_a_stream_in_pieces_opens_a_piece_only_once_a_byte_reaches_it(
    data     : bytes,
    names    : list[str],
    tmp_path : Path
):
    """
    Asserts that a stream of pieces of 4 bytes takes writes, filling a piece
    across the two writes that reach it, and opens a piece only once a byte
    reaches it, so a stream given nothing writes no file and one ending on
    a full piece writes no empty piece after it, and that closing it again
    leaves its files as they stand.
    """
    with Pieces(path=tmp_path / "coops.tar.zst", size=4) as stream:
        writable = stream.writable()
        stream.write(data[:3])
        stream.write(data[3:])

    stream.close()

    assert (writable, [path.name for path in stream.paths]) == (True, names)
    assert sorted(path.name for path in tmp_path.iterdir()) == names
    assert b"".join(path.read_bytes() for path in stream.paths) == data


def test_a_release_moves_every_file_of_its_tar_beneath_a_root_whatever_it_records(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `restored` moves each file of a tar to its path below the
    root, its `manifest.json` among them, whichever manifest it records,
    over a file the root already holds, leaving out the credits and no
    staging directory.
    """
    root = tmp_path / "root"
    held = root / "gauges" / "noaa"
    held.mkdir(parents=True)
    Store.manifest(held).write_text('{"recorded": "by no code running"}')
    (held / "month.parquet").write_bytes(b"month")
    pack = Pack.COOPS
    released(
        carried = {pack: tarred(pack, root, directory=tmp_path / "tars", root=root)}
    )
    clone = tmp_path / "clone"
    (clone / "gauges" / "noaa").mkdir(parents=True)
    (clone / "gauges" / "noaa" / "month.parquet").write_bytes(b"older")

    Release.tagged("0.4.0").restored(pack, clone)

    assert sorted(
        path.relative_to(clone).as_posix() for path in clone.rglob(
            "*"
        ) if path.is_file()
    ) == ["gauges/noaa/manifest.json", "gauges/noaa/month.parquet"]
    assert (clone / "gauges" / "noaa" / "month.parquet").read_bytes() == b"month"
    assert not [*clone.glob(".seed-*")]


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


def test_a_seed_from_a_chosen_release_lacking_the_tar_seeds_nothing(
    coops : Path,
    fp    : FakeProcess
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
    ) == Seeded(pack=Pack.ERDDAP, why=f"release 0.4.0 carries no {Pack.ERDDAP.asset}")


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
    monkeypatch.setattr(Release, "largest", largest)
    written = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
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
        [
            "CREDITS.md", "gauges/NWLON_8418150/manifest.json",
            "gauges/NWLON_8418150/means.parquet"
        ],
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
    monkeypatch.setattr(Release, "largest", largest)
    written = tarred(
        carried,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
    released(carried={carried: written[kept]}, digest=digest)
    root = tmp_path / "store"
    root.mkdir()

    with raises(Unseeded, match=refusal):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert not any(root.iterdir())


def test_a_seed_where_gh_cannot_run_names_why(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts that a machine whose path holds no `gh` stops the seed naming
    why `gh` could not run.
    """
    monkeypatch.setenv("PATH", str(tmp_path))

    with raises(Unseeded, match=r"^gh could not run \("):
        Release.carrying(Pack.COOPS)


def test_a_tar_holds_each_file_under_its_path_below_data_in_the_same_bytes_each_time(
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that a tar opens on the credits of its source as `CREDITS.md`
    and then holds each file under its path below the store's root, in the
    order of those paths, every entry with no time, owner, or group of its
    own and with mode `0o644` whatever mode the file holds, so packing the
    same files again writes the same bytes.
    """
    (station / "means.parquet").chmod(0o755)
    (first,) = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "first",
        root      = tmp_path / "data"
    )

    for file in station.iterdir():
        utime(file, (0, datetime.now(UTC).timestamp()))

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
        credits = (
            tar.extractfile("CREDITS.md")
               .read()
               .decode()
        )

    assert credits == CREDITS
    assert entries == [
        ("CREDITS.md", 0, 0, "", 0o644),
        ("gauges/NWLON_8418150/manifest.json", 0, 0, "", 0o644),
        ("gauges/NWLON_8418150/means.parquet", 0, 0, "", 0o644)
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


@mark.parametrize(
    "skipped",
    [param((), id="newest"), param(("0.6.0", "0.5.0"), id="older")]
)
def test_a_tar_is_read_from_the_newest_release_carrying_it(
    coops    : Path,
    released : Releasing,
    skipped  : tuple[str, ...],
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
    assert all(
        call[-2:] == ["--repo", "nucapstone/tidemark"] for call in released.calls
    )


def test_a_tar_is_written_with_long_distance_matching_over_a_2_27_byte_window(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that `Pack.write` opens its tar with long-distance matching
    over a 2^27-byte window, which leave no mark in the frame a reader could
    check.
    """
    monkeypatch.setattr(releases, "opened", spy := Mock(wraps=releases.opened))
    tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    options = spy.call_args.kwargs["options"]

    assert (
        options[CompressionParameter.enable_long_distance_matching],
        options[CompressionParameter.window_log]
    ) == (True, 27)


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


def test_a_tar_matches_bytes_repeated_past_the_window_zstd_keeps_by_default(
    tmp_path: Path
):
    """
    Asserts that a tar holding the same 6 MB twice, farther apart than the
    4 MB window zstd's level 10 keeps by default, packs to little more than
    one copy, as the 2^27-byte window `Pack.write` opens finds the repeat.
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
    monkeypatch.setattr(Release, "largest", 64)
    written = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    asked   = []
    gh      = Release.gh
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
        first.write_bytes(b"spoiled")

    assert [path.name for path in release.downloaded(names)] == [
        release.carried[name].hexdigest for name in names
    ]
    assert asked.count("download") == len(written) + spoiled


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
            (
                "Notice ▌ coops.tar.zst no NOAA month seeded, since gh answered "
                "release not found"
            ),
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


def test_a_tar_past_the_largest_file_github_attaches_is_written_in_pieces(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a tar larger than the largest file GitHub attaches to a
    release is written across numbered pieces, each no larger than that
    file, which joined in order hold the bytes the whole tar holds.
    """
    (whole,) = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    monkeypatch.setattr(Release, "largest", 64)
    pieces = tmp_path / "pieces"

    written = tarred(Pack.COOPS, station, directory=pieces, root=tmp_path / "data")

    assert [path.name for path in written] == [
        f"coops.tar.zst.{count}" for count in range(1, len(written) + 1)
    ]
    assert sorted(pieces.iterdir()) == sorted(written)
    assert max(path.stat().st_size for path in written) <= 64 < whole.stat().st_size
    assert b"".join(path.read_bytes() for path in written) == whole.read_bytes()


@mark.usefixtures("data")
def test_a_release_keeps_its_downloads_in_the_repository_s_cache():
    """
    Asserts that a seed keeps each file it downloads under the repository's
    `.cache/releases/`.
    """
    assert Release.cache() == Store.repository() / ".cache" / "releases"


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


@mark.parametrize(
    "carried, kept, lacking, stale",
    [
        param({}, (), ("coops.tar.zst.1", "coops.tar.zst.2"), (), id="fresh"),
        param(
            {
                "coops.tar.zst.1" : ("sha256:aa", "uploaded"),
                "coops.tar.zst.2" : ("sha256:bb", "uploaded")
            },
            ("coops.tar.zst.1", "coops.tar.zst.2"),
            (),
            (),
            id = "every file kept"
        ),
        param(
            {
                "coops.tar.zst.1" : ("sha256:aa", "uploaded"),
                "coops.tar.zst.2" : ("sha256:cc", "uploaded")
            },
            ("coops.tar.zst.1",),
            ("coops.tar.zst.2",),
            ("coops.tar.zst.2",),
            id = "another digest"
        ),
        param(
            {
                "coops.tar.zst.1" : (None, "uploaded"),
                "coops.tar.zst.2" : ("sha256:bb", "uploaded")
            },
            ("coops.tar.zst.2",),
            ("coops.tar.zst.1",),
            ("coops.tar.zst.1",),
            id = "no digest listed"
        ),
        param(
            {
                "coops.tar.zst.1" : ("sha256:aa", "open"),
                "coops.tar.zst.2" : ("sha256:bb", "uploaded")
            },
            ("coops.tar.zst.2",),
            ("coops.tar.zst.1",),
            ("coops.tar.zst.1",),
            id = "another state"
        ),
        param(
            {
                "coops.tar.zst.1" : ("sha256:aa", "uploaded"),
                "coops.tar.zst.2" : ("sha256:bb", "uploaded"),
                "coops.tar.zst.3" : ("sha256:dd", "uploaded")
            },
            ("coops.tar.zst.1", "coops.tar.zst.2"),
            (),
            ("coops.tar.zst.3",),
            id = "a piece past a count that shrank"
        ),
        param(
            {"coops.tar.zst": ("sha256:aa", "uploaded")},
            (),
            ("coops.tar.zst.1", "coops.tar.zst.2"),
            ("coops.tar.zst",),
            id = "the tar whole where the pack holds pieces"
        ),
        param(
            {
                "erddap.tar.zst" : ("sha256:ee", "uploaded"),
                "notes.txt"      : (None, "uploaded")
            },
            (),
            ("coops.tar.zst.1", "coops.tar.zst.2"),
            (),
            id = "another tar's file and a file of no tar"
        )
    ]
)
def test_a_tars_files_on_a_draft_are_kept_only_whole_with_the_packs_digest(
    carried : dict[str, tuple[str | None, str]],
    kept    : tuple[str, ...],
    lacking : tuple[str, ...],
    stale   : tuple[str, ...]
):
    """
    Asserts that a file of a tar on a draft is kept where it reads
    `uploaded` with the digest of the file of its name the pack holds, that
    every other file of the tar on the draft is stale, one listing no digest
    or another, one in another state, and one the pack holds under no such
    name among them, that every file the pack holds that the draft does not
    keep is lacking, and that another tar's file, a file of no tar, and the
    pack's own record play no part.
    """
    assert Pack.COOPS.compared(
        {
            name: Asset(digest=digest, name=name, state=state)
            for name, (digest, state) in carried.items()
        },
        {
            "coops.json"      : "jj",
            "coops.tar.zst.1" : "aa",
            "coops.tar.zst.2" : "bb",
            "erddap.tar.zst"  : "ee"
        }
    ) == Compared(kept=kept, lacking=lacking, stale=stale)


def test_an_asset_reading_as_its_listed_digest_passes(tmp_path: Path):
    """
    Asserts that a downloaded file whose SHA-256 digest is the one GitHub
    lists passes the check.
    """
    downloaded = tmp_path / "swot-expert.tar.zst"
    downloaded.write_bytes(b"tar")

    Asset(
        digest = f"sha256:{sha256(b'tar').hexdigest()}",
        name   = "swot-expert.tar.zst",
        state  = "uploaded"
    ).check(
        downloaded
    )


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
        credits      = CREDITS,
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
    packed.write(tmp_path, Pack.COOPS)

    return packed


@mark.parametrize(
    "update",
    [
        param({"credits": "Other credits."}, id="other credits"),
        param({"fingerprints": {}}, id="other fingerprints"),
        param({"code": "0" * 64}, id="other code"),
        param({"zstd": (1, 5, 6)}, id="another zstd")
    ]
)
def test_a_tar_is_written_again_under_a_record_reading_otherwise(
    recorded : Packed,
    tmp_path : Path,
    update   : dict
):
    """
    Asserts that a tar whose record of what it was packed from reads
    otherwise in its credits, the fingerprint of a record whose files it
    holds, the digest of the code writing it, or the version of zstd is not
    kept, where the same record keeps the tar's pieces in order.
    """

    assert (
        recorded.kept(tmp_path, Pack.COOPS),
        recorded.model_copy(update=update).kept(tmp_path, Pack.COOPS)
    ) == ([tmp_path / "coops.tar.zst.1", tmp_path / "coops.tar.zst.2"], [])


@mark.parametrize(
    "altered",
    [
        param(lambda folder: (folder / "coops.json").unlink(), id="no record"),
        param(lambda folder: (folder / "coops.json").write_text("{"), id="not JSON"),
        param(
            lambda folder: (folder / "coops.json").write_text('{"credits": ""}'),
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

    assert recorded.kept(tmp_path, Pack.COOPS) == []


def test_the_credits_name_the_source_above_the_cut_and_each_notice(
    references: Bibliography
):
    """
    Asserts that the credits file opens on a heading naming its source, then
    how the fetch cut the files, then each section the declaration lists for
    the tar, a paragraph apiece, closing on one newline.
    """
    licensing = Licensing.shipped()

    assert CREDIT.text(
        Pack.SWOT_EXPERT.asset,
        references,
        licensing
    ) == "\n\n".join(
        [
            "# Credits for SWOT Level 2 at PO.DAAC",
            "This tar holds what a test packed.",
            *licensing.notices(Pack.SWOT_EXPERT.asset, references)
        ]
    ) + "\n"
    assert Credit.path == "CREDITS.md"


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
        due_on      = None,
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
        due_on      = None,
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
    (station / "means.parquet").write_bytes(default_rng(1).bytes(125_000))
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
    Asserts that a tar whose last piece no longer reads as the digest GitHub
    lists for it stops the seed on that piece before the block runs.
    """
    monkeypatch.setattr(Release, "largest", 64)
    written = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    released(carried={Pack.COOPS: written})
    written[-1].write_bytes(b"other")

    with raises(Unseeded, match=rf"^{written[-1].name} reads as sha256:"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, tmp_path / "store"):
            raise AssertionError("the block ran")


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
    monkeypatch.setattr(Release, "largest", 4096)
    tars = []

    for seed in (1, 2):
        station = tmp_path / str(seed) / "data" / "gauges" / "NWLON_8418150"
        station.mkdir(parents=True)
        (station / "means.parquet").write_bytes(default_rng(seed).bytes(40_000))
        tars.append(
            tarred(
                Pack.COOPS,
                station,
                directory = tmp_path / str(seed) / "packs",
                root      = tmp_path / str(seed) / "data"
            )
        )

    released(carried={Pack.COOPS: [tars[0][0], *tars[1][1:]]})
    root = tmp_path / "store"

    with raises(Unseeded, match="carries no whole coops.tar.zst$"):
        with Release.carrying(Pack.COOPS).unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []
