"""
Holds `Replay`, one replay of a release's data and site in a clone of its
tag, or of the working tree's changes in a clone over the local store, which
the `site:replay` task and each step it runs read, the clone kept under
`.cache/replay/` so a step whose outputs are current is skipped on a second
run.
"""

from asyncio            import Lock, create_subprocess_exec, gather, run as awaited
from collections        import Counter
from collections.abc    import Collection, Iterable, Iterator, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from enum               import StrEnum, auto
from errno              import EADDRINUSE
from functools          import cached_property
from json               import dumps, loads
from os                 import chmod, environ, pathsep
from packaging.version  import InvalidVersion, Version
from pathlib            import Path
from polars             import read_parquet
from pydantic           import BaseModel, Field, ValidationError
from re                 import MULTILINE, findall
from shlex              import join
from shutil             import copyfile, copytree, disk_usage, rmtree, which
from socket             import create_server
from subprocess         import CalledProcessError, PIPE, Popen, STDOUT, run
from sys                import executable, platform
from tarfile            import open as opened
from tempfile           import TemporaryDirectory
from threading          import Event
from typing             import ClassVar, Literal, Self

from tidemark.sources.storage.atomic     import refreshing, version
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import (
    ArchivedSnapshot, DataPins, LayerDescriptor, OciLayout, OciPuller, Provenance,
    SAMPLES_LAYER_TITLE, SnapshotManifest
)
from tidemark.sources.storage.releases  import Pack, Release
from tidemark.sources.storage.shipped   import Shipped
from tidemark.sources.storage.store     import Fingerprint, Store
from tidemark.sources.storage.tables    import Tables
from tidemark.sources.swot.origins      import Origins
from tidemark.sources.swot.schemas      import Parts
from tidemark.tooling.repo.clones       import Clone
from tidemark.tooling.repo.verification import OBSERVER, RULES, Rules, Verification, verify


class Checked(StrEnum):
    """
    Names each check a replay runs inside its clone, beside the update of
    the samples table it runs there ahead of them.
    """

    CATALOG   = auto()
    COMPARE   = auto()
    MEASURE   = auto()
    RENDER    = auto()
    SAMPLES   = auto()
    SCHEDULE  = auto()
    SNAPSHOTS = auto()

    @property
    def tabulated(self) -> bool:
        """
        Whether the check computes analysis tables and compares them with
        the shipped ones.
        """
        return self in (Checked.COMPARE, Checked.MEASURE)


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


