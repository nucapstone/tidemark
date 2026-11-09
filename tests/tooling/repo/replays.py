"""
Pins `Replay`, one replay of a release's data and site, covering where it
keeps its clone, the checks it runs inside the clone and what it writes of
them, the fetches it seeds the clone through, the release it compares the
rebuild with, and the file-by-file comparison it writes beside the rebuild,
with every command answered by `pytest-subprocess`, so no test reaches
GitHub, beside a real clone of a tag from each side of the move of the
shipped files, which a replay finds by name.
"""

from collections.abc   import Callable, Mapping
from common.clones     import tagging
from common.releases   import Releasing, tarred, viewed
from datetime          import UTC, datetime
from io                import BytesIO
from json              import dumps, loads
from pathlib           import Path
from polars            import DataFrame
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param
from pytest_subprocess import FakeProcess
from shlex             import join
from subprocess        import run
from tarfile           import open as opened

from tidemark.sources.storage.releases import Pack, Release
from tidemark.sources.storage.store    import Store
from tidemark.sources.swot.origins     import Origins
from tidemark.tooling.repo.clones      import Clone
from tidemark.tooling.repo.replays     import Compared, Replay


@fixture
def tagged(monkeypatch: MonkeyPatch) -> Callable[[Mapping[str, bytes]], Replay]:
    """
    Makes the factory of a replay of tag `1.1.0`, which tags the files it
    is given in an origin, clones it, and holds two Level 2 parts in the
    replay's clone, with its release carrying no tar.

    Returns:
        The function taking the files the tag holds.
    """
    def replaying(files: Mapping[str, bytes]) -> Replay:
        root             = Store.repository()
        origin, checkout = root / "origin", root / "checkout"
        tagging(origin, files, "1.1.0")
        run(["git", "clone", "--quiet", str(origin), str(checkout)], check=True)
        monkeypatch.chdir(checkout)
        monkeypatch.setattr(Store, "repository", classmethod(lambda cls: checkout))
        replay = Replay(tag="1.1.0")
        replay.directory.mkdir(parents=True)
        Clone.tagged(replay.clone.path, "1.1.0")
        folder = replay.clone.path / "data" / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"
        folder.mkdir(parents=True)

        for began in ("20261010T000000", "20261011T000000"):
            name = f"SWOT_L2_LR_SSH_Expert_057_009_{began}_{began}_PGD0_01.nc"
            (folder / name).write_bytes(b"part")

        monkeypatch.setattr(
            Release,
            "tagged",
            classmethod(lambda cls, tag: Release.model_construct(assets=[], tag=tag))
        )

        return replay

    return replaying


def carried(fp: FakeProcess, root: Path, *, carrying: bool):
    """
    Answers `gh release view` for release `1.1.0`, carrying the NOAA
    stations' tar beside `site.tar` where `carrying` is set, each file
    written under `root`.
    """
    tar, kept = root / Pack.COOPS.asset, root / Release.site
    tar.write_bytes(b"tar")
    kept.write_bytes(b"site")
    fp.register(
        ["gh", "release", "view", "1.1.0", fp.any()],
        stdout = viewed(
            {Pack.COOPS: [tar, *([kept] if carrying else [])]},
            days = 1,
            tag  = "1.1.0"
        )
    )


def site(root: Path, *, files: dict[str, bytes]) -> Path:
    """
    Writes each of `files` under `root` at its path below the site's root.

    Returns:
        `root`.
    """
    for name, data in files.items():
        (root / name).parent.mkdir(exist_ok=True, parents=True)
        (root / name).write_bytes(data)

    return root


def started(replay: Replay) -> list[str]:
    """
    Lists when each Level 2 part left in the clone of `replay` begins.
    """
    return sorted(
        path.name.split("_")[7]
        for path in (replay.clone.path / "data" / "swot").rglob("*.nc")
    )


