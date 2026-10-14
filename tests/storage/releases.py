"""
Pins the release a fetch seeds from and the tars it carries, covering what
`gh release view` reads and the line each refusal names, how long ago a
release reads as published, the digest check and the staging directory a
download unpacks in, and the bytes, the names, and the size a tar is written
with.
"""

from common.releases import Releasing, tarred
from datetime        import UTC, datetime
from hashlib         import sha256
from os              import utime
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param, raises
from tarfile         import OutsideDestinationError, TarInfo, open as opened

from tidemark.storage.exceptions import Oversized, Unseeded
from tidemark.storage.releases   import Asset, Pack, Release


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
        Asset(digest=digest, name="coops.tar.zst").check(downloaded)


def test_a_seed_where_gh_cannot_run_names_why(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts that a machine whose path holds no `gh` stops the seed naming
    why `gh` could not run.
    """
    monkeypatch.setenv("PATH", str(tmp_path))

    with raises(Unseeded, match=r"^gh could not run \("):
        Release.newest()


@mark.parametrize(
    "pack, files, counted",
    [
        param(Pack.COOPS, 1, "1 NOAA month", id="one-month"),
        param(Pack.COOPS, 1561, "1,561 NOAA months", id="months"),
        param(Pack.ERDDAP, 2, "2 ERDDAP ranges", id="ranges"),
        param(Pack.SWOT, 1, "1 SWOT pass", id="one-pass"),
        param(Pack.SWOT, 879, "879 SWOT passes", id="passes")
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
    days     : int,
    released : Releasing
):
    """
    Asserts that the newest release reads as its tag beside how many whole
    days ago it was published.
    """
    released(days=days)

    assert Release.newest().named == f"release 0.4.0, published {ago}"


def test_a_tar_holds_each_file_under_its_path_below_data_in_the_same_bytes_each_time(
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that a tar holds each file under its path below the store's
    root, in the order of those paths, with no time, owner, or group of its
    own, and with the permissions a file only its owner writes takes, so
    packing the same files again writes the same bytes.
    """
    (station / "means.parquet").chmod(0o755)
    first = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "first",
        root      = tmp_path / "data"
    )

    for file in station.iterdir():
        utime(file, (0, datetime.now(UTC).timestamp()))

    again = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "again",
        root      = tmp_path / "data"
    )

    with opened(first, "r:zst") as tar:
        entries = [(entry.name, entry.mtime, entry.uid, entry.mode) for entry in tar]

    assert entries == [
        ("gauges/NWLON_8418150/manifest.json", 0, 0, 0o644),
        ("gauges/NWLON_8418150/means.parquet", 0, 0, 0o644)
    ]
    assert first.read_bytes() == again.read_bytes()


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
        Release.newest()

    assert str(stopped.value) == line


def test_a_tar_of_the_largest_file_github_attaches_is_written(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that the largest tar written is one byte under the 2 GiB GitHub
    allows a release file, and that a tar of exactly that size is written
    without a refusal.
    """
    assert Release.largest == 2 * 1024**3 - 1

    written = tarred(Pack.COOPS, station, directory=tmp_path, root=tmp_path / "data")
    monkeypatch.setattr(Release, "largest", written.stat().st_size)

    assert tarred(
        Pack.COOPS,
        station,
        directory = tmp_path / "again",
        root      = tmp_path / "data"
    ).is_file()


def test_a_tar_past_the_largest_file_github_attaches_is_refused(
    monkeypatch : MonkeyPatch,
    station     : Path,
    tmp_path    : Path
):
    """
    Asserts that a tar larger than the largest file GitHub attaches to a
    release is refused, naming the tar and its size.
    """
    monkeypatch.setattr(Release, "largest", 1)

    with raises(Oversized, match=r"^coops.tar.zst holds [\d,]+ bytes, past the 2 GiB"):
        tarred(
            Pack.COOPS,
            station,
            directory = tmp_path,
            root      = tmp_path / "data"
        )


def test_an_asset_reading_as_its_listed_digest_passes(tmp_path: Path):
    """
    Asserts that a downloaded file whose SHA-256 digest is the one GitHub
    lists passes the check.
    """
    downloaded = tmp_path / "swot.tar.zst"
    downloaded.write_bytes(b"tar")

    Asset(digest=f"sha256:{sha256(b'tar').hexdigest()}", name="swot.tar.zst").check(
        downloaded
    )


def test_the_newest_release_is_read_through_gh_on_the_projects_repository(
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that the newest release is read through `gh release view` on the
    repository `[project.urls]` names, holding its tag, the instant it was
    published, and each asset beside its digest.
    """
    tar = tmp_path / "coops.tar.zst"
    tar.write_bytes(b"tar")
    process = released(carried={Pack.COOPS: tar})
    release = Release.newest()

    assert (release.tag, [asset.name for asset in release.assets]) == (
        "0.4.0",
        ["coops.tar.zst"]
    )
    assert release.assets[0].digest == f"sha256:{sha256(b'tar').hexdigest()}"
    assert process.calls[0][-2:] == ["--repo", "nucapstone/tidemark"]


def test_unpacking_a_release_stages_its_tar_under_the_root_and_removes_it_after(
    released : Releasing,
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that a release's tar is downloaded through `gh release download`
    into a staging directory under the root given, unpacked there with each
    file under its path below `data/`, and removed once the block ends.
    """
    tar = tarred(
        Pack.COOPS,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
    process = released(carried={Pack.COOPS: tar})
    root    = tmp_path / "store"

    with Release.newest().unpacked(Pack.COOPS, root) as staged:
        unpacked = sorted(
            str(path.relative_to(staged)) for path in staged.rglob(
                "*"
            ) if path.is_file()
        )
        within = staged.parent == root

    assert (unpacked, within, list(root.iterdir())) == (
        [
            "coops.tar.zst", "gauges/NWLON_8418150/manifest.json",
            "gauges/NWLON_8418150/means.parquet"
        ],
        True,
        []
    )
    assert process.calls[-1][:3] == ["gh", "release", "download"]


@mark.parametrize(
    "carried, digest, refusal",
    [
        param(
            Pack.SWOT,
            None,
            "release 0.4.0, published 2 days ago, carries no coops.tar.zst",
            id = "no tar"
        ),
        param(
            Pack.COOPS,
            "sha256:0000",
            "coops.tar.zst reads as sha256:",
            id = "another digest"
        )
    ]
)
def test_unpacking_a_tar_the_release_lacks_or_that_differs_moves_nothing(
    carried  : Pack,
    digest   : str | None,
    refusal  : str,
    released : Releasing,
    station  : Path,
    tmp_path : Path
):
    """
    Asserts that a tar the release does not carry, or one whose digest
    differs from the one GitHub lists, stops the seed before the block runs,
    leaving no staging directory behind.
    """
    tar = tarred(
        carried,
        station,
        directory = tmp_path,
        root      = tmp_path / "data"
    )
    released(carried={carried: tar}, digest=digest)
    root = tmp_path / "store"
    root.mkdir()

    with raises(Unseeded, match=refusal):
        with Release.newest().unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert not any(root.iterdir())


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
    released(carried={Pack.COOPS: tar})
    root = tmp_path / "store"

    with raises(OutsideDestinationError):
        with Release.newest().unpacked(Pack.COOPS, root):
            raise AssertionError("the block ran")

    assert list(root.iterdir()) == []
