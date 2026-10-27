"""
Holds what the `lock:lift` task reads and writes, meaning `Lift`, one pin
beside the newest release of what it pins, and `Manager`, the pins one
manager resolves as its own report names them, which `Actions`, `Images`,
`Packages`, `Requirements`, `Site`, and `Tools` each read and write into
a checkout. `Lifts` gathers every manager's lifts into the table the task
prints, writes them, and tries them in a scratch clone, recording each
`Attempt` in a `Trial`. The module writes TOML through tomlkit from the dev
group and reads `gh` through `tidemark.repo.registries`, so it imports only
inside a checkout.
"""

from abc                import abstractmethod
from collections.abc    import Callable, Collection, Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from datetime           import UTC, datetime
from json               import dumps
from more_itertools     import map_reduce
from operator           import attrgetter
from os                 import environ, pathsep
from packaging.requirements import Requirement
from packaging.utils        import canonicalize_name
from packaging.version      import InvalidVersion, Version
from pathlib                import Path
from pydantic               import BaseModel
from pydantic_core          import from_json
from re         import finditer
from rich.box   import MARKDOWN
from rich.table import Table
from rich.text  import Text
from shutil     import copy2
from subprocess import check_output, run
from sysconfig  import get_path
from tempfile   import mkdtemp
from tomlkit    import TOMLDocument, dumps as written, parse
from typing     import ClassVar, Self

from hooks.sweep              import Sweep
from tidemark.repo.checks     import Check
from tidemark.repo.pins       import ParityCheck
from tidemark.repo.registries import Advisory, Published, Pylock, Remote, Tags, Vulnerability
from tidemark.repo.schemas    import ToolPin
from tidemark.repo.shipyard   import Image
from tidemark.repo.tree       import Tree