def test_a_rebuild_compared_with_the_release_s_site_names_each_file_by_its_visuals(
    tmp_path: Path
):
    """
    Asserts that a comparison counts the files both sites hold alike, names
    each file that differs beside each visual the rebuild's `visuals.json`
    says it feeds, names each file one site holds alone, and leaves out the
    hidden files the Pages artifact leaves out.
    """
    weighed = {
        "calendar" : {"data": [], "files": ["methods/schedule.html"]},
        "front"    : {"data": [], "files": ["index.html"]},
        "ring"     : {"data": [], "files": ["methods/schedule.html", "assets/map.js"]}
    }
    released = site(
        files = {
            ".nojekyll"             : b"",
            "coverage.json"         : b"{}",
            "index.html"            : b"front",
            "methods/schedule.html" : b"old"
        },
        root = tmp_path / "released"
    )
    rebuilt = site(
        root  = tmp_path / "rebuilt",
        files = {
            "index.html"            : b"front",
            "methods/schedule.html" : b"new",
            "visuals.json"          : dumps(weighed).encode()
        }
    )

    assert Compared.read(rebuilt=rebuilt, released=released).model_dump() == {
        "same"   : 1,
        "differ" : [
            {"file": "coverage.json",          "held": "released", "visuals": []},
            {
                "file"    : "methods/schedule.html",
                "held"    : "both",
                "visuals" : ["calendar", "ring"]
            },
            {"file": "visuals.json",           "held": "rebuilt",  "visuals": []}
        ]
    }


@mark.parametrize(
    "kept, differ",
    [
        param(
            True,
            [
                {
                    "file"    : "assets/chart.aaaa1111.js",
                    "held"    : "released",
                    "visuals" : ["chart"]
                },
                {
                    "file"    : "assets/chart.bbbb2222.js",
                    "held"    : "rebuilt",
                    "visuals" : ["chart"]
                },
                {"file": "visuals.json",             "held": "both",     "visuals": []}
            ],
            id = "the release's visuals.json names the old chunk"
        ),
        param(
            False,
            [
                {"file": "assets/chart.aaaa1111.js", "held": "released", "visuals": []},
                {
                    "file"    : "assets/chart.bbbb2222.js",
                    "held"    : "rebuilt",
                    "visuals" : ["chart"]
                },
                {"file": "visuals.json",             "held": "rebuilt",  "visuals": []}
            ],
            id = "the release's site carries no visuals.json"
        )
    ]
)
def test_a_chunk_renamed_by_its_data_reads_as_a_difference_beside_its_visuals(
    differ   : list[dict[str, object]],
    kept     : bool,
    tmp_path : Path
):
    """
    Asserts that a chunk whose data changed, which takes a new hash and so
    a new name, differs from the release's chunk of the old name, each file
    taking the visuals its own site's `visuals.json` names, and the old
    chunk naming none where the release's site carries no `visuals.json`.
    """
    files    = {"assets/chart.aaaa1111.js": b"old", "assets/chart.bbbb2222.js": b"new"}
    released = site(
        root  = tmp_path / "released",
        files = {
            "assets/chart.aaaa1111.js": files["assets/chart.aaaa1111.js"],
            **(
                {
                    "visuals.json": dumps(
                        {"chart": {"files": ["assets/chart.aaaa1111.js"]}}
                    ).encode()
                }
                if kept else {}
            )
        }
    )
    rebuilt = site(
        root  = tmp_path / "rebuilt",
        files = {
            "assets/chart.bbbb2222.js" : files["assets/chart.bbbb2222.js"],
            "visuals.json"             : dumps(
                {"chart": {"files": ["assets/chart.bbbb2222.js"]}}
            ).encode()
        }
    )

    assert Compared.read(
        rebuilt  = rebuilt,
        released = released
    ).model_dump()["differ"] == differ