class SeededRecord(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Structured state written to `seeded.json` beside a replay's clone so a
    partial `--only` seed followed by a full replay unpacks missing packs
    automatically without discarding already-unpacked packs.
    """

    digest: str
    """
    Snapshot index digest (or release tag / staging fingerprint) seeded.
    """

    inventory: frozendict[str, str] = frozendict()
    """
    The SHA-256 digest of each file relative to the store.
    """

    packs: tuple[str, ...] = ()
    """
    Sorted pack names already unpacked into the replay's `store/`.
    """

    @staticmethod
    def inspect(store: Path) -> frozendict[str, str]:
        """
        Identify every extracted regular file and reject links in the store.
        """
        if not store.is_dir(follow_symlinks=False):
            raise Unseeded(f"Missing replay store {store}")
        inventory = {}
        for path in store.rglob("*"):
            if path.is_dir(follow_symlinks=False):
                continue
            if not path.is_file(follow_symlinks=False):
                raise Unseeded(f"Unexpected replay file {path}")
            inventory[path.relative_to(store).as_posix()] = Fingerprint.digest(path)
        return frozendict(inventory)

    def intact(self, store: Path) -> bool:
        """
        A receipt alone cannot establish coverage after files change or
        disappear.
        """
        try:
            return bool(self.inventory) and self.inspect(store) == self.inventory
        except (Unseeded, OSError):
            return False

    def matches(
        self,
        layers          : Iterable[LayerDescriptor],
        *,
        combined_gauges : bool
    ) -> bool:
        """
        Check each pack's extracted file count against all its layers.
        """
        expected = Counter()
        for layer in layers:
            if layer.pack in self.packs:
                expected[layer.pack] += layer.files
        owners = Counter(
            Pack.owner(name, combined_gauges=combined_gauges) for name in self.inventory
        )
        return set(owners) == set(self.packs) and owners == expected

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads `seeded.json` at `path`, returning `None` if absent or
        invalid.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def write(self, path: Path):
        """
        Writes this record atomically to `path`.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class SiteIndexEntry(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    SHA-256 digest and byte size of one built site file in
    `site-index.json`.
    """

    sha256: str
    """
    Lowercase hexadecimal SHA-256 digest of the file.
    """

    size: int
    """
    File size in bytes.
    """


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

    status: int | None = Field(default=None, exclude=True)
    """
    The child's own exit, which the verification of an observed check retains.
    """

    verification: Verification | None = Field(
        default    = None,
        exclude_if = lambda value: value is None
    )
    """
    The verdict a release proof reaches on its own tables, beside the lines of
    the exact check.
    """

    @classmethod
    def every(
        cls,
        clone       : Clone,
        commands    : Mapping[Checked, Sequence[str]],
        *,
        caches      : Path,
        environment : Mapping[str, str]
    ) -> dict[Checked, Self]:
        """
        Runs the checks together, except the two table computations, which
        wait for one another. Each brings the one samples folder up to date,
        and `Store.prepare` removes a folder whose `manifest.json` it reads
        while the other is writing it.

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
            guard = Lock()

            async def check(name: Checked) -> Self:
                """
                Runs one check, a table computation holding `guard` while
                it runs.
                """
                if name.tabulated:
                    async with guard:
                        return await cls.ran(
                            caches / name,
                            clone,
                            commands[name],
                            environment
                        )
                return await cls.ran(caches / name, clone, commands[name], environment)

            return await gather(*(check(name) for name in commands))

        return dict(zip(commands, awaited(checking()), strict=True))

    @classmethod
    async def ran(
        cls,
        cache       : Path,
        clone       : Clone,
        command     : Sequence[str],
        environment : Mapping[str, str]
    ) -> Self:
        """
        Runs `command` inside `clone` under `environment`, with
        `HAMILTON_CACHE_DIR` naming `cache` as the directory the analysis
        graph keeps its results in and `MISE_QUIET` keeping out the line
        mise prints naming each task it starts, and reads what it printed to
        either stream, stderr written into stdout, and how it exited.
        """
        ran = await create_subprocess_exec(
            *command,
            cwd = clone.path,
            env = dict(environment) | {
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
            passed = ran.returncode == 0,
            status = ran.returncode
        )

    @classmethod
    def verified(cls, command: str, compared: Sequence[tuple[Tables, Tables]]) -> Self:
        """
        Judges records a release proof computed itself under the rules
        a replay reads, keeping the lines of the exact check beside the
        verdict.

        Args:
            command: The name the proof lists the check under.
            compared: Each shipped record beside the one computed again.

        Returns:
            The check, passing unless the verdict is `failed`.
        """
        lines  = [line for shipped, live in compared for line in shipped.drift(live)]
        status = int(bool(lines))
        try:
            result = Rules.read().judged(
                (
                    (
                        table,
                        schema.to_schema().unique or (),
                        getattr(shipped, table),
                        getattr(live, table)
                    )
                    for shipped, live in compared
                    for table, schema in shipped.schemas().items()
                ),
                status = status
            )
        except ValueError as error:
            result = Verification(
                exact_exit = status,
                reason     = str(error),
                verdict    = "failed"
            )
        return cls(
            command      = command,
            lines        = [*lines, result.reason] if result.reason else lines,
            passed       = result.verdict != "failed",
            verification = result
        )


class ReplayScope(StrEnum):
    """
    Selective subset a replay runs under `--only`:

    - `CATALOG`: seeds `catalog` alone and checks `data:catalog`
    - `DATA`: seeds all data packs and runs all data checks without installing
      or building the site
    - `SCHEDULE`: seeds `swot-expert` alone and checks `data:schedule`
    - `SITE`: skips data seeding and runs site checks, build, and comparison
    """

    CATALOG  = auto()
    DATA     = auto()
    SCHEDULE = auto()
    SITE     = auto()

    @property
    def checks(self) -> frozenset[Checked]:
        """
        Names the `Checked` entries included in this subset.
        """
        match self:
            case ReplayScope.CATALOG  : return frozenset({Checked.CATALOG})
            case ReplayScope.SCHEDULE : return frozenset({Checked.SCHEDULE})
            case ReplayScope.SITE     : return frozenset(
                {Checked.RENDER, Checked.SNAPSHOTS}
            )
            case ReplayScope.DATA:
                return frozenset(
                    {
                        Checked.CATALOG, Checked.COMPARE,
                        Checked.MEASURE, Checked.SCHEDULE
                    }
                )

    @property
    def needs_samples(self) -> bool:
        """
        Reads whether this subset runs `tidemark run samples` ahead of
        checks.
        """
        return self is ReplayScope.DATA

    @property
    def needs_seed(self) -> bool:
        """
        Reads whether this subset seeds any data packs.
        """
        return self is not ReplayScope.SITE

    @property
    def needs_site(self) -> bool:
        """
        Reads whether this subset installs, builds, and compares the site.
        """
        return self is ReplayScope.SITE

    @property
    def packs(self) -> tuple[Pack, ...]:
        """
        Names the data packs this subset requires.
        """
        match self:
            case ReplayScope.CATALOG  : return (Pack.CATALOG,)
            case ReplayScope.SCHEDULE : return (Pack.SWOT_EXPERT,)
            case ReplayScope.DATA     : return tuple(Pack)
            case ReplayScope.SITE     : return ()


class SiteIndex(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Compact file-hash and visual-lineage index (`site-index.json`) enabling
    byte-level site parity verification during `tidemark replay --check`
    without downloading `site.tar`.
    """

    filename: ClassVar[str] = "site-index.json"
    """
    Canonical filename for the site index artifact.
    """

    files: frozendict[str, SiteIndexEntry]
    """
    Mapping of non-hidden relative POSIX file paths to their SHA-256 and size.
    """

    visuals: frozendict[str, dict[str, object]] = frozendict()
    """
    Contents of the site's `visuals.json` (when present) so differing files
    present only in the released site still map to the visuals they feed.
    """

    @staticmethod
    def _visible_files(root: Path) -> list[Path]:
        """
        Lists every non-hidden file under `root` in sorted POSIX path order.
        """
        paths  = []
        errors = []
        for directory, folders, names in root.walk(on_error=errors.append):
            folders[:] = [name for name in folders if not name.startswith(".")]
            paths.extend(directory / name for name in names if not name.startswith("."))
        if errors:
            raise OSError(
                f"Cannot list site: {', '.join(str(error) for error in errors)}"
            )
        return sorted(paths)

    @classmethod
    def build(cls, site_dir: Path) -> Self:
        """
        Builds a `SiteIndex` over `site_dir`, hashing files concurrently.

        Args:
            site_dir: Built site root directory.

        Returns:
            Populated `SiteIndex`.
        """
        paths = cls._visible_files(site_dir)
        def measured(path: Path) -> SiteIndexEntry | None:
            """
            Bind size and hash to the same readable file.
            """
            try:
                before = path.stat()
                digest = Fingerprint.digest(path)
                if version(before) == version(path.stat()):
                    return SiteIndexEntry(sha256=digest, size=before.st_size)
            except OSError:
                return None
            return None

        with ThreadPoolExecutor() as threads:
            entries = dict(
                zip(
                    (path.relative_to(site_dir).as_posix() for path in paths),
                    threads.map(measured, paths),
                    strict = True
                )
            )
        if errors := [name for name, entry in entries.items() if entry is None]:
            raise OSError(f"Unreadable or vanished files: {', '.join(errors)}")
        visuals_path = site_dir / "visuals.json"
        visuals      = (
            loads(visuals_path.read_text(encoding="utf-8"))
            if visuals_path.is_file()
            else {}
        )

        return cls(files=frozendict(entries), visuals=frozendict(visuals))

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads a `SiteIndex` from JSON at `path`.
        """
        return cls.model_validate_json(path.read_bytes())

    def write(self, path: Path):
        """
        Writes this index atomically as JSON to `path`.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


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
    def compare_index(cls, *, index: SiteIndex, rebuilt: Path) -> Self:
        """
        Verifies byte-level site parity of `rebuilt` against a `SiteIndex`
        without unpacking `site.tar`, preserving `Differing.visuals` from
        both `rebuilt/visuals.json` and `index.visuals`.

        Args:
            index: Released `SiteIndex` to compare against.
            rebuilt: Locally rebuilt site directory.

        Returns:
            `Compared` summary identical in semantics to `Compared.read`.
        """
        local  = SiteIndex.build(rebuilt)
        names  = local.files.keys() | index.files.keys()
        differ = []
        for file in sorted(names):
            if local.files.get(file) == index.files.get(file):
                continue
            if file not in local.files:
                held = "released"
            elif file not in index.files:
                held = "rebuilt"
            else:
                held = "both"
            visuals = set()
            for site in (local, index):
                if file in site.files:
                    visuals.update(
                        key for key, kept in site.visuals.items()
                        if file in kept.get("files", ())
                    )
            differ.append(Differing(file=file, held=held, visuals=sorted(visuals)))

        return cls(differ=differ, same=len(names) - len(differ))

    @classmethod
    def read(cls, *, rebuilt: Path, released: Path) -> Self:
        """
        Compares the site under `released` with the one under `rebuilt`,
        naming the visuals each differing file feeds as the `visuals.json`
        of each site holding it names them.
        """
        return cls.compare_index(index=SiteIndex.build(released), rebuilt=rebuilt)


class Replay(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One replay, of the release `tag` names in a clone of that tag, or of the
    working tree's changes in a clone over the local store where it names
    none, optionally narrowed by `only` or seeded locally from `source`.
    """

    checks: ClassVar[dict[Checked, tuple[str, ...]]] = {
        Checked.CATALOG   : ("mise", "run", "data:catalog", "--", "--check"),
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

    checking: bool = False
    """
    Whether this replay runs in `--check` mode (preferring `site-index.json`
    and serving nothing).
    """

    oci: bool = False
    """
    Whether this replay seeds its data from an OCI snapshot alone
    (`--from-oci`), excluding a staged data directory.
    """

    only: ReplayScope | None = None
    """
    Optional selective subset (`schedule`, `catalog`, `site`, or `data`)
    limiting seeding, installation, and checks.
    """

    source: Path | None = None
    """
    Optional local staging directory (`--from <staging>`) holding an OCI
    layout, packed archives, or site artifacts for offline replay.
    """

    @property
    def _data_tag(self) -> str | None:
        """
        Recovered schedules read the Expert archive in its original layout.
        """
        if (
            self.archived                is not None
            and self.archived.provenance     is Provenance.SCHEDULE
        ):
            return "1.0.0"
        return self.tag

    @property
    def archive_path(self) -> Path:
        """
        Locates `archive.json` beside the clone, which records the staged
        site archive identity (`site.tar`, `site-index.json`, and `site/`)
        so `mise` invalidates cached site builds and comparisons whenever
        staged site inputs change at the same path.
        """
        return self.directory / "archive.json"

    @cached_property
    def archived(self) -> ArchivedSnapshot | None:
        """
        Reads the entry the catalog of archived snapshots holds for the tag
        replayed, or `None` for the working tree or a tag it lacks.
        """
        pins = DataPins.shipped() if self.tag else None
        return pins.archive.get(self.tag) if pins else None

    @property
    def caches(self) -> dict[str, Path]:
        """
        Pairs each folder under the clone's `.cache/` with the checkout's
        folder it links to for OCI data, previews, and releases. Only 1.5.0
        sets `BUN_INSTALL_CACHE_DIR` to the clone's `.cache/bun`.
        """
        previews = Store.cache("previews")

        caches = {
            "oci"      : OciLayout.default_root(),
            "previews" : previews if self.tag is None else previews / self.tag,
            "releases" : Release.cache()
        }
        if self.tag == "1.5.0":
            caches["bun"] = Store.cache("bun")
        return caches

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
        published, wherever it carries the site or a site index, or `None`
        where none does. Falls back to GitHub's public REST API when `gh` is
        unavailable or unauthenticated.
        """
        releases: Iterable[Release]
        if self.tag is None:
            try:
                releases = (
                    Release.tagged_public(each.tag)
                    for each in Release.listed()
                )
            except Unseeded:
                try:
                    releases = Release.listed_anonymous()
                except Unseeded:
                    return None
        else:
            try:
                releases = (Release.tagged_public(self.tag),)
            except Unseeded:
                return None

        return next(
            (
                release
                for release in releases
                if Release.site       in release.carried
                or SiteIndex.filename in release.carried
            ),
            None
        )

    @property
    def directory(self) -> Path:
        """
        Locates the directory under `.cache/replay/` the replay keeps its
        clone, the release's site, the `store` a seed lays in, and what it
        found in: one per tag, `staging` for untagged `--from` replays, and
        `working` for the local working tree.
        """
        return Release.replays() / (
            self.tag or ("staging" if self.source is not None else "working")
        )

    @property
    def environment(self) -> dict[str, str]:
        """
        Copies the clone's environment for a step inside it, matching the
        one each historical release's own checks and build ran under:

        - `HAMILTON_AUTOLOAD_EXTENSIONS=1` before `0.2.0`, whose analysis
          graph registers its Pandera Polars validator through Hamilton's
          autoload, which `tidemark.tooling.startup.imports` turns off
        - `TERM=xterm-256color` without `NO_COLOR` from `1.0.0` through
          `1.2.0`, whose `session.json` holds the colored lines its render
          printed
        """
        environment = self.clone.environment

        if (version := self.version) is None:
            return environment

        if version == Version("0.1.0"):
            environment["HAMILTON_AUTOLOAD_EXTENSIONS"] = "1"

        if version in (Version("1.0.0"), Version("1.1.0"), Version("1.2.0")):
            environment.pop("NO_COLOR", None)
            environment["TERM"] = "xterm-256color"

        return environment

    @property
    def failed(self) -> list[Checked]:
        """
        Reads the update and each check `checks.json` records as failing, in
        the order `Checked` names them.
        """
        return list(self.failed_checks)

    @property
    def failed_checks(self) -> dict[Checked, Check]:
        """
        Reads each failing `Check` record from `checks.json` in `Checked`
        order so callers can print failing `Check.lines` directly.
        """
        checked = self.effective_checks()

        return {
            name: Check.model_validate(checked[name])
            for name in Checked
            if name in checked and not checked[name]["passed"]
        }

    @property
    def found(self) -> Path:
        """
        Locates `replay.json` beside the rebuild, which the sandbox reads.
        """
        return self.rebuilt / "replay.json"

    @property
    def needs_site(self) -> bool:
        """
        Reads whether this replay installs, builds, and compares the site.
        """
        return self.only is None or self.only.needs_site

    @property
    def observable(self) -> bool:
        """
        Whether the observer runs the table checks of the replayed tree, so
        each gets a verdict beside its exit.
        """
        return self.tag is None or (
            self.version is not None and self.version >= Version("1.3.0")
        )

    @property
    def options_path(self) -> Path:
        """
        Locates the replay flags and manifest digests that determine when
        the seed and subsequent steps must run again.
        """
        return self.directory / "options.json"

    @property
    def parts_path(self) -> Path | None:
        """
        Locates the manifest `Origins.shipped()` reads in the clone, before
        or after the move to `sources/swot`.

        Raises:
            Unseeded: When both package layouts contain a manifest.
        """
        package = self.clone.path / "src/tidemark"
        current = package / "sources/swot/manifests/parts.json"
        legacy  = package / "swot/parts.json"
        if not legacy.is_file():
            return current if current.is_file() else None
        if current.is_file():
            raise Unseeded("both SWOT package layouts contain parts.json")

        return legacy

    @property
    def rebuilt(self) -> Path:
        """
        Locates the site the clone builds.
        """
        return self.clone.path / "docs" / ".vitepress" / "dist"

    @property
    def released(self) -> Path | None:
        """
        Serve the exact directory recorded by a staging comparison, or no
        release site for an index. Other replays prefer the digest directory
        over the legacy unpacked site.
        """
        if self.source is not None:
            site = (
                loads(self.found.read_bytes()).get("site")
                if self.found.is_file()
                else None
            )
            if site == "site":
                return self.source.resolve() / site
            if site and site.startswith("released-") and Path(site).name == site:
                return self.directory / site
            return None
        if self.directory.is_dir():
            keyed = sorted(
                path for path in self.directory.glob("released-*") if path.is_dir()
            )
            if keyed:
                return keyed[-1]

        return self.directory / "released"

    @property
    def results(self) -> Path:
        """
        Locates `checks.json` beside the clone, holding what the update and
        each check found.
        """
        return self.directory / "checks.json"

    @property
    def seeded_path(self) -> Path:
        """
        Locates `seeded.json` beside the verified store.
        """
        return self.directory / "seed" / "seeded.json"

    @property
    def selected_packs(self) -> tuple[Pack, ...]:
        """
        Names the data packs required for this replay's `only` scope.
        """
        if self.only not in (None, ReplayScope.DATA):
            return self.only.packs
        if self.archived is None:
            return tuple(Pack)
        if self.archived.provenance is Provenance.METADATA:
            return ()
        if self.archived.provenance is Provenance.SCHEDULE:
            return (Pack.SWOT_EXPERT,)
        return tuple(Pack)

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
            if site is not None and site.is_dir()
        }

    @property
    def snapshot(self) -> SnapshotManifest | None:
        """
        Resolve the checkout or tag pin against staged or shared OCI blobs.
        """
        if (
            self.source is not None
            and not self.oci
            and (self.source / "data").is_dir()
            and not (self.source / "oci-layout").exists()
            and not any(self.source.glob("*.tar.zst"))
        ):
            return None

        layout = (
            OciLayout(root=self.source)
            if self.source and (self.source / "oci-layout").is_file() else None
        )
        staged = self.source / "data.toml" if self.source else None
        if self.tag is not None:
            pinned = SnapshotManifest.resolved(self.tag, layout=layout)
            if staged and staged.is_file():
                if pinned.digest != DataPins.parse(staged.read_bytes()).digest:
                    raise Unseeded(
                        f"Staged data disagrees with {self.tag}'s pinned snapshot"
                    )
            return pinned
        if staged and staged.is_file():
            return (
                DataPins.parse(staged.read_bytes())
                        .resolve(layout=layout, remote=False)
            )
        if self.source:
            return SnapshotManifest.shipped(layout=layout or OciLayout())
        return None

    @property
    def store(self) -> Path:
        """
        Locates the `data/` every pack of the tag unpacks into, which a
        later seed of the tag lays into its clone as `lay` lays it.
        """
        return self.seeded_path.parent / "store"

    @property
    def unfed(self) -> int:
        """
        Counts the files `replay.json` records as differing from the
        release's site while feeding no visual.
        """
        if not self.found.is_file():
            return 0

        compared = loads(self.found.read_text(encoding="utf-8"))["compared"]

        if compared is None:
            return 0
        return Compared.model_validate(compared).unfed

    @property
    def verification(self) -> dict[str, object]:
        """
        Read only the verdict for this exact run and rule set. Older replays
        have no independent verdict and retain their original exit.
        """
        path = self.directory / "verification.json"
        if not path.is_file():
            return {}
        report = loads(path.read_bytes())
        if not report:
            return {}
        if (
            report["checks_sha256"]      != Fingerprint.digest(self.results)
            or report["rules_sha256"]    != Fingerprint.digest(RULES)
            or report["observer_sha256"] != Fingerprint.digest(OBSERVER)
            or report["commit"]          != self.clone.head
            or report["tag"]             != self.tag
        ):
            raise ValueError("Stale replay evidence")
        return report

    @property
    def version(self) -> Version | None:
        """
        Parses the tag replayed as a version, or `None` for the working tree
        or a tag that is not one.
        """
        try:
            return None if self.tag is None else Version(self.tag)
        except InvalidVersion:
            return None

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

    def _archive_identity(self) -> dict[str, object]:
        """
        Records the staged files used to restore coverage and compare
        the site, including the tar when an index takes precedence for
        comparison.
        """
        if self.source is None or not self.needs_site:
            return {}

        inputs: dict[str, object] = {
            name: Fingerprint.digest(path)
            for name in (Release.site, SiteIndex.filename, "releases.json")
            if (path := self.source / name).is_file()
        }
        if (site := self.source / "site").is_dir():
            inputs["site"] = SiteIndex.build(site).model_dump(mode="json")["files"]

        return inputs

    @staticmethod
    def _clear_data_symlinks(data: Path):
        """
        Removes any symlinks at or beneath `data` without following them so
        an offline `--from` replay never reads or mutates host `data/`.
        """
        if data.is_symlink():
            data.unlink()
            return
        if not data.is_dir():
            return

        for entry in list(data.iterdir()):
            if entry.is_symlink():
                entry.unlink()
            elif entry.is_dir():
                Replay._clear_data_symlinks(entry)

    def _clone_has_catalog_parts(self) -> bool:
        """
        Checks whether the clone's shipped `parts.json` contains a non-empty
        `catalog` section so historical 1.0.0–1.1.0 clones skip `catalog`.
        """
        if (parts := self.parts_path) is None:
            return False

        try:
            parsed = loads(parts.read_bytes())
        except ValueError:
            return False

        return bool(isinstance(parsed, dict) and parsed.get("catalog"))

    @staticmethod
    def _has_task(tasks: Path, *parts: str) -> bool:
        """
        Checks whether `.mise/tasks/` holds a file task at `parts`, matching
        with or without a script extension such as `.py`.
        """
        parent = tasks.joinpath(*parts[:-1])
        stem   = parts[-1]
        return parent.is_dir() and any(
            path.is_file() and (path.name == stem or path.stem == stem)
            for path in parent.glob(f"{stem}*")
        )

    def _lay_samples(self, layer: LayerDescriptor, snapshot: SnapshotManifest):
        """
        Unpacks the samples table `snapshot` carries into the clone's
        `data/`, so the tag reads each distance to the coast its release was
        published with, where measuring it again places some positions on
        the other side of the coastline on another platform. The tag stages
        again each part whose file records another digest.

        Raises:
            Unseeded: When the layer holds a file outside `swot/samples/`,
                      or does not verify.
        """
        if self.source is not None:
            blob = self._resolve_staging_blob(layer)
        else:
            blob = OciPuller().pull_layers(
                [layer],
                progress   = True,
                registry   = snapshot.registry,
                repository = snapshot.repository
            )[0][layer.title]

        data = self.clone.path / "data"
        for path in OciPuller.unpack_layer(blob, data):
            if path.parent != data / "swot" / "samples":
                raise Unseeded(f"{layer.title} holds a file outside swot/samples")

        print(f"Seeded {layer.title} into the clone", flush=True)

    def _prior_seed(
        self,
        digest          : str,
        layers          : Collection[LayerDescriptor] | None = None,
        *,
        combined_gauges : bool = False
    ) -> SeededRecord:
        """
        Reuse only files still covered by the receipt and the requested
        layout.
        """
        prior = SeededRecord.read(self.seeded_path)
        if (
            prior            is not None
            and prior.digest     == digest
            and prior.intact(self.store)
            and set(prior.packs) == Pack.payloads(
                prior.inventory,
                self.store,
                combined_gauges = combined_gauges,
                tag             = self._data_tag
            )
            and (layers is None or prior.matches(
                layers,
                combined_gauges = combined_gauges
            ))
        ):
            return prior
        return SeededRecord(digest=digest)

    @contextmanager
    def _refresh_seed(
        self,
        prior           : SeededRecord,
        required        : Collection[str],
        layers          : Collection[LayerDescriptor] | None = None,
        *,
        combined_gauges : bool = False
    ) -> Iterator[Path]:
        """
        Publish the store and its receipt together after verifying every
        pack.
        """
        with refreshing(self.seeded_path.parent, keep=bool(prior.packs)) as staged:
            unpacked = staged / "store"
            unpacked.mkdir(exist_ok=True)
            yield unpacked
            inventory = SeededRecord.inspect(unpacked)
            if not prior.inventory.items() <= inventory.items():
                raise Unseeded("Previously seeded files changed during extraction")
            present = Pack.payloads(
                inventory,
                unpacked,
                combined_gauges = combined_gauges,
                tag             = self._data_tag
            )
            if missing := (set(prior.packs) | set(required)) - present:
                raise Unseeded(f"Missing data for {', '.join(sorted(missing))}")
            record = SeededRecord(
                digest    = prior.digest,
                inventory = inventory,
                packs     = tuple(sorted(present))
            )
            if (
                layers is not None
                and not record.matches(layers, combined_gauges=combined_gauges)
            ):
                raise Unseeded("Incomplete extracted inventory")
            record.write(staged / self.seeded_path.name)

    def _releases_manifest(self) -> Path | None:
        """
        Locates a static `releases.json` file for the hermetic `gh` shim
        when building historical `1.4.0`–`1.5.0` tags offline, checking
        `self.source`, `self.directory`, the clone, and the repository.
        """
        candidates = [
            *(
                [self.source / "releases.json"]
                if self.source is not None
                else []
            ),
            self.directory / "releases.json",
            self.clone.path / "docs" / ".vitepress" / "lib" / "rendered"
            / "releases.json",
            Store.repository() / "docs" / ".vitepress" / "lib" / "rendered"
            / "releases.json"
        ]
        manifest = next((path for path in candidates if path.is_file()), None)
        if manifest is None or self.archived is None or self.archived.published:
            return manifest

        # The site was built before its own release appeared in the listing.
        raw     = loads(manifest.read_bytes())
        entries = raw["releases"] if isinstance(raw, dict) else raw
        earlier = [entry for entry in entries if entry.get("tag") != self.tag]
        path    = self.directory / "earlier.json"
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(dumps(earlier), encoding="utf-8")
        return path

    def _required_packs(self) -> set[Pack]:
        """
        Names the packs whose absence would let a check restore data from a
        release. Earlier tags omit checks and their corresponding packs.
        """
        if self.only in (ReplayScope.CATALOG, ReplayScope.SCHEDULE):
            return set(self.selected_packs)
        if not (self.clone.path / ".git").exists():
            return set()

        checks = self.active_checks()
        return {
            pack for check, pack in (
                (Checked.CATALOG, Pack.CATALOG),
                (Checked.SCHEDULE, Pack.SWOT_EXPERT)
            )
            if check in checks
        }

    def _resolve_staging_blob(self, layer: LayerDescriptor) -> Path:
        """
        Locates and SHA-256-verifies `layer` inside `self.source` (either as
        an OCI Image Layout or a flat staging directory like `data/packs/`).
        """
        assert self.source is not None
        if (self.source / "oci-layout").is_file():
            layout = OciLayout(root=self.source)
            if not layout.has_blob(layer.hexdigest, verify=True):
                raise Unseeded(
                    f"staging OCI layout {self.source} lacks verified blob "
                    f"{layer.digest} ({layer.title})"
                )
            return layout.blob(layer.hexdigest)

        candidate = (self.source / layer.title).resolve()
        if not candidate.is_relative_to(self.source.resolve()):
            raise Unseeded(
                f"layer title {layer.title!r} escapes staging directory {self.source}"
            )
        if not candidate.is_file():
            raise Unseeded(f"staging directory {self.source} lacks {layer.title}")

        actual = Fingerprint.digest(candidate)
        if actual != layer.hexdigest:
            raise Unseeded(
                f"{candidate} reads as sha256:{actual}, where snapshot pins "
                f"{layer.digest}"
            )
        return candidate

    def _seed_snapshot(
        self,
        packs    : Sequence[Pack],
        snapshot : SnapshotManifest
    ) -> int:
        """
        Seeds `packs` from `snapshot` (either offline via `self.source` or
        from GHCR via `OciPuller`), enforcing disk preflight and incremental
        `seeded.json` tracking.
        """
        SnapshotManifest.unique_titles(snapshot.layers)
        available  = {layer.pack for layer in snapshot.pack_layers()}
        pack_names = {str(pack) for pack in packs}
        metadata   = (
            not available
            and self.archived            is not None
            and self.archived.provenance     is Provenance.METADATA
            and snapshot.digest              == self.archived.digest
        )
        if not pack_names & available and not (metadata and self.only is None):
            raise Unseeded(f"{snapshot.reference} has no matching data layers")
        if missing := sorted(self._required_packs() - available):
            raise Unseeded(
                f"{snapshot.reference} lacks required data layers: "
                f"{', '.join(missing)}"
            )
        if missing := pack_names - available:
            raise Unseeded(f"Missing requested packs: {', '.join(sorted(missing))}")
        if (parts := self.parts_path) is not None and not snapshot.agrees(parts):
            raise Unseeded(
                f"{snapshot.reference} disagrees with the checkout's parts.json"
            )
        payloads = {layer.title: snapshot.payload(
            layer
        ) for layer in snapshot.pack_layers()}
        combined = snapshot.combined_gauges(self.tag)
        prior    = self._prior_seed(
            snapshot.digest,
            payloads.values(),
            combined_gauges = combined
        )
        needed_packs = sorted(pack_names.difference(prior.packs))
        layers       = (
            list(snapshot.layers) if metadata else snapshot.pack_layers(needed_packs)
        )
        verify_catalog = (
            self.tag is None and parts is not None and Pack.CATALOG in pack_names
        )
        if layers:
            self.directory.mkdir(exist_ok=True, parents=True)
            self.check_disk_space(
                sum(layer.uncompressed_size for layer in layers),
                self.directory
            )
            if self.source is not None:
                blobs = {
                    layer.title: self._resolve_staging_blob(layer) for layer in layers
                }
            else:
                blobs, _ = OciPuller().pull_layers(
                    layers,
                    progress   = True,
                    registry   = snapshot.registry,
                    repository = snapshot.repository
                )

            with self._refresh_seed(
                prior,
                pack_names,
                payloads.values(),
                combined_gauges = combined
            ) as unpacked:
                for layer in layers:
                    blob = blobs[layer.title]
                    if blob.stat().st_size != layer.size:
                        raise Unseeded(f"Incorrect size for {layer.title}")
                    if layer.pack is not None:
                        snapshot.extract(blob, layer, unpacked, tag=self._data_tag)
                if verify_catalog:
                    self._verify_catalog(parts, unpacked)
        elif verify_catalog:
            self._verify_catalog(parts, self.store)

        self.lay()
        self.trim()

        if (
            (samples := snapshot.by_title.get(SAMPLES_LAYER_TITLE))
            and self.only in (None, ReplayScope.DATA)
        ):
            self._lay_samples(samples, snapshot)

        if needed_packs:
            source_label = (
                str(self.source)
                if self.source is not None
                else snapshot.reference
            )
            print(
                f"Seeded {', '.join(f'{name}.tar.zst' for name in needed_packs)} "
                f"from {source_label}",
                flush = True
            )

        return 0

    def _snapshot_packs(self, snapshot: SnapshotManifest) -> tuple[Pack, ...]:

        if self.archived and self.only in (None, ReplayScope.DATA):
            available = {layer.pack for layer in snapshot.pack_layers()}
            return tuple(pack for pack in self.selected_packs if pack in available)
        return self.selected_packs

    def _snapshot_test_paths(self) -> tuple[str, ...]:
        """
        Lists relative POSIX paths of `.test.ts` files beneath `tests/site`
        and `docs/.vitepress/tests` inside the clone.
        """
        found: list[str] = []
        for root in (
            self.clone.path / "tests" / "site",
            self.clone.path / "docs" / ".vitepress" / "tests"
        ):
            if root.is_dir():
                found.extend(
                    path.relative_to(root).as_posix()
                    for path in root.rglob("*.test.ts")
                    if path.is_file()
                )
        return tuple(found)

    def _unpack_site_tar(self, site_tar: Path, *, digest: str, tag: str) -> Path:
        """
        Unpacks `site_tar` into its digest-keyed
        `released-<tag>-<digest[:12]>` directory atomically if not already
        unpacked, removing sibling `released-*` directories afterward so
        `released` never returns a stale site.
        """
        dest = self.released_for(digest=digest, tag=tag)
        if not dest.is_dir():
            with TemporaryDirectory(
                dir    = self.directory,
                prefix = ".released-"
            ) as landing:
                unpacked = Path(landing, "site")

                with opened(site_tar) as tar:
                    tar.extractall(unpacked, filter="data")

                unpacked.replace(dest)

        for sibling in self.directory.glob("released-*"):
            if sibling != dest and sibling.is_dir():
                rmtree(sibling, ignore_errors=True)

        return dest

    def _verify_catalog(self, parts: Path, store: Path):
        """
        Checks an unpinned catalog against the clone's recorded answers.
        Even a staged snapshot naming the right parts.json can contain a
        stale pack that would trigger a release download during the check.
        """
        recorded = Origins.model_validate_json(parts.read_bytes())
        for folder, kept in recorded.catalog.items():
            for name, digest in kept.digests.items():
                answer = store / "gauges" / folder / name
                if not answer.is_file() or Fingerprint.digest(answer) != digest:
                    raise Unseeded(f"catalog answer {name} disagrees with parts.json")

    def _write_gh_shim(self, manifest: Path, real_gh: str | None) -> Path:
        """
        Writes a hermetic executable `gh` shim in `self.directory /
        '.shim-bin'` that answers `gh api repos/<slug>/releases ...`
        from `manifest` in the exact NDJSON shape `1.4.0`–`1.5.0`'s
        `visuals.ts:replayable()` reads, forwarding any other invocation
        to `real_gh`.
        """
        shim_dir = self.directory / ".shim-bin"
        shim_dir.mkdir(exist_ok=True, parents=True)

        script = "\n".join(
            [
                f"#!{executable}",
                "from json import dumps, loads", "from os import execv",
                "from pathlib import Path", "from sys import argv, exit",
                "",
                f"MANIFEST = Path({str(manifest)!r})",
                f"REAL_GH  = {real_gh!r}",
                "",
                "args = argv[1:]",
                (
                    "if len(args) >= 2 and args[0] == 'api' and "
                    "args[1].startswith('repos/') and args[1].endswith('/releases'):"
                ),
                "    raw = loads(MANIFEST.read_text(encoding='utf-8'))",
                (
                    "    entries = raw.get('releases', raw) if isinstance(raw, dict) "
                    "else raw"
                ),
                "    for entry in entries:",
                "        if not isinstance(entry, dict) or not entry.get('tag'):",
                "            continue",
                "        has_site = entry.get('has_site', True)",
                "        size = int(entry.get('bytes', 0))",
                (
                    "        assets = [{'name': 'site.tar', 'size': size}] if has_site "
                    "else []"
                ),
                "        published = (",
                "            entry.get('published')",
                "            or entry.get('released')",
                "            or entry.get('date')",
                "            or ''",
                "        )",
                "        print(",
                "            dumps(",
                "                {",
                "                    'assets': assets,",
                "                    'draft': False,",
                "                    'prerelease': False,",
                "                    'published': published,",
                "                    'tag': entry['tag']",
                "                }",
                "            )",
                "        )",
                "    exit(0)",
                "if REAL_GH:",
                "    execv(REAL_GH, [REAL_GH, *args])",
                "exit(1)",
                ""
            ]
        )
        with Store.replacing(shim_dir / "gh") as partial:
            partial.write_text(script, encoding="utf-8")
            chmod(partial, 0o755)
        return shim_dir

    @staticmethod
    def _write_inputs(inputs: Mapping[str, object], path: Path):
        """
        Updates a task's inputs only when their contents change, preserving
        the timestamp used to skip an unchanged step.
        """
        payload = dumps(inputs, sort_keys=True) + "\n"
        if not path.is_file() or path.read_text(encoding="utf-8") != payload:
            with Store.replacing(path) as partial:
                partial.write_text(payload, encoding="utf-8")

    def active_checks(self) -> dict[Checked, tuple[str, ...]]:
        """
        Computes the capability-gated checks to run inside the clone,
        honoring `self.only` and skipping checks absent from historical
        release tags (`0.1.0`–`1.x`).
        """
        allowed = None if self.only is None else self.only.checks
        is_git  = (self.clone.path / ".git").exists()
        tasks   = self.clone.path / ".mise" / "tasks"
        selected: dict[Checked, tuple[str, ...]] = {}

        for name, argv in self.checks.items():
            if allowed is not None and name not in allowed:
                continue

            if is_git:
                match name:
                    case Checked.CATALOG:
                        if not (
                            self._has_task(tasks, "data", "catalog")
                            and self._clone_has_catalog_parts()
                        ):
                            continue
                    case Checked.COMPARE:
                        if not self._has_task(tasks, "data", "compare"):
                            continue
                    case Checked.MEASURE:
                        if not self._has_task(tasks, "data", "measure"):
                            continue
                    case Checked.SCHEDULE:
                        if not self._has_task(tasks, "data", "schedule"):
                            continue
                    case Checked.RENDER:
                        if not self._has_task(tasks, "docs", "render"):
                            continue
                    case Checked.SNAPSHOTS:
                        if not self._has_task(tasks, "site", "test"):
                            continue
                        if "--update=none" in argv:
                            cut        = argv.index("--update=none") + 1
                            test_paths = self._snapshot_test_paths()
                            present    = tuple(
                                pattern
                                for pattern in argv[cut:]
                                if any(
                                    rel == pattern or rel.endswith(f"/{pattern}")
                                    for rel in test_paths
                                )
                            )
                            if not present:
                                continue
                            argv = (*argv[:cut], *present)

            selected[name] = argv

        return selected

    def archived_site(
        self,
        *,
        index_only: bool | None = None
    ) -> tuple[str, Path | SiteIndex] | None:
        """
        Locates the site the rebuild is compared with, beside the release
        naming it: under a `--from` replay the `site-index.json`, `site/`,
        or `site.tar` staged under `source`, and otherwise the release
        `compared_with` names, through its `site-index.json` or its
        `site.tar`, which is unpacked into `released-<tag>-<digest[:12]>`
        once.

        Args:
            index_only: Prefer `site-index.json` over `site.tar` (defaults
                        to `checking` or `REPLAYED_CHECK`).

        Returns:
            The release's tag (`staging` for an untagged `--from` replay)
            beside the unpacked site or its index, or `None` where no
            release's site is available.
        """
        prefer_index = (
            self.checking or bool(environ.get("REPLAYED_CHECK"))
            if index_only is None
            else index_only
        )

        if self.source is not None:
            release_tag = self.tag or "staging"
            staged_site = self.source / "site"
            staged_tar  = self.source / Release.site

            if (index_path := self.source / SiteIndex.filename).is_file() and (
                prefer_index or not (staged_site.is_dir() or staged_tar.is_file())
            ):
                return release_tag, SiteIndex.read(index_path)
            if staged_site.is_dir():
                return release_tag, staged_site
            if staged_tar.is_file():
                return release_tag, self._unpack_site_tar(
                    staged_tar,
                    digest = Fingerprint.digest(staged_tar),
                    tag    = release_tag
                )
            return None

        if (release := self.compared_with) is None:
            return None

        if SiteIndex.filename in release.carried and (
            prefer_index or Release.site not in release.carried
        ):
            (index_file,) = release.downloaded_public([SiteIndex.filename])
            return release.tag, SiteIndex.read(index_file)

        asset = release.carried[Release.site]
        dest  = self.released_for(
            digest = asset.hexdigest or release.tag,
            tag    = release.tag
        )
        if not dest.is_dir():
            (site_tar,) = release.downloaded_public([Release.site])
            dest        = self._unpack_site_tar(
                site_tar,
                digest = asset.hexdigest or Fingerprint.digest(site_tar),
                tag    = release.tag
            )

        return release.tag, dest

    def build(self) -> int:
        """
        Builds the site inside the clone through `mise run --skip-deps
        site:build` under `build_environment()`, once `restore_coverage` has
        laid in the coverage totals the release's own site holds.

        Returns:
            The build's exit status.
        """
        self.restore_coverage()

        return run(
            ["mise", "run", "--skip-deps", "site:build"],
            cwd = self.clone.path,
            env = self.build_environment()
        ).returncode

    def build_environment(self) -> dict[str, str]:
        """
        Constructs the environment for `site:replay:build` from
        `environment`, setting `PUBLISHED=<tag>` for a tag the catalog of
        archived snapshots records as built published and dropping it for
        every other tag, and injecting a hermetic `gh` shim on `PATH` backed
        by `releases.json` when building `1.4.0`–`1.5.0` tags offline.
        """
        env     = self.environment
        version = self.version

        if self.tag is not None:
            env.pop("PUBLISHED", None)
            if self.archived is not None and self.archived.published:
                env["PUBLISHED"] = self.tag

        needs_shim = (
            version is not None and Version("1.4.0") <= version < Version("2.0.0")
        ) or self.source is not None and (self.source / "releases.json").is_file()

        if needs_shim and (manifest := self._releases_manifest()) is not None:
            current_path = env.get("PATH", "")
            shim_dir     = self._write_gh_shim(manifest, which("gh", path=current_path))
            env["PATH"]  = (
                f"{shim_dir}{pathsep}{current_path}"
                if current_path
                else str(shim_dir)
            )

        return env

    def check(self) -> dict[Checked, Check]:
        """
        Brings the samples table up to date inside the clone through
        `updates`, wherever the clone holds the `data:measure` task reading
        that table and the active scope needs samples, and starts no check
        where that fails. It otherwise runs the available checks and writes
        their original results into `checks.json`.

        Returns:
            The update and each check, under its name.
        """
        caches = self.clone.path / ".cache" / "hamilton"
        reads  = self._has_task(
            self.clone.path / ".mise" / "tasks",
            "data",
            "measure"
        )
        run_samples = reads and (self.only is None or self.only.needs_samples)
        environment = self.environment
        checked     = Check.every(
            self.clone,
            self.updates if run_samples else {},
            caches      = caches,
            environment = environment
        )

        commands = (
            self.active_checks()
            if all(each.passed for each in checked.values())
            else {}
        )
        observed = (
            [name for name in commands if name.tabulated] if self.observable else []
        )
        report = {}
        with TemporaryDirectory(dir=self.directory) as scratch:
            folder = Path(scratch)
            if observed:
                rules  = Rules.read()
                script = folder / "observer.py"
                copyfile(OBSERVER, script)
                script.chmod(0o444)
                commit = self.clone.head
                for name in observed:
                    (folder / name).mkdir()
                    commands[name] = (
                        "mise", "x", "--", ".venv/bin/python", "-B",
                        str(script),
                        str(name),
                        str(folder / name),
                        self.tag or "checkout"
                    )
            checked |= Check.every(
                self.clone,
                commands,
                caches      = caches,
                environment = environment
            )
            if observed:
                digest = None
                if self.tag == "1.3.0":
                    seed = SeededRecord.read(self.seeded_path)
                    if seed is None or not seed.inventory:
                        raise ValueError("Missing historical input receipt")
                    data = self.clone.path / "data"
                    for relative, value in seed.inventory.items():
                        if Fingerprint.digest(data / relative) != value:
                            raise ValueError(f"Replay input changed: {relative}")
                    digest = seed.digest
                if (
                    self.clone.head               != commit
                    or Fingerprint.digest(script) != Fingerprint.digest(OBSERVER)
                ):
                    raise ValueError("The observed source changed during replay")
                if self.tag:
                    run(
                        ["git", "diff", "--quiet", "HEAD", "--"],
                        check = True,
                        cwd   = self.clone.path
                    )
                for name in observed:
                    status = checked[name].status
                    try:
                        result = verify(
                            name,
                            folder / name,
                            rules,
                            commit = commit,
                            digest = digest,
                            status = status,
                            tag    = self.tag
                        )
                    except (OSError, ValueError) as error:
                        result = Verification(
                            exact_exit = status,
                            reason     = str(error),
                            verdict    = "failed"
                        )
                    report[name] = result.model_dump(mode="json")

        self.results.write_text(
            dumps({name: each.model_dump() for name, each in checked.items()}),
            encoding = "utf-8"
        )
        path = self.directory / "verification.json"
        if report:
            self._write_inputs(
                {
                    "checks"          : report,
                    "checks_sha256"   : Fingerprint.digest(self.results),
                    "commit"          : commit,
                    "data_digest"     : digest,
                    "observer_sha256" : Fingerprint.digest(OBSERVER),
                    "rules_sha256"    : Fingerprint.digest(RULES),
                    "rules_version"   : rules.version,
                    "tag"             : self.tag
                },
                path
            )
        elif path.exists():
            self._write_inputs({}, path)
        return checked

    @staticmethod
    def check_disk_space(required_bytes: int, target: Path):
        """
        Verifies free disk space on the volume holding `target` before
        unpacking archives, requiring `required_bytes` plus 10% headroom
        (minimum 64 MiB when `required_bytes > 0`).

        Args:
            required_bytes: Uncompressed byte count to unpack.
            target: Destination directory on the target filesystem.

        Raises:
            Unseeded: When available disk space is below the required space.
        """
        if required_bytes <= 0:
            return

        probe = target
        while not probe.exists() and probe != probe.parent:
            probe = probe.parent

        needed    = required_bytes + max(required_bytes // 10, 64 * 1024 * 1024)
        available = disk_usage(probe).free
        if available < needed:
            raise Unseeded(
                f"insufficient disk space in {probe}: needs "
                f"{needed / 1024**2:,.1f} MiB, only "
                f"{available / 1024**2:,.1f} MiB free"
            )

    def compare(self, *, index_only: bool | None = None) -> Compared | None:
        """
        Compares the rebuild against the site `archived_site` locates, byte
        for byte through its `SiteIndex` without unpacking `site.tar`, or
        file by file against the unpacked site, writing `replay.json` beside
        the rebuild.

        Args:
            index_only: Prefer `site-index.json` over downloading
                        `site.tar`, as `archived_site` reads it.

        Returns:
            The comparison, or `None` where no release site is available.
        """
        self.found.unlink(missing_ok=True)

        site = None
        match self.archived_site(index_only=index_only):
            case (release_tag, SiteIndex() as index):
                compared = Compared.compare_index(index=index, rebuilt=self.rebuilt)
            case (release_tag, Path() as released):
                compared = Compared.read(rebuilt=self.rebuilt, released=released)
                site     = released.name
            case _:
                compared    = None
                release_tag = self.tag or "staging" if self.source is not None else None

        self.found.write_text(
            dumps(
                {
                    "checks"   : self.effective_checks(),
                    **({
                        "verification": self.verification
                    } if self.verification else {}),
                    "commit"   : self.clone.head,
                    "compared" : compared and compared.model_dump(),
                    "release"  : release_tag,
                    **({"site": site} if self.source is not None else {}),
                    "tag"      : self.tag
                }
            ),
            encoding = "utf-8"
        )
        return compared

    def effective_checks(self) -> dict[str, dict]:
        """
        Use one interpretation of the raw checks for the site and CLI. The
        original command output and exit stay available for inspection.
        """
        checked  = loads(self.results.read_bytes())
        evidence = self.verification.get("checks", {})
        for name, check in checked.items():
            if name in evidence:
                result          = Verification.model_validate(evidence[name])
                check["passed"] = result.verdict != "failed"
                if result.reason:
                    check["lines"].append(result.reason)
            elif "observer.py" in check["command"]:
                check["passed"] = False
                check["lines"].append("Missing verification")
        return checked

    @classmethod
    def from_environment(cls) -> Self:
        """
        Reads the replay a step of `site:replay` runs for, off the
        `REPLAYED_TAG`, `REPLAYED_ONLY`, `REPLAYED_FROM`, `REPLAYED_OCI`,
        and `REPLAYED_CHECK` environment variables.
        """
        raw_only = environ.get("REPLAYED_ONLY") or None
        raw_from = environ.get("REPLAYED_FROM") or None

        return cls(
            checking = bool(environ.get("REPLAYED_CHECK")),
            oci      = bool(environ.get("REPLAYED_OCI")),
            only     = ReplayScope(raw_only) if raw_only else None,
            source   = Path(raw_from) if raw_from else None,
            tag      = environ.get("REPLAYED_TAG") or None
        )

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

    def install(self, *, abort: Event | None = None):
        """
        Installs the clone's own toolchain and locked packages, skipping
        `site:install` for data-only `--only` subsets, and aborting
        immediately if `abort` is set (fail-fast coupling with `seed`).

        Args:
            abort: Optional event signaled when the concurrent seed fails.
        """
        steps: list[list[str]] = [
            ["mise", "install", "--quiet"],
            ["mise", "x", "--", "uv", "sync", "--quiet"]
        ]
        if self.needs_site:
            steps.append(["mise", "run", "site:install"])

        if abort is None:
            self.clone.install(
                *[["mise", "run", "site:install"]] if self.needs_site else []
            )
            return

        for step in steps:
            if abort.is_set():
                return
            with Popen(step, cwd=self.clone.path, env=self.environment) as proc:
                while proc.poll() is None:
                    if abort.wait(timeout=0.05):
                        proc.terminate()
                        proc.wait()
                        return
                if proc.returncode:
                    raise CalledProcessError(proc.returncode, step)

    def lay(self):
        """
        Lays `store` into the clone's `data/` through a copy-on-write clone
        of each file, `cp -c` on macOS and `cp --reflink=always` elsewhere,
        falling back to copying when the filesystem cannot clone a file. The
        verified store stays available for the next invocation.
        """
        cloning = (
            ["cp", "-c", "-R"]
            if platform == "darwin"
            else ["cp", "-R", "--reflink=always"]
        )

        data = self.clone.path / "data"
        with refreshing(data, keep=False) as staged:
            if run(
                [*cloning, f"{self.store}/.", staged],
                capture_output = True
            ).returncode:
                copytree(self.store, staged, dirs_exist_ok=True)
            kept = data / ".gitkeep"
            if kept.is_file(follow_symlinks=False):
                copyfile(kept, staged / kept.name)

    def prepare(self) -> Clone:
        """
        Clones the tag into `directory`, or the working tree with its
        changes laid over it, and writes `options.json` recording `only`,
        `source`, `oci`, and `check`, beside `commit.json` recording the
        commit the clone heads. For a working-tree replay without `--from`,
        links each entry of the checkout's `data/` except `data/runs/`
        and `data/swot/`, creating a real `data/swot/` inside the clone
        that symlinks ONLY immutable `data/swot/l2` and `data/swot/l3` so
        `tidemark run samples` never mutates host `data/swot/samples`. For
        any `--from` replay, never symlinks host `data/` and removes any
        pre-existing symlinks beneath the clone's `data/`.

        Returns:
            The clone.
        """
        self.directory.mkdir(exist_ok=True, parents=True)

        options: dict[str, object] = {
            "check"  : self.checking,
            "oci"    : self.oci,
            "only"   : self.only,
            "source" : str(self.source.resolve()) if self.source is not None else None
        }
        if (
            self.source is not None
            and (manifest := self.source / "data.toml").is_file()
        ):
            options["snapshot"] = Fingerprint.digest(manifest)
        if (self.only is None or self.only is ReplayScope.DATA) and self.observable:
            options["verifier"] = [
                Fingerprint.digest(path)
                for path in (
                    RULES, OBSERVER,
                    Path(__file__).with_name("verification.py")
                )
            ]
        self._write_inputs(self._archive_identity(), self.archive_path)

        if self.tag is not None:
            clone = Clone.tagged(self.clone.path, self.tag)
            if self.source is not None:
                self._clear_data_symlinks(clone.path / "data")
        else:
            clone = Clone.checkout(self.clone.path)
            data  = clone.path / "data"
            if self.source is not None:
                if (
                    self.only is not ReplayScope.SITE
                    and (parts := self.parts_path) is not None
                ):
                    options["parts"] = Fingerprint.digest(parts)
                self._clear_data_symlinks(data)
                data.mkdir(exist_ok=True)
            else:
                store = Store()
                data.mkdir(exist_ok=True)

                if (runs := data / store.runs.name).is_symlink():
                    runs.unlink()

                held = set(store.root.iterdir()) if store.root.is_dir() else set()

                for kept in held - {store.runs}:
                    if kept.name.startswith("."):
                        continue
                    if kept.name == "swot":
                        clone_swot = data / "swot"
                        if clone_swot.is_symlink():
                            clone_swot.unlink()
                        clone_swot.mkdir(exist_ok=True)
                        for sub in ("l2", "l3"):
                            host_sub = kept / sub
                            linked   = clone_swot / sub
                            if host_sub.is_dir() and not linked.exists():
                                linked.symlink_to(host_sub, target_is_directory=True)
                        continue

                    if not (linked := data / kept.name).exists():
                        linked.symlink_to(kept, target_is_directory=kept.is_dir())

        self._write_inputs({"commit": clone.head}, self.directory / "commit.json")
        self._write_inputs(options, self.options_path)
        clone.shared(self.caches)

        return clone

    def released_for(self, *, digest: str, tag: str) -> Path:
        """
        Keys the unpacked site directory by `<tag>-<digest[:12]>` so a
        re-uploaded `site.tar` or newer release never reuses stale files.

        Args:
            digest: SHA-256 digest of `site.tar` (with or without
                    `sha256:`).
            tag: Release tag or `local` marker.

        Returns:
            Digest-keyed directory path beneath `self.directory`.
        """
        return self.directory / f"released-{tag}-{digest.removeprefix('sha256:')[:12]}"

    def restore_coverage(self):
        """
        Restores the coverage totals, coverage history, and test results the
        archived site read from `docs/public/`. Clears any of these files
        missing from the archive so an index-only replay cannot reuse a
        previous build's results.
        """
        public = self.clone.path / "docs" / "public"
        if self.tag is None or not public.is_dir():
            return
        if self.source is None and self.archived is None:
            return

        archive = self.archived_site(index_only=False)
        for name in ("coverage.json", "coverage-history.json", "suite.json"):
            target = public / name
            if archive is not None and isinstance(archive[1], Path):
                held = archive[1] / name
                if held.is_file():
                    with Store.replacing(target) as partial:
                        copyfile(held, partial)
                    continue
            if target.is_file():
                with TemporaryDirectory(dir=public) as stale:
                    target.replace(Path(stale, name))

    def seed(self) -> int:
        """
        Seed the requested packs from the pinned OCI snapshot or an explicit
        local staging directory. Record the digest and restored packs so a
        later full replay can unpack the remaining layers.

        Returns:
            The exit status, 1 on failure after printing why, and 0 otherwise.
        """
        if (
            self.oci
            and (self.only is ReplayScope.SITE or not (self.tag or self.source))
        ):
            print("--from-oci requires a tag or --from and a scope that seeds data")
            return 1

        if self.only is ReplayScope.SITE:
            SeededRecord(digest=self.tag or "working", packs=()).write(self.seeded_path)
            return 0

        if self.tag is None and self.source is None:
            SeededRecord(
                digest = "working",
                packs  = ()
            ).write(
                self.seeded_path
            )
            return 0

        try:
            if (snapshot := self.snapshot) is not None:
                return self._seed_snapshot(self._snapshot_packs(snapshot), snapshot)
            elif self.oci:
                raise Unseeded(
                    "no OCI snapshot resolves for --from-oci. Supply a verified "
                    "data.toml and its layers with --from"
                )

            if self.source is not None:
                if (staged_data := self.source / "data").is_dir():
                    self.directory.mkdir(exist_ok=True, parents=True)
                    prior = SeededRecord(digest=f"staging:{self.source}")
                    packs = self.selected_packs
                    if (
                        self.archived
                        and OciLayout().blob(self.archived.digest).is_file()
                    ):
                        pins = DataPins.shipped()
                        assert pins is not None
                        packs = self._snapshot_packs(
                            pins.resolve(self.archived, remote=False)
                        )
                    with self._refresh_seed(prior, packs) as unpacked:
                        copytree(
                            staged_data,
                            unpacked,
                            dirs_exist_ok = True,
                            symlinks      = True
                        )
                    self.lay()
                    self.trim()
                    return 0

                raise Unseeded(
                    f"staging directory {self.source} holds no data.toml or data/"
                )

            raise Unseeded(f"No pinned OCI snapshot for {self.tag}")
        except (Unseeded, ValueError, OSError) as why:
            print(f"{self.tag or self.source} seeded no store, since {why}", flush=True)
            return 1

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
                env = self.environment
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
        the catalog cutoff or the last observed look where the tag holds
        no `parts.json`. A pass that crosses no gauge can still set the
        cycle timing. Each file is found wherever the tag keeps it, through
        `Shipped`. A tag shipping no schedule keeps every part.
        """
        shipped = Shipped(checkout=self.clone.path).paths

        if "parts.json" in shipped or (looks := shipped.get("looks.parquet")) is None:
            return

        last = self.archived.through if self.archived else None
        if last is None:
            last = read_parquet(self.clone.path / looks).filter("seen")["time"].max()
        if last is None:
            return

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