class Lift(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One pin beside the newest release of what it pins, as the report of the
    manager resolving it names the two.
    """

    current: str | None
    """
    The version the pin holds, or nothing where the lift adds the package.
    """

    home: str
    """
    The file the pin is written in, or the folder holding every file that
    writes it.
    """

    name: str
    """
    What the pin pins, as its manager names it.
    """

    newest: str | None
    """
    The version the lift moves the pin to, or nothing where the lift drops
    the package.
    """

    clears: tuple[str, ...] = ()
    """
    The ID of each published advisory against the current version that the
    newest version is past.
    """

    released: datetime | None = None
    """
    When the newest version was published, where its registry names a time.
    """

    @property
    def age(self) -> int | None:
        """
        Counts the whole days since the newest version was published, or
        nothing where its registry names no time.
        """
        return (datetime.now(UTC) - self.released).days if self.released else None

    @property
    def cells(self) -> tuple[str, ...]:
        """
        Writes the row the lift takes in the table `Lifts.table` draws.
        """
        return (
            self.name, self.home,
            self.current or "none",
            self.newest or "none",
            "yes" if self.major else "",
            "" if self.age is None else str(self.age),
            ", ".join(self.clears)
        )

    @property
    def major(self) -> bool:
        """
        Tells whether the lift changes the left-most non-zero part of
        the version, the part a caret range holds steady in the caret
        ranges npm's `semver` package documents. So a lift from `0.33.1`
        to `0.34.0` crosses a major version as one from `4.25.2` to
        `5.1.1` does, whereas a calendar version moving from `2026.7.0` to
        `2026.9.0` crosses none, and neither does a lift that adds or drops
        a package or moves a pin that names no version.
        """
        try:
            before, after = (
                Version(version).release for version in (self.current, self.newest)
            )
        except (InvalidVersion, TypeError):
            return False

        lead = next(
            (place for place, part in enumerate(before) if part),
            len(before) - 1
        )
        return before[: lead + 1] != after[: lead + 1]

    @property
    def moves(self) -> bool:
        """
        Tells whether the lift holds a version on both sides, moving the pin
        from one release to another.
        """
        return bool(self.current and self.newest)

    def cleared(self, vulnerability: Vulnerability) -> bool:
        """
        Tells whether the lift moves the package `vulnerability` names
        from the version it affects to a newest version reaching one of
        the versions it names as fixed, which a lift adding or dropping a
        package never does.
        """
        if (vulnerability.package, vulnerability.version) != (
            self.name, self.current
        ) or not self.moves:
            return False

        current, newest = Version(self.current), Version(self.newest)
        return any(current < Version(fix) <= newest for fix in vulnerability.fixes)


class ActionLift(Lift):
    """
    The actions of one GitHub repository a workflow pins by commit, beside
    the commit the tag of the repository's latest release names.
    """

    pinned: str
    """
    The commit every workflow step using the repository's actions pins.
    """

    target: str
    """
    The commit the latest release's tag names.
    """


class Attempt(BaseModel, extra="forbid", frozen=True):
    """
    One lift tried in a scratch clone, beside the lift it held back, if
    any, whether `mise verify` passed there, and the log holding what every
    step printed.
    """

    held   : Lift | None
    log    : Path
    passed : bool

    @property
    def sentence(self) -> str:
        """
        Writes what the attempt found, in a sentence naming its log.
        """
        lift = (
            "The whole lift"
            if self.held is None
            else f"The lift holding {self.held.name} at {self.held.current}"
        )
        verdict = "passes" if self.passed else "fails"
        return f"{lift} {verdict} mise verify, as {self.log} records."


class Manager(BaseModel, extra="forbid", frozen=True):
    """
    The pins one manager resolves that trail their newest release, as the
    manager's own report names them, which a subclass reads and writes into
    a checkout.
    """

    lifts: tuple[Lift, ...]

    @property
    def homes(self) -> dict[str, list[Lift]]:
        """
        Groups the lifts under the file each is written in, the files in
        order.
        """
        return dict(sorted(map_reduce(self.lifts, attrgetter("home")).items()))

    @classmethod
    def built[T](cls, items: Iterable[T], work: Callable[[T], Lift | None]) -> Self:
        """
        Builds the manager from the lift `work` makes of each of `items`,
        run concurrently, leaving out each item `work` makes no lift of.
        """
        return cls(lifts=tuple(filter(None, concurrently(items, work))))

    def holding(self, names: Collection[str]) -> Self:
        """
        Copies the manager with the lift of each pin `names` lists left out,
        so its pin stays where it stands.
        """
        return self.model_copy(
            update = {
                "lifts": tuple(lift for lift in self.lifts if lift.name not in names)
            }
        )

    @classmethod
    @abstractmethod
    def read(cls) -> Self:
        """
        Reads every pin the manager's report names behind its newest
        release.
        """

    @abstractmethod
    def write(self, root: Path):
        """
        Writes each lift into the checkout at `root`.
        """


class Actions(Manager):
    """
    The third-party actions each workflow and the composite action pin
    by commit, one lift per repository, beside the latest release the
    repository publishes, each commit named by a tag it carries.
    """

    @staticmethod
    def lifted(pinned: str, repository: str) -> ActionLift | None:
        """
        Builds the lift of the actions of `repository` from the commit
        `pinned` to the commit its latest release's tag names, or nothing
        where the two are one commit.
        """
        latest = Published.latest(repository)
        tags   = Tags.listed(repository)
        target = tags.commits[latest.tag]
        if target == pinned:
            return None

        return ActionLift(
            current  = tags.naming(pinned),
            home     = ".github",
            name     = repository,
            newest   = latest.tag,
            pinned   = pinned,
            released = latest.published,
            target   = target
        )

    @classmethod
    def read(cls) -> Self:
        """
        Reads the commit each repository's actions are pinned to out of
        every workflow step, then each repository's tags and latest release.
        """
        pins = {
            ("/".join(action.split("/")[:2]), commit)
            for _, step in Tree().workflow_steps
            for action, at, commit in [step.get("uses", "").partition("@")]
            if at
        }
        return cls.built(
            items = sorted(pins),
            work  = lambda pin: cls.lifted(pinned=pin[1], repository=pin[0])
        )

    def write(self, root: Path):
        """
        Replaces each pinned commit with its target in every workflow and
        composite action manifest naming it.
        """
        tree = Tree()
        for path in [*tree.workflows, *tree.manifests]:
            home     = root / path
            original = home.read_text(encoding="utf-8")
            text     = original
            for lift in self.lifts:
                text = text.replace(f"@{lift.pinned}", f"@{lift.target}")
            if text != original:
                home.write_text(text, encoding="utf-8")


class Images(Manager):
    """
    GitHub's runner image `shipyard:serve` builds each runner's image on,
    beside the latest runner release `actions/runner` publishes, which tags
    the image.
    """

    @classmethod
    def read(cls) -> Self:
        """
        Reads the image `.mise/config.toml` pins, then the latest release of
        the repository whose releases tag it.
        """
        image  = Image.pinned(Tree().parsed(Tools.home))
        latest = Published.latest(Image.repository)
        newest = latest.tag.removeprefix("v")
        if newest == image.tag:
            return cls(lifts=())

        return cls(
            lifts = (
                Lift(
                    current  = image.tag,
                    home     = Tools.home,
                    name     = image.name,
                    newest   = newest,
                    released = latest.published
                ),
            )
        )

    def write(self, root: Path):
        """
        Writes the image at each newest tag into `.mise/config.toml`, by the
        digest `crane digest` reads off the registry for that tag.
        """
        with edited(root / Tools.home) as config:
            for lift in self.lifts:
                Image(
                    digest = check_output(
                        ["crane", "digest", f"{lift.name}:{lift.newest}"],
                        text = True
                    ).strip(),
                    name = lift.name,
                    tag  = lift.newest
                ).pin(config)


class Packages(Manager):
    """
    The packages `uv.lock` and the lockfile beside each task script
    declaring its own dependencies pin, read through `uv lock --upgrade
    --dry-run`, which names each package an upgrade would move, add, or
    drop. Each release a package moves to or is added at is dated through
    the lockfile `uv pip compile` writes for it, and each lift is checked
    against the advisories `uv audit` reports on its lockfile.
    """

    home: ClassVar[str] = "uv.lock"
    """
    The project's own lockfile, which a `uv` command reads unless it is
    pointed at a script.
    """

    @staticmethod
    def moved(home: str) -> Iterator[Lift]:
        """
        Reads each lift `uv lock --upgrade --dry-run` reports for the
        lockfile `home`, reading a package the lockfile resolves at one
        version for each fork of the resolution, which the dry run lists
        joined by commas, at the highest version on each side.
        """
        reported = run(
            [
                "uv", "lock", "--color", "never",
                "--dry-run", "--no-locked", "--upgrade",
                *Packages.scope(home)
            ],
            capture_output = True,
            check          = True,
            text           = True
        )
        for line in finditer(
            r"(?m)^(?P<verb>Update|Add|Remove) (?P<name>\S+)"
            r" (?P<first>v\S+(?:, v\S+)*)(?: -> (?P<second>v\S+(?:, v\S+)*))?$",
            reported.stderr
        ):
            first, second = (
                max(
                    group.removeprefix("v").split(", v"),
                    key = Version
                ) if group else None
                for group in (line["first"], line["second"])
            )
            current, newest = {
                "Add"    : (None, first),
                "Remove" : (first, None),
                "Update" : (first, second)
            }[line["verb"]]
            yield Lift(
                current = current,
                home    = home,
                name    = line["name"],
                newest  = newest
            )

    @classmethod
    def read(cls) -> Self:
        """
        Reads the dry run and the audit of `uv.lock` and of each script's
        lockfile at once, each dating the releases its packages move to.
        """
        homes = [cls.home, *(f"{script}.lock" for script in Tree().standalone)]
        return cls(lifts=tuple(*found for found in concurrently(homes, cls.reported)))

    @staticmethod
    def reported(home: str) -> list[Lift]:
        """
        Dates each lift `moved` reads for the lockfile `home` by the
        earliest upload of its newest release, beside the advisories `uv
        audit` names against the package's current version that its newest
        version is past.
        """
        moved    = list(Packages.moved(home))
        audited  = Vulnerability.audited(*Packages.scope(home))
        released = Pylock.compiled(
            (f"{lift.name}=={lift.newest}" for lift in moved if lift.newest),
            "--no-deps"
        ).named
        return [
            lift.model_copy(
                update = {
                    "clears"   : tuple(
                        found.id for found in audited if lift.cleared(found)
                    ),
                    "released" : released[lift.name].released if lift.newest else None
                }
            )
            for lift in moved
        ]

    @staticmethod
    def scope(home: str) -> tuple[str, ...]:
        """
        Names the arguments a `uv` command reading the lockfile `home`
        takes, which point it at the task script beside a script's lockfile
        and at the project otherwise.
        """
        return () if home == Packages.home else ("--script", home.removesuffix(".lock"))

    def write(self, root: Path):
        """
        Upgrades each lockfile to the newest release of each package the
        lift moves, so a package a held lift names stays where it stands.
        """
        for home, lifts in self.homes.items():
            if moved := [lift.name for lift in lifts if lift.moves]:
                run(
                    [
                        "uv", "lock", "--no-locked",
                        *self.scope(home),
                        *(*("--upgrade-package", name) for name in moved)
                    ],
                    check = True,
                    cwd   = root
                )


class Requirements(Manager):
    """
    The exact requirements no lockfile upgrade moves, meaning the hatchling
    build requirement and the build constraints `pyproject.toml` spells out
    and each dependency a task script's inline metadata pins, read through
    the lockfile `uv pip compile` writes, which resolves the newest release
    of each beside its dependencies and dates each release it pins.
    """

    @classmethod
    def read(cls) -> Self:
        """
        Resolves the build requirement with its constraints, and each
        script's dependencies, naming a lift for each exact pin the
        resolution moves past.
        """
        tree      = Tree()
        requested = tree.pyproject["build-system"]["requires"]
        groups    = {
            "pyproject.toml": (
                requested,
                [
                    *requested,
                    *tree.pyproject["tool"]["uv"]["build-constraint-dependencies"]
                ]
            ),
            **{
                str(script): (metadata["dependencies"], metadata["dependencies"])
                for script, metadata in tree.standalone.items()
            }
        }
        return cls(
            lifts = tuple(
                *cls.resolved(home=home, pinned=pinned, resolved=resolved)
                for home, (resolved, pinned) in groups.items()
            )
        )

    @staticmethod
    def resolved(
        home     : str,
        pinned   : Iterable[str],
        resolved : Iterable[str]
    ) -> Iterator[Lift]:
        """
        Resolves the newest release of each package `resolved` requires,
        and names a lift for each exact pin in `pinned` that the resolution
        moves past, dated by that release's earliest upload.
        """
        locked = Pylock.compiled(Requirement(spec).name for spec in resolved).named
        for pin in filter(ParityCheck.exact, map(Requirement, pinned)):
            current = next(iter(pin.specifier)).version
            newest  = locked.get(canonicalize_name(pin.name))
            if newest and Version(newest.version) > Version(current):
                yield Lift(
                    current  = current,
                    home     = home,
                    name     = pin.name,
                    newest   = newest.version,
                    released = newest.released
                )

    def write(self, root: Path):
        """
        Replaces each exact requirement with its newest release in the file
        spelling it out.

        Raises:
            ValueError: Where the file spells the requirement out other than
                        once, before that file is written.
        """
        for home, lifts in self.homes.items():
            path = root / home
            text = path.read_text(encoding="utf-8")
            for lift in lifts:
                spelled = f'"{lift.name}=={lift.current}"'
                if text.count(spelled) != 1:
                    raise ValueError(f"{home} spells {spelled} other than once")
                text = text.replace(spelled, f'"{lift.name}=={lift.newest}"')
            path.write_text(text, encoding="utf-8")


class Site(Manager):
    """
    The packages `docs/package.json` pins for the site, read through `bun
    outdated`, which draws a table naming the latest release of each one
    that trails it. Each is dated through `bun info` and checked against the
    advisories `bun audit` reports.
    """

    folder: ClassVar[Path] = Path("docs")

    @classmethod
    def lifted(
        cls,
        audited : dict[str, list[Advisory]],
        current : str,
        name    : str,
        newest  : str
    ) -> Lift:
        """
        Builds the lift of the package `name` from `current` to `newest`,
        dated through `bun info`, with each advisory `audited` names against
        the package whose range leaves `newest` out.
        """
        published = check_output(
            ["bun", "info", name, "time", "--json"],
            cwd  = cls.folder,
            text = True
        )
        return Lift(
            clears = tuple(
                advisory.id
                for advisory in audited.get(name, [])
                if not advisory.affects(newest)
            ),
            current  = current,
            home     = str(cls.folder / "package.json"),
            name     = name,
            newest   = newest,
            released = from_json(published)[newest]
        )

    @classmethod
    def read(cls) -> Self:
        """
        Reads the rows of the table `bun outdated` draws, its package,
        its current version, the newest its range admits, and its latest
        release, beside the advisories `bun audit` reports.
        """
        drawn   = check_output(["bun", "outdated"], cwd=cls.folder, text=True)
        audited = Advisory.audited(cls.folder)
        rows    = [
            cells
            for line in Text.from_ansi(drawn).plain.splitlines()
            if line.startswith("│")
            for cells in [[cell.strip() for cell in line.strip("│").split("│")]]
            if cells[0] != "Package"
        ]
        return cls.built(
            items = rows,
            work  = lambda row: cls.lifted(
                audited = audited,
                current = row[1],
                name    = row[0].partition(" ")[0],
                newest  = row[3]
            )
        )

    def write(self, root: Path):
        """
        Writes each latest release into `docs/package.json` as an exact pin,
        and into the `overrides` entry holding the same package where one
        does, then refreshes `docs/bun.lock` through `bun update`, which
        moves each package the lockfile resolves beneath the pins to the
        newest release its declared range admits. A lift holding no site pin
        writes neither file.
        """
        if not self.lifts:
            return

        path     = root / self.folder / "package.json"
        manifest = from_json(path.read_text(encoding="utf-8"))
        for lift in self.lifts:
            manifest["devDependencies"][lift.name] = lift.newest
            if lift.name in manifest.get("overrides", {}):
                manifest["overrides"][lift.name] = lift.newest
        path.write_text(f"{dumps(manifest, indent=4)}\n", encoding="utf-8")
        run(
            ["bun", "update", "--ignore-scripts", "--lockfile-only"],
            check = True,
            cwd   = root / self.folder
        )


class Tools(Manager):
    """
    The tools `.mise/config.toml` pins, under `[tools]` and in a task's
    own `tools` table, and the mise release it sets as `min_version`, which
    the provisioning action installs on every CI row, read through `mise
    outdated --bump --json`, which names the newest release of each past
    the version the file pins, and dated through `mise ls-remote --json`.
    Lifting `uv` moves `required-version` in `pyproject.toml` with it, which
    `repo:audit` holds to the same release.
    """

    floor: ClassVar[str] = "aqua:jdx/mise"
    """
    The name mise's report gives mise itself, the package the aqua registry
    publishes it under.
    """

    home: ClassVar[str] = ".mise/config.toml"

    @staticmethod
    def lifted(name: str, reported: dict) -> Lift | None:
        """
        Builds the lift of the tool `name` from the version it pins to the
        newest release `reported`, its entry in mise's report, names, dated
        by the time mise lists that release under, or nothing where the
        entry names no newer release, as mise's entry for the floor does
        once the floor is mise's newest release.
        """
        if not (newest := reported["bump"]):
            return None

        return Lift(
            current  = reported["requested"],
            home     = Tools.home,
            name     = name,
            newest   = newest,
            released = next(
                (
                    remote.created
                    for remote in Remote.listed(prefix=newest, tool=name)
                    if remote.version == newest
                ),
                None
            )
        )

    @staticmethod
    def outdated(*arguments: str) -> dict[str, dict]:
        """
        Reads mise's report of each tool `arguments` names behind its newest
        release, under the name the report gives it.
        """
        return from_json(
            check_output(
                ["mise", "outdated", "--bump", "--json", *arguments],
                text = True
            )
        )

    @classmethod
    def read(cls) -> Self:
        """
        Reads mise's report of the tools `[tools]` pins, then of the floor
        and of each tool a task pins for itself, each named to it at the
        release the file pins, since mise's own report of the project leaves
        a task's tools out, then dates each newest release.
        """
        tree     = Tree()
        outdated = cls.outdated("--local") | cls.outdated(
            f"{cls.floor}@{tree.parsed(cls.home)['min_version']}",
            *(f"{name}@{pin.version}" for name, pin in tree.task_tools.items())
        )
        return cls.built(sorted(outdated.items()), lambda pair: cls.lifted(*pair))

    def write(self, root: Path):
        """
        Writes the newest mise as the floor, each tool a task pins for
        itself into that task's `tools` table, and each other newest
        release into the `[tools]` table, and the newest `uv` into
        `required-version` as well.
        """
        newest = {lift.name: lift.newest for lift in self.lifts}
        with edited(root / self.home) as config:
            if floor := newest.pop(self.floor, None):
                config["min_version"] = floor
            for name, pin in ToolPin.scoped(config):
                if name in newest:
                    pin["version"] = newest.pop(name)
            config["tools"].update(newest)
        if "uv" in newest:
            with edited(root / "pyproject.toml") as manifest:
                manifest["tool"]["uv"]["required-version"] = f"=={newest['uv']}"


class Trial(BaseModel, extra="forbid", frozen=True):
    """
    Every attempt one `--try` runs, the whole lift first and then, where it
    fails, the lift holding back each major release in turn.
    """

    attempts: tuple[Attempt, ...]

    @property
    def status(self) -> int:
        """
        Reads the exit status the trial ends on, nonzero where the whole
        lift fails.
        """
        return int(not self.attempts[0].passed)

    @property
    def verdict(self) -> str:
        """
        Names the lift that breaks the tree, meaning each major lift whose
        holding back alone lets `mise verify` pass where the whole lift
        fails, or says no one of them does.
        """
        whole, *held = self.attempts
        if whole.passed:
            return "Every pin lifts with mise verify passing."

        breaking = [
            f"{attempt.held.name} {attempt.held.newest}"
            for attempt in held
            if attempt.passed
        ]
        if not breaking:
            return "No major lift held back alone lets mise verify pass."

        return f"The lift that breaks the tree is {Check.serial(breaking)}."


class Lifts(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every pin the repository carries behind its newest release, gathered
    from each manager's own report, in the order the managers write.
    """

    managers: ClassVar[tuple[type[Manager], ...]] = (
        Packages, Requirements, Site, Actions, Images, Tools
    )
    """
    Every manager whose pins the task reads, in the order `write` writes
    them, which lifts the Python lockfiles before `Tools` moves the uv
    release `required-version` holds every uv command to.
    """

    found: tuple[Manager, ...]
    """
    Each manager holding its lifts, in the order `managers` names them.
    """

    holds: frozenset[str] = frozenset()
    """
    The name of each pin `holding` leaves where it stands, which each
    attempt holds back in its clone as well.
    """

    uv_run: ClassVar[frozenset[str]] = frozenset(
        {"UV", "UV_RUN_RECURSION_DEPTH", "VIRTUAL_ENV"}
    )
    """
    The variables `uv run` sets for the task it starts in the checkout's
    `.venv`, beside the folder of that environment's scripts it puts first
    on `PATH`.
    """

    @property
    def lifts(self) -> list[Lift]:
        """
        Lists every lift each manager found, in the managers' order.
        """
        return [*manager.lifts for manager in self.found]

    @property
    def majors(self) -> list[Lift]:
        """
        Lists every lift crossing a major version.
        """
        return [lift for lift in self.lifts if lift.major]

    @property
    def rebuilds(self) -> bool:
        """
        Tells whether the lift moves the `python` mise pins, the interpreter
        `.venv` is built on, which `uv sync` alone never moves `.venv` off.
        """
        return any(
            lift.home == Tools.home and lift.name == "python" for lift in self.lifts
        )

    @property
    def table(self) -> Table:
        """
        Draws every lift as one row of a table shaped as Markdown, so the
        table pastes into a pull request as it prints.
        """
        table = Table(
            "Pin",
            "In",
            "Current",
            "Newest",
            "Major",
            "Days",
            "Clears",
            box          = MARKDOWN,
            header_style = None,
            show_edge    = False
        )
        for lift in self.lifts:
            table.add_row(*lift.cells)
        return table

    def attempt(self, held: Lift | None, logs: Path) -> Attempt:
        """
        Tries the lift in a scratch clone of the checkout carrying its
        uncommitted changes and untracked files, holding back each pin
        `holds` names and `held` where it names a lift, then junks the clone
        whether or not its setup raised.

        Inside the clone, the clone's own `lock:lift` writes the lift,
        `.venv` is built again on the interpreter the lift pins, and `mise
        verify` runs, each under the variables `environment` copies and each
        writing what it prints into a log under `logs`, which the junked
        clone leaves in place.
        """
        label = "whole" if held is None else f"without-{held.name.replace('/', '-')}"
        log   = logs / f"{label}.log"
        holds = sorted(self.holds | ({held.name} if held else set()))
        with self.junked() as scratch:
            clone = scratch / "repo"
            env   = self.environment(clone)
            cloned(clone)
            logs.mkdir(exist_ok=True, parents=True)
            with log.open("w", encoding="utf-8") as output:
                passed = all(
                    run(
                        argv,
                        cwd    = clone,
                        env    = env,
                        stderr = output,
                        stdout = output
                    ).returncode == 0
                    for argv in (
                        [
                            "mise", "run", "lock:lift", "--", "--write",
                            *(*("--hold", name) for name in holds)
                        ],
                        ["mise", "x", "--", "uv", "venv", "--clear", "--quiet"],
                        ["mise", "run", "repo:verify"]
                    )
                )

        return Attempt(held=held, log=log, passed=passed)

    @staticmethod
    def environment(clone: Path) -> dict[str, str]:
        """
        Copies the task's environment for a step inside `clone`, trusting
        the clone's config, without each variable `uv_run` names and without
        the folder of the running environment's scripts on `PATH`. A nested
        mise keeps every folder ahead of its own on `PATH` in front of the
        clone's `.mise/bin`, and it reads `__MISE_DIFF`, which stays with
        every other variable mise set, to take back what it set for the
        checkout before it sets what the clone's config declares.
        """
        scripts = get_path("scripts")
        return {
            key: value for key, value in environ.items() if key not in Lifts.uv_run
        } | {
            "MISE_TRUSTED_CONFIG_PATHS": str(clone),
            "PATH": pathsep.join(
                folder for folder in environ["PATH"].split(pathsep) if folder != scripts
            )
        }

    def holding(self, names: Collection[str]) -> Self:
        """
        Copies the lifts with the lift of each pin `names` lists left out
        and its name added to `holds`.
        """
        return self.model_copy(
            update = {
                "found" : tuple(manager.holding(names) for manager in self.found),
                "holds" : self.holds | set(names)
            }
        )

    @staticmethod
    @contextmanager
    def junked() -> Iterator[Path]:
        """
        Makes a scratch directory opening on `tidemark-lift.` in the
        directory the sweep in `.claude/hooks/sweep.py` reads, and renames
        it to end in `.junk` once the block ends, whether or not the block
        raises, so the sweep clears it.
        """
        scratch = Path(mkdtemp(dir=Sweep.scratch(), prefix="tidemark-lift."))
        try:
            yield scratch
        finally:
            scratch.rename(f"{scratch}.junk")

    @classmethod
    def read(cls) -> Self:
        """
        Reads every manager's report at once, since each waits on a
        registry.
        """
        return cls(found=tuple(concurrently(cls.managers, lambda kind: kind.read())))

    def tried(self, logs: Path) -> Trial:
        """
        Tries the whole lift in a scratch clone and, where `mise verify`
        fails there, tries it again holding back each major lift in turn,
        printing each attempt's sentence as it ends, since each runs for
        minutes.
        """
        attempts = []
        for held in [None, *self.majors]:
            attempts.append(self.attempt(held, logs))
            print(attempts[-1].sentence, flush=True)
            if attempts[0].passed:
                break

        return Trial(attempts=tuple(attempts))

    def write(self, root: Path):
        """
        Writes every lift into the checkout at `root` in the managers'
        order, then locks the tools the lift pins, installs them,
        re-resolves every lockfile through `lock:sync`, and renders each
        file `docs:render` writes or lays out, `docs/package.json` among
        them. That render keeps the pin table in `.claude/CLAUDE.md`
        current, writing the version of each tool the lift moved.
        """
        for manager in self.found:
            manager.write(root)
        for argv in (
            ["mise", "lock"],
            ["mise", "install"],
            ["mise", "run", "lock:sync"],
            ["mise", "run", "docs:render"]
        ):
            run(argv, check=True, cwd=root)


def cloned(clone: Path):
    """
    Clones the checkout into `clone`, sharing its objects, and lays the
    checkout's uncommitted changes and untracked files over the clone, so
    the clone holds the tree as it stands.
    """
    run(["git", "clone", "--quiet", "--shared", ".", str(clone)], check=True)
    if changes := check_output(["git", "diff", "--binary", "HEAD"]):
        run(["git", "-C", str(clone), "apply"], check=True, input=changes)
    for untracked in check_output(
        ["git", "ls-files", "--exclude-standard", "--others", "-z"],
        text = True
    ).split("\0")[:-1]:
        (clone / untracked).parent.mkdir(exist_ok=True, parents=True)
        copy2(untracked, clone / untracked)


def concurrently[T, R](items: Iterable[T], work: Callable[[T], R]) -> list[R]:
    """
    Runs `work` over each of `items` on a pool of threads, since each call
    waits on a registry or a manager's report.

    Returns:
        The results in the order of `items`.
    """
    with ThreadPoolExecutor() as pool:
        return list(pool.map(work, items))


@contextmanager
def edited(path: Path) -> Iterator[TOMLDocument]:
    """
    Opens the TOML file at `path` as a document tomlkit keeps every key's
    layout in, and writes it back once the block has edited it.
    """
    document = parse(path.read_text(encoding="utf-8"))
    yield document
    path.write_text(written(document), encoding="utf-8")