@mark.parametrize(
    "tag, kept",
    [param("1.1.0", "1.1.0", id="tag"), param(None, "working", id="working tree")]
)
@mark.usefixtures("data")
def test_a_replay_keeps_its_clone_under_the_cache_one_per_tag(
    kept : str,
    tag  : str | None
):
    """
    Asserts that a replay keeps its clone, the release's site, and what
    it found under `.cache/replay/`, one directory per tag and one for the
    working tree, and builds the rebuild inside the clone.
    """
    replay = Replay(tag=tag)
    within = Store.repository() / ".cache" / "replay" / kept

    assert (replay.directory, replay.clone.path, replay.rebuilt, replay.released) == (
        within,
        within / "repo",
        within / "repo" / "docs" / ".vitepress" / "dist",
        within / "released"
    )


@mark.parametrize("tag", ["1.1.0", ""], ids=["tag", "working tree"])
def test_each_step_reads_the_replay_its_task_set_off_the_environment(
    monkeypatch : MonkeyPatch,
    tag         : str
):
    """
    Asserts that a step reads the tag the task set in `REPLAYED_TAG`, and
    the working tree where the task set it empty.
    """
    monkeypatch.setenv("REPLAYED_TAG", tag)

    assert Replay.from_environment().tag == (tag or None)


@mark.usefixtures("data")
def test_a_replay_runs_every_check_and_writes_what_each_found(fp: FakeProcess):
    """
    Asserts that a replay runs every check inside the clone, one after
    another whatever each finds, and writes beside the clone whether each
    passed and every line it printed.
    """
    replay = Replay(tag="1.1.0")
    replay.directory.mkdir(parents=True)

    for name, command in Replay.checks.items():
        fp.register(
            list(command),
            returncode = int(name == "schedule"),
            stdout     = "looks holds 3309 rows\n\n" if name == "schedule" else ""
        )

    assert {name: each.passed for name, each in replay.check().items()} == {
        "compare"   : True,
        "excerpt"   : True,
        "measure"   : True,
        "render"    : True,
        "schedule"  : False,
        "snapshots" : True
    }

    written = loads((replay.directory / "checks.json").read_text(encoding="utf-8"))

    assert "--update=none" in written["snapshots"]["command"]
    assert written["schedule"] == {
        "command" : join(Replay.checks["schedule"]),
        "passed"  : False,
        "lines"   : ["looks holds 3309 rows"]
    }


