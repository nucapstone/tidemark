"""
Holds `Replay`, one replay of a release's data and site in a clone of its
tag, or of the working tree's changes in a clone over the local store, which
the `site:replay` task and each step it runs read, the clone kept under
`.cache/replay/` so a step whose outputs are current is skipped on a second
run.
"""

from asyncio         import create_subprocess_exec, gather, run as awaited
from collections.abc import Mapping, Sequence
from enum            import StrEnum, auto
from errno           import EADDRINUSE
from filecmp         import cmpfiles
from itertools       import repeat
from json            import dumps, loads
from os              import environ, replace
from pathlib         import Path
from polars          import read_parquet
from pydantic        import BaseModel
from re              import MULTILINE, findall
from shlex           import join
from shutil          import copytree, which
from socket          import create_server
from subprocess      import PIPE, Popen, STDOUT, run
from sys             import platform
from tarfile         import open as opened
from tempfile        import TemporaryDirectory
from typing          import ClassVar, Literal, Self

from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Pack, Release
from tidemark.sources.storage.shipped    import Shipped
from tidemark.sources.storage.store      import Store
from tidemark.sources.swot.schemas       import Parts
from tidemark.tooling.repo.clones        import Clone


class Check(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One check a replay runs inside its clone, or `gha:roll` inside the
    checkout, or the update a replay runs ahead of its checks, by the
    command it runs, whether it passed, and each line it printed.
    """

    command: str
    """
    The command the check runs, joined as a shell would read it.
    """

    lines: list[str]
    """
    Each line the command printed to stdout or stderr, in the order it
    printed them, which names what a rebuild reads differently where a
    check fails, and why the update stopped where it fails.
    """

    passed: bool
    """
    Whether the command exited 0.
    """

    @classmethod
    def every(
        cls,
        clone    : Clone,
        commands : Mapping[Checked, Sequence[str]],
        *,
        caches   : Path
    ) -> dict[Checked, Self]:
        """
        Runs every one of `commands` inside `clone` at once, as `ran` runs
        each, each computing into a cache of its own at `caches/<check>/`,
        and waits until each has ended.

        Returns:
            What each check found under its name, in the order `commands`
            names them.
        """
        async def checking() -> list[Self]:
            """
            Starts every check and waits until each has ended.

            Returns:
                What each check found, in the order `commands` names them.
            """
            return await gather(
                *(
                    cls.ran(caches / name, clone, argv)
                    for name, argv in commands.items()
                )
            )

        return dict(zip(commands, awaited(checking()), strict=True))

    @classmethod
    async def ran(cls, cache: Path, clone: Clone, command: Sequence[str]) -> Self:
        """
        Runs `command` inside `clone` under its environment, with
        `HAMILTON_CACHE_DIR` naming `cache` as the directory the analysis
        graph keeps its results in and `MISE_QUIET` keeping out the line
        mise prints naming each task it starts, and reads what it printed to
        either stream, stderr written into stdout, and how it exited.
        """
        ran = await create_subprocess_exec(
            *command,
            cwd = clone.path,
            env = clone.environment | {
                "HAMILTON_CACHE_DIR" : str(cache),
                "MISE_QUIET"         : "1"
            },
            stderr = STDOUT,
            stdout = PIPE
        )
        printed, _ = await ran.communicate()

        return cls(
            command = join(command),
            lines   = [
                line for line in printed.decode("utf-8").splitlines() if line.strip()
            ],
            passed = ran.returncode == 0
        )


class Checked(StrEnum):
    """
    Names each check a replay runs inside its clone, beside the update of
    the samples table it runs there ahead of them.
    """

    COMPARE   = auto()
    MEASURE   = auto()
    RENDER    = auto()
    SAMPLES   = auto()
    SCHEDULE  = auto()
    SNAPSHOTS = auto()


class Differing(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One file that differs between the rebuild and the release's own site,
    beside each visual it feeds.
    """

    file: str
    """
    The file's path below the site's root.
    """

    held: Literal["both", "rebuilt", "released"]
    """
    Which sites hold the file, so a chunk whose data changed, which takes a
    new name beside its new hash, reads as the release's chunk and the
    rebuild's chunk each held alone.
    """

    visuals: list[str]
    """
    The key of each visual the file feeds, as the `visuals.json` of each site
    holding it names them, so a file the release's site holds alone takes its
    visuals from the release's own `visuals.json` where that site carries
    one, and a file neither names feeds none.
    """


class Compared(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How the rebuild's files compare with the release's site, file by file,
    hidden files left out as `actions/upload-pages-artifact` leaves them
    out.
    """

    differ: list[Differing]
    """
    Each file that differs, whether both sites hold it or one holds it alone,
    such as the coverage totals the `🌊 Pages` workflow writes from its own
    suites.
    """

    same: int
    """
    How many files both sites hold byte for byte alike.
    """

    @property
    def unfed(self) -> int:
        """
        Counts the files that differ while feeding no visual.
        """
        return sum(not differing.visuals for differing in self.differ)

    @classmethod
    def read(cls, *, rebuilt: Path, released: Path) -> Self:
        """
        Compares the site under `released` with the one under `rebuilt`,
        naming the visuals each differing file feeds as the `visuals.json`
        of each site holding it names them.
        """
        roots = {"rebuilt": rebuilt, "released": released}
        files = {
            side: {
                path.relative_to(root).as_posix()
                for path in root.rglob("*")
                if path.is_file() and not any(
                    part.startswith(".") for part in path.relative_to(root).parts
                )
            }
            for side, root in roots.items()
        }
        same, differ, _ = cmpfiles(
            released,
            rebuilt,
            sorted(files["released"] & files["rebuilt"]),
            shallow = False
        )
        weighed = {
            side: loads((root / "visuals.json").read_text(encoding="utf-8"))
            if (root / "visuals.json").is_file() else {}
            for side, root in roots.items()
        }
        held = {
            file: "both" if file in files["released"] & files["rebuilt"]
            else "rebuilt" if file in files["rebuilt"] else "released"
            for file in sorted(set(differ) | files["released"] ^ files["rebuilt"])
        }

        return cls(
            differ = [
                Differing(
                    file    = file,
                    held    = sides,
                    visuals = sorted(
                        {
                            key
                            for side, names in weighed.items()
                            if file in files[side]
                            for key, kept in names.items()
                            if file in kept["files"]
                        }
                    )
                )
                for file, sides in held.items()
            ],
            same = len(same)
        )


class Replay(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One replay, of the release `tag` names in a clone of that tag, or of the
    working tree's changes in a clone over the local store where it names
    none.
    """

    checks: ClassVar[dict[Checked, tuple[str, ...]]] = {
        Checked.COMPARE   : ("mise", "run", "data:compare", "--", "--check"),
        Checked.MEASURE   : ("mise", "run", "data:measure", "--", "--check"),
        Checked.RENDER    : ("mise", "run", "docs:render", "--", "--check"),
        Checked.SCHEDULE  : ("mise", "run", "data:schedule", "--", "--check"),
        Checked.SNAPSHOTS : (
            "mise", "run", "--skip-deps",
            "site:test", "--", "--update=none",
            "config/figures.test.ts", "preview/seals.test.ts", "reel/terrain.test.ts"
        )
    }
    """
    Each check a replay runs inside the clone, under its name.
    """

    host: ClassVar[str] = "127.0.0.1"
    """
    The address `vite preview` serves each site on, which a port is probed
    at before either server starts.
    """

    ports: ClassVar[tuple[int, int]] = (4173, 4174)
    """
    The ports `vite preview` serves the release's site and the rebuild on,
    in that order.
    """

    updates: ClassVar[dict[Checked, tuple[str, ...]]] = {
        Checked.SAMPLES: ("mise", "x", "--", "tidemark", "run", "samples")
    }
    """
    The command bringing the samples table up to date inside the clone
    before any of `checks` starts, under its name.
    """

    tag: str | None
    """
    The release replayed, by its tag, or none for the working tree.
    """

    @property
    def caches(self) -> dict[str, Path]:
        """
        Pairs each folder under the clone's `.cache/` with the checkout's
        folder it links to, meaning the packages `bun` keeps, the files a
        seed downloads under their SHA-256, and the preview cards a build
        draws, which a tag keeps under a folder of its own beneath the
        checkout's, since its own code drops every card its build did not
        draw, whereas the working tree shares the checkout's. `mise` and
        `uv` keep the tools and the packages they install in one place for
        every checkout.
        """
        previews = Store.cache("previews")

        return {
            "bun"      : Store.cache("bun"),
            "previews" : previews if self.tag is None else previews / self.tag,
            "releases" : Release.cache()
        }

    @property
    def clone(self) -> Clone:
        """
        Reads the clone the replay runs in.
        """
        return Clone(path=self.directory / "repo")

    @property
    def compared_with(self) -> Release | None:
        """
        Reads the release the rebuild is compared with, the tag replayed,
        or for the working tree the newest release the repository has
        published, wherever it carries the site, or `None` where none does.
        """
        tags = (
            (listed.tag for listed in Release.listed())
            if self.tag is None
            else (self.tag,)
        )

        return next(
            (
                release
                for release in map(Release.tagged, tags)
                if Release.site in release.carried
            ),
            None
        )

    @property
    def directory(self) -> Path:
        """
        Locates the directory under `.cache/replay/` the replay keeps its
        clone, the release's site, the `store` a seed lays in, and what it
        found in, one per tag and one for the working tree.
        """
        return Release.replays() / (self.tag or "working")

    @property
    def failed(self) -> list[Checked]:
        """
        Reads the update and each check `checks.json` records as failing, in
        the order `Checked` names them.
        """
        checked = loads(self.results.read_text(encoding="utf-8"))

        return [
            name
            for name in Checked
            if name in checked and not checked[name]["passed"]
        ]

    @property
    def found(self) -> Path:
        """
        Locates `replay.json` beside the rebuild, which the sandbox reads.
        """
        return self.rebuilt / "replay.json"

    @property
    def rebuilt(self) -> Path:
        """
        Locates the site the clone builds.
        """
        return self.clone.path / "docs" / ".vitepress" / "dist"

    @property
    def released(self) -> Path:
        """
        Locates the directory the release's `site.tar` unpacks into.
        """
        return self.directory / "released"

    @property
    def results(self) -> Path:
        """
        Locates `checks.json` beside the clone, holding what the update and
        each check found.
        """
        return self.directory / "checks.json"

    @property
    def sites(self) -> dict[int, Path]:
        """
        Pairs each port of `ports` with the site `serve` serves there, the
        release's site and then the rebuild, leaving out each not on disk.
        """
        return {
            port: site
            for site, port in zip(
                (self.released, self.rebuilt),
                self.ports,
                strict = True
            )
            if site.is_dir()
        }

    @property
    def store(self) -> Path:
        """
        Locates the `data/` every pack of the tag unpacks into, which a
        later seed of the tag lays into its clone as `lay` lays it.
        """
        return self.directory / "store"

    @property
    def unfed(self) -> int:
        """
        Counts the files `replay.json` records as differing from the
        release's site while feeding no visual.
        """
        compared = loads(self.found.read_text(encoding="utf-8"))["compared"]

        return 0 if compared is None else Compared.model_validate(compared).unfed

    @property
    def vite(self) -> Path:
        """
        Locates the `vite` launcher the clone's own `site:install` placed,
        under `docs/node_modules` in a clone holding the manifest in
        `docs/`, and under the root `node_modules` in a clone of a release
        tagged while the manifest sat at the root.
        """
        path = self.clone.path

        return next(
            (
                launcher
                for launcher in (
                    path / "docs" / "node_modules" / ".bin" / "vite",
                    path / "node_modules" / ".bin" / "vite"
                )
                if launcher.exists()
            ),
            path / "docs" / "node_modules" / ".bin" / "vite"
        )

    def check(self) -> dict[Checked, Check]:
        """
        Brings the samples table up to date inside the clone through
        `updates`, wherever the clone holds the `data:measure` task reading
        that table, and starts no check where that fails. It otherwise
        runs every one of `checks` there at once, as `Check.every` runs
        them. Once every command has ended, it writes what each found into
        `checks.json` beside the clone, the update first and the checks in
        the order `checks` names them.

        Returns:
            The update and each check, under its name.
        """
        caches  = self.clone.path / ".cache" / "hamilton"
        reads   = (self.clone.path / ".mise" / "tasks" / "data" / "measure").is_file()
        checked = Check.every(
            self.clone,
            self.updates if reads else {},
            caches = caches
        )

        if all(each.passed for each in checked.values()):
            checked |= Check.every(self.clone, self.checks, caches=caches)

        self.results.write_text(
            dumps({name: each.model_dump() for name, each in checked.items()}),
            encoding = "utf-8"
        )
        return checked

    def compare(self) -> Compared | None:
        """
        Unpacks the `site.tar` of the release `compared_with` names beside
        the clone, taking it from the download cache or downloading it
        there, into a temporary directory that takes the name of `released`
        once every file is out and is dropped where the unpack stops
        partway, drops the `replay.json` an earlier comparison wrote beside
        a rebuild the build step skipped, compares the rebuild with the
        release's site file by file, and writes `replay.json` beside the
        rebuild, holding the tag, the commit the clone holds, the release,
        each check `checks.json` holds, and the comparison, which holds
        nothing where `compared_with` names no release.

        Returns:
            The comparison, or `None` where `compared_with` names no release.
        """
        release  = self.compared_with
        compared = None
        self.found.unlink(missing_ok=True)

        if release is not None:
            if not self.released.is_dir():
                (site,) = release.downloaded([Release.site])

                with TemporaryDirectory(
                    dir    = self.directory,
                    prefix = ".released-"
                ) as landing:
                    unpacked = Path(landing, "site")

                    with opened(site) as tar:
                        tar.extractall(unpacked, filter="data")

                    unpacked.replace(self.released)

            compared = Compared.read(rebuilt=self.rebuilt, released=self.released)

        self.found.write_text(
            dumps(
                {
                    "checks"   : loads(self.results.read_text("utf-8")),
                    "commit"   : self.clone.head,
                    "compared" : compared and compared.model_dump(),
                    "release"  : release and release.tag,
                    "tag"      : self.tag
                }
            ),
            encoding = "utf-8"
        )
        return compared

    @classmethod
    def from_environment(cls) -> Self:
        """
        Reads the replay a step of `site:replay` runs for, off the
        `REPLAYED_TAG` variable the task sets to the tag, empty for the
        working tree.
        """
        return cls(tag=environ.get("REPLAYED_TAG") or None)

    @staticmethod
    def holding(port: int) -> str | None:
        """
        Names each process listening on `port`, as `lsof` lists it, where a
        server binding `host` at `port` as `vite preview` binds would find
        it taken.

        Returns:
            Each process by its command and PID, a phrase naming `lsof` where
            it names none or is not installed, or `None` where the port is
            free.

        Raises:
            OSError: Where the bind fails for any reason but the port being
                     in use.
        """
        try:
            with create_server((Replay.host, port)):
                return None
        except OSError as refused:
            if refused.errno != EADDRINUSE:
                raise

            if not which("lsof"):
                return "a process that installing `lsof` would name"

            listed = run(
                ["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-Fc"],
                capture_output = True,
                encoding       = "utf-8"
            ).stdout

        return " and ".join(
            f"{command} (PID {pid})"
            for pid, command in findall(r"^p(\d+)\nc(.*)$", listed, MULTILINE)
        ) or "a process `lsof` cannot name"

    def install(self):
        """
        Installs the clone's own toolchain, locked packages, and the site's
        packages, as `Clone.install` installs them.
        """
        self.clone.install(["mise", "run", "site:install"])

    def lay(self):
        """
        Lays `store` into the clone's `data/` through a copy-on-write clone
        of each file, `cp -c` on macOS and `cp --reflink=always` elsewhere,
        or, where the filesystem cannot clone, moves `store` aside whole
        and each of its files into place as `Release.restored` moves each,
        leaving no `store`. macOS's `cp -c` copies a file outright where it
        cannot clone it.
        """
        data = self.clone.path / "data"
        data.mkdir(exist_ok=True, parents=True)
        cloning = (
            ["cp", "-c", "-R"]
            if platform == "darwin"
            else ["cp", "-R", "--reflink=always"]
        )

        if run([*cloning, f"{self.store}/.", data], capture_output=True).returncode:
            with TemporaryDirectory(dir=self.directory, prefix=".store-") as landing:
                moving = self.store.replace(Path(landing, "store"))
                copytree(moving, data, copy_function=replace, dirs_exist_ok=True)

    def prepare(self) -> Clone:
        """
        Clones the tag into `directory`, or the working tree with its
        changes laid over it, linking each entry of the checkout's `data/`
        but `data/runs/` into the clone's and dropping a link to it the
        clone already holds, so the working tree replays over the local
        store and records its runs in the clone, then shares each of
        `caches` with the checkout, leaving the installs to `install`.

        Returns:
            The clone.
        """
        self.directory.mkdir(exist_ok=True, parents=True)

        if self.tag is not None:
            clone = Clone.tagged(self.clone.path, self.tag)
        else:
            clone = Clone.checkout(self.clone.path)
            store = Store()
            (clone.path / "data").mkdir(exist_ok=True)

            if (runs := clone.path / "data" / store.runs.name).is_symlink():
                runs.unlink()

            held = set(store.root.iterdir()) if store.root.is_dir() else set()

            for kept in held - {store.runs}:
                if not (linked := clone.path / "data" / kept.name).exists():
                    linked.symlink_to(kept, target_is_directory=kept.is_dir())

        clone.shared(self.caches)

        return clone

    def seed(self) -> int:
        """
        Seeds the clone's `data/` with every tar the tag's own release
        spans, from whichever release carries each, unpacking every pack
        at once into `store` as `Release.restored` moves each, through the
        code running the replay, so a tag written before any change to how a
        seed reads a tar is seeded all the same, and the tag's own code then
        reads the store as the release packed it, printing one line naming
        every tar it seeded. A `store` an earlier seed of the tag kept is
        laid in as it stands, and `lay` lays it into `data/`. It fetches
        nothing from any source, and seeds nothing for the working tree,
        which reads the local store. A tag holding no `parts.json` then
        keeps only the parts `trim` leaves.

        Returns:
            The exit status, 1 where `gh` cannot read the release or a tar
            after a line naming why, and 0 otherwise.
        """
        if self.tag is None:
            return 0

        try:
            release = Release.tagged(self.tag)
            packs   = list(filter(release.carries, Pack))

            if not self.store.is_dir():
                self.directory.mkdir(exist_ok=True, parents=True)

                with TemporaryDirectory(
                    dir    = self.directory,
                    prefix = ".store-"
                ) as landing:
                    unpacked = Path(landing, "store")
                    unpacked.mkdir()

                    with Fetched.pool(len(packs)) as threads:
                        list(threads.map(release.restored, packs, repeat(unpacked)))

                    unpacked.replace(self.store)
        except Unseeded as why:
            print(f"{self.tag} seeded no store, since {why}", flush=True)
            return 1

        if packs:
            print(
                f"Seeded {', '.join(each.asset for each in packs)} from "
                f"{release.named}",
                flush = True
            )

        self.lay()
        self.trim()

        return 0

    def serve(self) -> Sequence[str]:
        """
        Serves the rebuild through the clone's own `vite preview` on
        127.0.0.1, beside the release's site where `compare` unpacked one,
        each at its port of `ports`, until the reader stops it, or serves
        neither where another process holds either port, printing a line
        naming each such port and the process holding it.

        Returns:
            The address of each site served, the release's first, or none
            where a port is taken.
        """
        sites = self.sites

        if not self.vacant():
            return []

        addresses = [f"http://{self.host}:{port}/" for port in sites]
        served    = [
            Popen(
                [
                    str(self.vite),
                    "preview", "--host", self.host, "--logLevel", "warn", "--outDir",
                    str(site),
                    "--port",
                    str(port),
                    "--strictPort"
                ],
                cwd = self.clone.path / "docs",
                env = self.clone.environment
            )
            for port, site in sites.items()
        ]
        print(
            f"The release's site at {addresses[0]}, the rebuild at {addresses[-1]}"
            if self.released in sites.values()
            else (
                f"The rebuild at {addresses[-1]}, since this replay has no release's "
                "site to serve beside it"
            ),
            flush = True
        )

        try:
            for each in served:
                each.wait()
        except KeyboardInterrupt:
            for each in served:
                each.terminate()

        return addresses

    def trim(self):
        """
        Drops from the clone each Level 2 part of a pass beginning after
        the last look the tag's shipped schedule saw, where the tag holds no
        `parts.json` naming the parts its tables read, so its schedule reads
        the store those tables were built from rather than the later one
        its release packed. Each file is found wherever the tag keeps it,
        through `Shipped`. A tag shipping no schedule keeps every part.
        """
        shipped = Shipped(checkout=self.clone.path).paths

        if "parts.json" in shipped or (looks := shipped.get("looks.parquet")) is None:
            return

        last = read_parquet(self.clone.path / looks).filter("seen")["time"].max()

        for part in (self.clone.path / "data" / "swot").rglob("SWOT_L2_*.nc"):
            if Parts.started(part) > last:
                part.unlink()

    def vacant(self) -> bool:
        """
        Prints a line naming each port of `sites` another process holds and
        the process holding it.

        Returns:
            Whether every port `serve` would serve on is free.
        """
        held = {port: holder for port in self.sites if (holder := self.holding(port))}

        for port, holder in held.items():
            print(
                f"Port {port} is taken by {holder}, so stop it and run the replay "
                "again",
                flush = True
            )

        return not held