@mark.usefixtures("data")
def test_a_replay_seeds_its_clone_with_every_tar_its_release_carries(
    capsys   : CaptureFixture[str],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a replay of a tag moves each file of every tar its release
    carries beneath the clone's `data/`, under whichever manifest it records
    and through no command of the tag's own.
    """
    root   = tmp_path / "root"
    folder = root / "gauges" / "noaa"
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text('{"recorded": "by the tag"}')
    (root / "swot").mkdir()
    (root / "swot" / "pass.nc").write_bytes(b"part")

    released(
        carried = {
            Pack.COOPS              : tarred(
                Pack.COOPS,
                folder,
                directory = tmp_path / "tars",
                root      = root
            ),
            Pack.SWOT_L3_UNSMOOTHED : tarred(
                Pack.SWOT_L3_UNSMOOTHED,
                root / "swot",
                directory = tmp_path / "tars",
                root      = root
            )
        }
    )
    replay = Replay(tag="0.4.0")

    assert replay.seed() == 0

    data = replay.clone.path / "data"

    assert Store.manifest(data / "gauges" / "noaa").read_text() == (
        '{"recorded": "by the tag"}'
    )
    assert (data / "swot" / "pass.nc").read_bytes() == b"part"
    assert not any(call[:2] == ["mise", "run"] for call in released.calls)
    assert "Seeded coops.tar.zst from release 0.4.0" in capsys.readouterr().out


@mark.parametrize(
    "tables, manifests",
    [
        param("src/tidemark/swot", "src/tidemark/swot", id="before the move"),
        param(
            "src/tidemark/sources/swot/tables",
            "src/tidemark/sources/swot/manifests",
            id = "after the move"
        )
    ]
)
@mark.parametrize(
    "recorded, kept",
    [
        param(False, ["20261010T000000"], id="no record of parts"),
        param(True, ["20261010T000000", "20261011T000000"], id="a record of parts")
    ]
)
@mark.usefixtures("data")
def test_a_replay_seeds_a_tag_from_either_side_of_the_move(
    kept      : list[str],
    manifests : str,
    recorded  : bool,
    tables    : str,
    tagged    : Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a replay clones a tag from either side of the move, finds
    its `looks.parquet` and its `parts.json` at the paths that tag holds,
    and so drops each Level 2 part of a pass beginning after the last pass
    its schedule saw only where the tag holds no `parts.json`, whichever
    directory the tag keeps the parts in, and that the record reads back
    from the tag.
    """
    looks = BytesIO()
    DataFrame(
        {
            "seen" : [True, False],
            "time" : [
                datetime(2026, 10, 10, 6, tzinfo=UTC),
                datetime(2026, 10, 31, 6, tzinfo=UTC)
            ]
        }
    ).write_parquet(looks)
    record = Origins(releases=frozendict({"schedule": "1.1.0"}))
    replay = tagged(
        {
            f"{tables}/looks.parquet": looks.getvalue(),
            **(
                {f"{manifests}/parts.json": record.model_dump_json().encode()}
                if recorded
                else {}
            )
        }
    )

    assert replay.seed() == 0
    assert started(replay) == kept
    assert Origins.tagged("1.1.0") == (record if recorded else Origins())


@mark.usefixtures("data")
def test_a_replay_of_a_tag_shipping_no_schedule_keeps_every_part(
    tagged: Callable[[Mapping[str, bytes]], Replay]
):
    """
    Asserts that a tag holding no `looks.parquet` keeps each Level 2 part.
    """
    replay = tagged({"src/tidemark/swot/schemas.py": b""})

    assert replay.seed() == 0
    assert started(replay) == ["20261010T000000", "20261011T000000"]


@mark.usefixtures("data")
def test_a_replay_writes_the_samples_table_of_a_tag_whose_fetch_alone_writes_it(
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that a replay of a tag `tabled` names runs the tag's own code
    once the tars move in, and exits with its status.
    """
    root   = tmp_path / "root"
    folder = root / "gauges"
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text("{}")
    released(
        carried = {
            Pack.COOPS: tarred(
                Pack.COOPS,
                folder,
                directory = tmp_path / "tars",
                root      = root
            )
        }
    )
    monkeypatch.setattr(Replay, "tabled", {"0.4.0": "written"})
    monkeypatch.setattr(Replay, "trim", lambda self: None)
    released.fp.register(
        ["mise", "x", "--", "uv", "run", "--no-sync", "python", "-c", "written"],
        returncode = 3
    )

    assert Replay(tag="0.4.0").seed() == 3


@mark.usefixtures("data")
def test_a_replay_of_a_release_it_cannot_read_exits_1_naming_why(
    capsys   : CaptureFixture[str],
    released : Releasing
):
    """
    Asserts that a replay of a tag `gh` cannot read fails on a line naming
    the tag and why, seeding nothing.
    """
    released(refused="HTTP 404")

    assert Replay(tag="9.9.9").seed() == 1
    assert "9.9.9 seeded no store" in capsys.readouterr().out


@mark.usefixtures("data")
def test_a_replay_of_the_working_tree_seeds_nothing(fp: FakeProcess):
    """
    Asserts that a replay of the working tree reads the local store, asking
    `gh` for nothing.
    """
    assert Replay(tag=None).seed() == 0
    assert not fp.calls


@mark.usefixtures("data")
def test_a_replay_writes_what_it_found_beside_the_rebuild(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay compares the rebuild with the release's site it
    already unpacked, leaving out the `replay.json` an earlier comparison
    wrote beside a rebuild it kept, and writes beside the rebuild the tag,
    the commit the clone holds, the release, each check, and the comparison.
    """
    replay = Replay(tag="1.1.0")
    site(replay.released, files={"index.html": b"front"})
    site(
        files = {"index.html": b"front", "replay.json": b"{}", "visuals.json": b"{}"},
        root  = replay.rebuilt
    )
    (replay.directory / "checks.json").write_text("{}", encoding="utf-8")
    carried(fp, tmp_path, carrying=True)
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    replay.compare()

    assert loads(replay.found.read_text(encoding="utf-8")) == {
        "commit"   : "abc123",
        "release"  : "1.1.0",
        "tag"      : "1.1.0",
        "checks"   : {},
        "compared" : {
            "same"   : 1,
            "differ" : [{"file": "visuals.json", "held": "rebuilt", "visuals": []}]
        }
    }


@mark.parametrize(
    "carrying, compared",
    [param(True, "0.5.0", id="carried"), param(False, None, id="none carried")]
)
def test_the_working_tree_is_compared_with_the_newest_release_carrying_a_site(
    carrying : bool,
    compared : str | None,
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of the working tree compares its rebuild with the
    newest published release carrying a site, and with none where no release
    does.
    """
    tar = tmp_path / Pack.COOPS.asset
    tar.write_bytes(b"tar")
    (tmp_path / Release.site).write_bytes(b"site")
    fp.register(
        ["gh", "release", "list", fp.any()],
        stdout = dumps(
            [
                {"publishedAt": "2026-10-28T05:00:00Z", "tagName": "0.6.0"},
                {"publishedAt": "2026-10-21T05:00:00Z", "tagName": "0.5.0"}
            ]
        )
    )
    fp.register(
        ["gh", "release", "view", "0.6.0", fp.any()],
        stdout = viewed({Pack.COOPS: [tar]}, days=1, tag="0.6.0")
    )
    fp.register(
        ["gh", "release", "view", "0.5.0", fp.any()],
        stdout = viewed(
            {Pack.COOPS: [tar, *([tmp_path / Release.site] if carrying else [])]},
            days = 8,
            tag  = "0.5.0"
        )
    )

    assert getattr(Replay(tag=None).compared_with, "tag", None) == compared


@mark.parametrize(
    "carrying, compared",
    [param(True, "1.1.0", id="carried"), param(False, None, id="none carried")]
)
def test_a_tag_is_compared_with_its_own_release_where_it_carries_a_site(
    carrying : bool,
    compared : str | None,
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of a tag compares its rebuild with that release
    alone, and with none where that release carries no site.
    """
    carried(fp, tmp_path, carrying=carrying)

    assert getattr(Replay(tag="1.1.0").compared_with, "tag", None) == compared


@mark.usefixtures("data")
def test_a_release_carrying_no_site_leaves_the_replay_nothing_to_compare(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that a replay of a release carrying no site downloads nothing,
    unpacks nothing, and writes beside the rebuild that it compared nothing.
    """
    replay = Replay(tag="1.1.0")
    site(replay.rebuilt, files={"index.html": b"front"})
    replay.results.write_text("{}", encoding="utf-8")
    carried(fp, tmp_path, carrying=False)
    fp.register(
        ["git", "-C", str(replay.clone.path), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    assert (
        replay.compare(),
        replay.released.exists(),
        loads(replay.found.read_text(encoding="utf-8"))
    ) == (
        None, False,
        {
            "commit"   : "abc123",
            "compared" : None,
            "release"  : None,
            "tag"      : "1.1.0",
            "checks"   : {}
        }
    )


@mark.usefixtures("data")
def test_a_replay_of_the_working_tree_reads_the_local_store_through_links(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a replay of the working tree links each entry of the local
    store into its clone's `data/`, leaving each file the clone tracks there
    in place, and installs the clone's toolchain and packages offline.
    """
    replay = Replay(tag=None)
    store  = Store()
    (store.root / "swot").mkdir()
    (store.root / ".gitkeep").write_text("", encoding="utf-8")
    (replay.clone.path / "data").mkdir(parents=True)
    (replay.clone.path / "data" / ".gitkeep").write_text("kept", encoding="utf-8")
    monkeypatch.setattr(
        Clone,
        "checkout",
        classmethod(lambda cls, path: cls(path=path))
    )
    offline = []
    shared  = []
    monkeypatch.setattr(Clone, "shared", lambda clone, *caches: shared.extend(caches))
    fp.register(
        ["mise", fp.any()],
        callback = lambda process: offline.append(
            {process.kwargs["env"].get(key) for key in ("MISE_OFFLINE", "UV_OFFLINE")}
        ),
        occurrences = 3
    )

    replay.prepare()

    linked = replay.clone.path / "data" / "swot"
    assert (
        linked.is_symlink(),
        linked.resolve(),
        (replay.clone.path / "data" / ".gitkeep").read_text()
    ) == (
        True,
        (store.root / "swot").resolve(),
        "kept"
    )
    assert [call[:3] for call in fp.calls] == [
        ["mise", "install", "--quiet"],
        ["mise", "x", "--"],
        ["mise", "run", "site:install"]
    ]
    assert (shared, offline) == (["bun", "releases"], [{"1"}] * 3)


@mark.usefixtures("data")
def test_a_replay_unpacks_the_release_s_site_once_before_comparing(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a replay with no release's site unpacked beside its clone
    takes the release's `site.tar` from the download cache and unpacks it
    through tar's `data` filter before comparing the rebuild with it.
    """
    replay = Replay(tag="1.1.0")
    built  = site(tmp_path / "built", files={"index.html": b"front"})
    tar    = tmp_path / Release.site
    site(replay.rebuilt, files={"index.html": b"front", "visuals.json": b"{}"})
    replay.results.write_text("{}", encoding="utf-8")

    with opened(tar, "w") as packed:
        packed.add(built / "index.html", arcname="index.html")

    monkeypatch.setattr(Release, "downloaded", lambda release, names: iter([tar]))
    fp.register(
        ["gh", "release", "view", "1.1.0", fp.any()],
        stdout = viewed({Pack.COOPS: [tar]}, days=1, tag="1.1.0")
    )
    fp.register(
        ["git", "-C", fp.any(max=1, min=1), "rev-parse", "HEAD"],
        stdout = "abc123\n"
    )

    assert (
        replay.compare().same,
        (replay.released / "index.html").read_bytes()
    ) == (1, b"front")


@mark.parametrize(
    ("made", "stopped", "ports", "printed"),
    [
        param(
            ("released", "rebuilt"),
            False,
            Replay.ports,
            "The release's site at {0}, the rebuild at {1}",
            id = "served"
        ),
        param(
            ("released", "rebuilt"),
            True,
            Replay.ports,
            "The release's site at {0}, the rebuild at {1}",
            id = "stopped"
        ),
        param(
            ("rebuilt",),
            False,
            Replay.ports[1:],
            (
                "The rebuild at {0}, since this replay has no release's site to serve "
                "beside it"
            ),
            id = "alone"
        )
    ]
)
@mark.usefixtures("data")
def test_a_replay_serves_the_release_s_site_beside_the_rebuild(
    capsys      : CaptureFixture[str],
    made        : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    ports       : tuple[int, ...],
    printed     : str,
    stopped     : bool
):
    """
    Asserts that a replay serves the rebuild through the clone's own `vite
    preview` beside the release's site where one was unpacked, each on its
    own port, prints where each stands or why the rebuild stands alone, and
    stops each where the reader interrupts it.
    """
    started = []

    class Served:
        """
        Stands in for one server, interrupted where the case says so.
        """

        def __init__(self, argv: list[str], **kwargs: object):
            started.append(argv)
            self.stopped = False

        def terminate(self):
            self.stopped = True

        def wait(self):

            if stopped:
                raise KeyboardInterrupt

    replay = Replay(tag="1.1.0")

    for site in made:
        getattr(replay, site).mkdir(parents=True)

    monkeypatch.setattr("tidemark.tooling.repo.replays.Popen", Served)
    addresses = replay.serve()

    assert addresses == [f"http://127.0.0.1:{port}/" for port in ports]
    assert [argv[argv.index("--port") + 1] for argv in started] == list(map(str, ports))
    assert capsys.readouterr().out == f"{printed.format(*addresses)}\n"
