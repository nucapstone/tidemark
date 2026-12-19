"""
Holds what the `lock:lift` task reads and writes, meaning `Lift`, one
pin beside the newest release of what it pins, and `Manager`, the pins
one manager resolves as its own report names them, which `Actions`,
`Packages`, `Requirements`, `Site`, and `Tools` each read and write into
a checkout. `Lifts` prints each manager's eligible lifts and the releases
still `Waiting` in separate tables. It writes the eligible lifts and tries
them in a scratch clone, recording each `Attempt` in a `Trial`. The module
writes TOML through tomlkit from the dev group and reads `gh` through
`tidemark.tooling.repo.registries`, so it imports only inside a checkout.
"""

from abc                import abstractmethod
from collections.abc    import Callable, Collection, Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from datetime           import UTC, datetime, timedelta
from json               import dumps
from more_itertools     import map_reduce
from operator           import attrgetter
from os                 import environ
from packaging.requirements import Requirement
from packaging.utils        import canonicalize_name
from packaging.version      import InvalidVersion, Version
from pathlib                import Path
from pydantic               import BaseModel
from pydantic_core          import from_json
from re         import Pattern, compile, escape, finditer, fullmatch
from rich.box   import MARKDOWN
from rich.table import Table
from rich.text  import Text
from subprocess import CalledProcessError, check_output, run
from tomlkit    import TOMLDocument, dumps as written, parse
from typing     import ClassVar, Self

from tidemark.tooling.repo.checks     import Check
from tidemark.tooling.repo.clones     import Clone
from tidemark.tooling.repo.pins       import ParityCheck
from tidemark.tooling.repo.registries import Advisory, Pylock, Remote, Vulnerability
from tidemark.tooling.repo.tree       import Tree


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
        Lists the cells of the row the lift takes in the table `Lifts.table`
        draws.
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


class Waiting(BaseModel, extra="forbid", frozen=True):
    """
    A release the manager reports only with its age limit lifted. Its
    publication time, where known, gives the instant the wait ends.
    """

    eligible : datetime | None
    pin      : Lift

    @classmethod
    def for_pin(cls, pin: Lift, window: timedelta) -> Self | None:
        """
        Dates a waiting release in UTC, leaving out a release already at or
        past the cutoff and keeping an undated one as unknown.
        """
        eligible = pin.released.astimezone(UTC) + window if pin.released else None
        if eligible and eligible <= datetime.now(UTC):
            return None

        return cls(eligible=eligible, pin=pin)


class Manager(BaseModel, extra="forbid", frozen=True):
    """
    The pins one manager resolves that trail their newest release, as the
    manager's own report names them, which a subclass reads and writes into
    a checkout.
    """

    command: ClassVar[str]

    lifts   : tuple[Lift, ...]
    waiting : tuple[Waiting, ...] = ()

    @property
    def homes(self) -> dict[str, list[Lift]]:
        """
        Groups the lifts under the file each is written in, the files in
        order.
        """
        return dict(sorted(map_reduce(self.lifts, attrgetter("home")).items()))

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
        return 0 if self.attempts[0].passed else 1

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


class Actions(Manager):
    """
    The third-party actions each workflow and the composite action pin
    by commit, one lift per repository, read through `pinact run --update
    --diff`, which names each pin a newer release past the window replaces,
    and written through `pinact run --update`, which moves the commit and
    the version comment beside it together.
    """

    command : ClassVar[str] = "pinact"
    home    : ClassVar[str] = ".github"

    moved: ClassVar[Pattern[str]] = compile(
        r"(?m)^-\s*uses\s*:\s*(?P<name>[^@\s]+)@\S+ # (?P<old>\S+)\n"
        r"\+\s*uses\s*:\s*\S+@\S+ # (?P<new>\S+)$"
    )
    """
    One pin in the diff `pinact` prints, naming the action and the version
    comment before and after.
    """

    @staticmethod
    def pinact(
        *arguments : str,
        cwd        : Path       = Path(),
        days       : int | None = None
    ) -> str:
        """
        Runs `pinact run --update` in `cwd` under the configured window
        unless a diff requests `days`, with the token `gh` holds. Returns
        what it printed on standard error, where `--diff` prints its diff
        and exits 1 whenever the diff holds a change.

        Raises:
            CalledProcessError: Where `pinact` fails, which `--diff` does
                                only where it prints no change.
        """
        if days is None or "--diff" not in arguments:
            days = Tools.window()
        done = run(
            ["pinact", "run", "--update", "--min-age", str(days), *arguments],
            capture_output = True,
            cwd            = cwd,
            env            = environ | {
                "GITHUB_TOKEN": check_output(["gh", "auth", "token"], text=True).strip()
            },
            text = True
        )
        if done.returncode and not (
            "--diff" in arguments and Actions.moved.search(done.stderr)
        ):
            raise CalledProcessError(
                done.returncode,
                done.args,
                done.stdout,
                done.stderr
            )

        return done.stderr

    @staticmethod
    def published(name: str, tag: str) -> datetime | None:
        """
        Reads when `tag` of the repository `name` was published as a release
        or, where the tag has no release, when its commit was committed, the
        two times `pinact` holds a release back by, or nothing where GitHub
        names neither.
        """
        for route, field in (
            (f"repos/{name}/releases/tags/{tag}", ".published_at"),
            (f"repos/{name}/commits/{tag}", ".commit.committer.date")
        ):
            done = run(
                ["gh", "api", route, "--jq", field],
                capture_output = True,
                text           = True
            )
            if not done.returncode and done.stdout.strip():
                return datetime.fromisoformat(done.stdout.strip())

        return None

    @classmethod
    def read(cls) -> Self:
        """
        Reads the pins `pinact` would move under the configured window.
        A tag the diff names only at zero days must wait, even where the
        first diff names an older lift for that repository, and is dated as
        `pinact` dates it.
        """
        days   = Tools.window()
        lifts  = cls.reported(cls.pinact("--diff", days=days))
        fresh  = cls.reported(cls.pinact("--diff", days=0)) if days else {}
        recent = [
            pin.model_copy(update={"released": cls.published(name, pin.newest)})
            for name, pin in fresh.items()
            if pin.newest != pin.current
            and (name not in lifts or pin.newest != lifts[name].newest)
        ]
        return cls(
            lifts   = tuple(lifts.values()),
            waiting = tuple(
                filter(
                    None,
                    (Waiting.for_pin(pin, timedelta(days=days)) for pin in recent)
                )
            )
        )

    @classmethod
    def reported(cls, diff: str) -> dict[str, Lift]:
        """
        Reads one lift per repository in the diff `pinact` prints, grouping
        subactions with their repository.
        """
        pins = {
            "/".join(found["name"].split("/")[:2]): found
            for found in cls.moved.finditer(diff)
        }
        return {
            name: Lift(
                current = found["old"],
                home    = cls.home,
                name    = name,
                newest  = found["new"]
            )
            for name, found in sorted(pins.items())
        }

    def write(self, root: Path):
        """
        Moves the pins of each repository a lift names, which leaves each
        held repository where it stands.
        """
        if self.lifts:
            names = "|".join(escape(lift.name) for lift in self.lifts)
            self.pinact("--include", f"^(?:{names})(?:/|$)", cwd=root)


class Packages(Manager):
    """
    The packages `uv.lock` and the lockfile beside each task script
    declaring its own dependencies pin, read through `uv lock --upgrade
    --dry-run`, which names each package an upgrade would move, add, or
    drop. Each release a package moves to or is added at is dated through
    the lockfile `uv pip compile` writes for it, and each lift is checked
    against the advisories `uv audit` reports on its lockfile.
    """

    command : ClassVar[str] = "uv"
    home    : ClassVar[str] = "uv.lock"
    """
    The project's own lockfile, which a `uv` command reads unless it is
    pointed at a script.
    """

    @staticmethod
    def excluded(
        lifts  : Iterable[Lift],
        report : Callable[[tuple[str, ...]], Iterable[Lift]],
        tree   : Tree
    ) -> Iterator[Waiting]:
        """
        Compares uv's ordinary `lifts` with the same read-only `report`
        through the present instant. A changed dependency graph can also
        move older releases, so a waiting version must exceed both the pin
        and its eligible upgrade and still be inside the window.
        """
        setting = (
            tree.pyproject.get("tool", {})
                .get("uv", {})
                .get("exclude-newer")
        )
        days = fullmatch(r"P(\d+)D", setting or "P0D")
        if not days or not (window := timedelta(days=int(days[1]))):
            return

        eligible = {
            (lift.home, lift.name): Version(lift.newest)
            for lift in lifts if lift.newest
        }
        for pin in report(("--exclude-newer", datetime.now(UTC).isoformat())):
            if not pin.moves or Version(pin.newest) <= Version(pin.current):
                continue
            target = eligible.get((pin.home, pin.name))
            if target and Version(pin.newest) <= target:
                continue
            if waiting := Waiting.for_pin(pin, window):
                yield waiting

    @staticmethod
    def moved(home: str, *flags: str) -> Iterator[Lift]:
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
                *Packages.scope(home),
                *flags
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
        tree  = Tree()
        homes = [cls.home, *(f"{script}.lock" for script in tree.standalone)]

        def report(flags: tuple[str, ...] = ()) -> tuple[Lift, ...]:
            """
            Resolves every lockfile under the same age limit.
            """
            reports = concurrently(homes, lambda home: cls.reported(home, *flags))
            return tuple(*found for found in reports)

        lifts = report()
        return cls(lifts=lifts, waiting=tuple(cls.excluded(lifts, report, tree)))

    @staticmethod
    def reported(home: str, *flags: str) -> list[Lift]:
        """
        Dates each lift `moved` reads for the lockfile `home` by the
        earliest upload of its newest release, beside the advisories `uv
        audit` names against the package's current version that its newest
        version is past. The comparison passes the same cutoff to both reads
        and leaves the audit to the ordinary report.
        """
        moved    = list(Packages.moved(home, *flags))
        audited  = () if flags else Vulnerability.audited(*Packages.scope(home))
        released = Pylock.compiled(
            (f"{lift.name}=={lift.newest}" for lift in moved if lift.newest),
            "--no-deps",
            *flags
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

    command: ClassVar[str] = "uv"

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

        def report(flags: tuple[str, ...] = ()) -> tuple[Lift, ...]:
            """
            Resolves every group of exact pins under the same age limit.
            """
            return tuple(
                *cls.resolved(home, pinned, resolved, *flags)
                for home, (resolved, pinned) in groups.items()
            )

        lifts = report()
        return cls(lifts=lifts, waiting=tuple(Packages.excluded(lifts, report, tree)))

    @staticmethod
    def resolved(
        home     : str,
        pinned   : Iterable[str],
        resolved : Iterable[str],
        *flags   : str
    ) -> Iterator[Lift]:
        """
        Resolves the newest release of each package `resolved` requires,
        and names a lift for each exact pin in `pinned` that the resolution
        moves past, dated by that release's earliest upload.
        """
        locked = Pylock.compiled(
            (Requirement(spec).name for spec in resolved),
            *flags
        ).named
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
    The packages `docs/package.json` and `tests/site/package.json` pin for
    the site, read through `bun outdated`, which draws a table naming the
    latest release of each one that trails it. Each is moved to the newest
    release the window holds back no further, dated through `bun info`, and
    checked against the advisories `bun audit` reports.
    """

    command : ClassVar[str]  = "bun"
    folder  : ClassVar[Path] = Path("docs")

    @classmethod
    def lifted(
        cls,
        audited : dict[str, list[Advisory]],
        current : str,
        latest  : str,
        name    : str,
        newest  : str,
        window  : timedelta
    ) -> Self:
        """
        Lifts `name` to the newest stable release past the window, bounded
        by `newest` from Bun's age-limited report. Lists newer releases
        still inside the window up to `latest` from the unrestricted report.
        Where `bun info` gives no time, only a change in Bun's reported
        latest identifies a release the window holds back.
        """
        published = from_json(
            check_output(
                ["bun", "info", name, "time", "--json"],
                cwd  = cls.folder,
                text = True
            )
        ) or {}
        floor = Version(current)
        limit = Version(newest)
        try:
            ceiling = max(limit, Version(latest))
        except InvalidVersion:
            ceiling = limit
        if ceiling > limit:
            published.setdefault(latest, None)

        available = None
        waiting   = []
        for version, stamp in published.items():
            try:
                parsed = Version(version)
            except InvalidVersion:
                continue
            if parsed.is_prerelease or not floor < parsed <= ceiling:
                continue
            if not stamp and (version != latest or parsed <= limit):
                continue
            pin = Lift(
                current  = current,
                home     = str(cls.folder / "package.json"),
                name     = name,
                newest   = version,
                released = datetime.fromisoformat(stamp) if stamp else None
            )
            if held := Waiting.for_pin(pin, window):
                waiting.append(held)
            elif parsed <= limit:
                available, floor = pin, parsed

        if available is None:
            return cls(lifts=(), waiting=tuple(waiting))

        clears = tuple(
            advisory.id
            for advisory in audited.get(name, [])
            if not advisory.affects(available.newest)
        )
        return cls(
            lifts   = (available.model_copy(update={"clears": clears}),),
            waiting = tuple(
                held for held in waiting if Version(held.pin.newest) > floor
            )
        )

    @classmethod
    def outdated(cls, seconds: int) -> dict[tuple[str, str], str]:
        """
        Reads the latest release `bun outdated` names for each package and
        current version, keeping the ` *` Bun adds where the window holds
        the true latest back. Both workspaces can name the same pin. A table
        with no readable row raises an error.
        """
        drawn = Text.from_ansi(
            check_output(
                [
                    "bun", "outdated",
                    "--filter=tidemark", "--filter=@tidemark/site-tests",
                    f"--minimum-release-age={seconds}"
                ],
                cwd  = cls.folder,
                text = True
            )
        ).plain.splitlines()
        tabled = [
            [cell.strip() for cell in line.replace("│", "|").split("|")[1:-1]]
            for line in drawn
            if line.startswith(("|", "│"))
        ]
        rows = {
            (cells[0].partition(" ")[0], cells[1]): cells[3]
            for cells in tabled
            if cells[0] != "Package" and set(cells[0]) != {"-"}
        }
        if not rows and any(line.strip() for line in drawn[1:]):
            raise ValueError("`bun outdated` drew a table with no row to read")
        return rows

    @classmethod
    def read(cls) -> Self:
        """
        Reads Bun's age-limited report and, where a star hides the latest
        release, finds that bound by asking Bun again at zero seconds.
        """
        seconds = cls.window()
        window  = timedelta(seconds=seconds)
        rows    = cls.outdated(seconds)
        newest  = {key: value.removesuffix(" *") for key, value in rows.items()}
        latest  = cls.outdated(0) if newest != rows else {}
        for key in latest:
            newest.setdefault(key, key[1])

        audited = Advisory.audited(cls.folder)
        reports = concurrently(
            items = newest,
            work  = lambda key: cls.lifted(
                audited = audited,
                current = key[1],
                latest  = latest.get(key, newest[key]),
                name    = key[0],
                newest  = newest[key],
                window  = window
            )
        )
        return cls(
            lifts   = tuple(*report.lifts for report in reports),
            waiting = tuple(*report.waiting for report in reports)
        )

    @classmethod
    def window(cls, root: Path = Path()) -> int:
        """
        Reads the seconds the `.mise/config.toml` under `root` holds
        a release back for, which its `BUN_RELEASE_AGE` sets for Bun's
        `--minimum-release-age`.
        """
        return int(
            parse(
                (root / ".mise/config.toml").read_text(
                    encoding = "utf-8"
                )
            )["env"]["BUN_RELEASE_AGE"]
        )

    def write(self, root: Path):
        """
        Writes each latest release into `docs/package.json` as an exact
        pin, in its `catalog` where the catalog holds the package, and into
        the `overrides` entry holding the same package where one does, then
        refreshes `docs/bun.lock` through `bun update`, which moves each
        package the lockfile resolves beneath the pins to the newest release
        its declared range admits. A lift holding no site pin writes neither
        file.
        """
        if not self.lifts:
            return

        path     = root / self.folder / "package.json"
        manifest = from_json(path.read_text(encoding="utf-8"))
        for lift in self.lifts:
            group = "catalog" if lift.name in manifest["catalog"] else "devDependencies"
            if lift.name not in manifest[group]:
                raise ValueError(f"{path} holds no pin of {lift.name} to lift")
            manifest[group][lift.name] = lift.newest
            if lift.name in manifest.get("overrides", {}):
                manifest["overrides"][lift.name] = lift.newest
        path.write_text(f"{dumps(manifest, indent=4)}\n", encoding="utf-8")
        run(
            [
                "bun", "update", "--ignore-scripts", "--lockfile-only",
                f"--minimum-release-age={self.window(root)}"
            ],
            check = True,
            cwd   = root / self.folder
        )


class Tools(Manager):
    """
    The tools `.mise/config.toml` pins and the mise release it sets as
    `min_version`, which the provisioning action installs on every CI row,
    read through `mise outdated --bump --json`, which names the newest
    release of each past the version the file pins, and dated through
    `mise ls-remote --json`. Lifting `uv` moves `required-version` in
    `pyproject.toml` with it, which `repo:audit` holds to the same release.
    """

    command : ClassVar[str] = "mise"
    floor   : ClassVar[str] = "aqua:jdx/mise"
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

    @classmethod
    def outdated(cls, floor: str, *, unrestricted: bool = False) -> dict[str, dict]:
        """
        Reads mise's reports for the checkout's tools and for mise itself at
        `floor`. The unrestricted reports set the window to zero for those
        two commands alone.
        """
        env     = environ | {"MISE_MINIMUM_RELEASE_AGE": "0d"} if unrestricted else None
        reports = {}
        for scope in ("--no-global", f"{cls.floor}@{floor}"):
            reports |= from_json(
                check_output(
                    ["mise", "outdated", "--bump", "--json", scope],
                    env  = env,
                    text = True
                )
            )
        return reports

    @classmethod
    def read(cls) -> Self:
        """
        Keeps each lift mise reports under the configured window and dates
        each distinct bump it reports only at zero days, including a tool
        absent from the first report.
        """
        config   = Tree().parsed(cls.home)
        floor    = config["min_version"]
        outdated = cls.outdated(floor)
        eligible = tuple(
            filter(
                None,
                concurrently(sorted(outdated.items()), lambda pair: cls.lifted(*pair))
            )
        )
        if "minimum_release_age" not in config.get("settings", {}) or not (
            days := cls.window(config)
        ):
            return cls(lifts=eligible)

        window = timedelta(days=days)
        recent = [
            (name, entry)
            for name, entry in sorted(cls.outdated(floor, unrestricted=True).items())
            if entry["bump"] != outdated.get(name, {}).get("bump")
        ]
        return cls(
            lifts   = eligible,
            waiting = tuple(
                waiting
                for pin in concurrently(recent, lambda pair: cls.lifted(*pair))
                if pin and (waiting := Waiting.for_pin(pin, window))
            )
        )

    @classmethod
    def window(cls, config: dict | None = None) -> int:
        """
        Reads the days `minimum_release_age` in `.mise/config.toml` holds a
        release back for, which mise applies to every lift it reports.
        """
        settings = (config or Tree().parsed(cls.home))["settings"]
        return int(fullmatch(r"(\d+)d", settings["minimum_release_age"])[1])

    def write(self, root: Path):
        """
        Writes the newest mise as the floor, and locks each other tool at
        its newest release through `mise lock`, which moves the pin in the
        `[tools]` table with its lockfile entry, then the newest `uv` into
        `required-version` as well.
        """
        newest = {lift.name: lift.newest for lift in self.lifts}
        if floor := newest.pop(self.floor, None):
            with edited(root / self.home) as config:
                config["min_version"] = floor
        if newest:
            run(
                [
                    "mise", "lock",
                    *(f"{name}@{version}" for name, version in newest.items())
                ],
                check = True,
                cwd   = root
            )
        if "uv" in newest:
            with edited(root / "pyproject.toml") as manifest:
                manifest["tool"]["uv"]["required-version"] = f"=={newest['uv']}"


class Lifts(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every pin the repository carries behind its newest release, gathered
    from each manager's own report, in the order the managers write.
    """

    managers: ClassVar[tuple[type[Manager], ...]] = (
        Packages, Requirements, Site, Actions, Tools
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

    @property
    def waiting(self) -> Table | None:
        """
        Draws one row per waiting release and pin, even where several
        workspaces share a pin. Leaves the table out where none waits.
        """
        table = Table(
            "Pin",
            "Manager",
            "In",
            "Current",
            "Waiting",
            "Eligible (UTC)",
            box          = MARKDOWN,
            header_style = None,
            show_edge    = False
        )
        for manager in self.found:
            for release in dict.fromkeys(manager.waiting):
                pin = release.pin
                table.add_row(
                    pin.name,
                    manager.command,
                    pin.home,
                    pin.current,
                    pin.newest,
                    (
                        release.eligible.astimezone(UTC)
                               .isoformat()
                               .replace("+00:00", "Z")
                    )
                    if release.eligible else "unknown"
                )
        return table if table.row_count else None

    def attempt(self, held: Lift | None, logs: Path) -> Attempt:
        """
        Tries the lift in a scratch clone of the checkout carrying its
        uncommitted changes and untracked files, holding back each pin
        `holds` names and `held` where it names a lift, then junks the clone
        whether or not its setup raised.

        Inside the clone, the clone's own `lock:lift` writes the lift,
        `.venv` is built again on the interpreter the lift pins, and `mise
        verify` runs, each under the variables `Clone.environment` copies
        and each writing what it prints into a log under `logs`, which the
        junked clone leaves in place.
        """
        label = "whole" if held is None else f"without-{held.name.replace('/', '-')}"
        log   = logs / f"{label}.log"
        holds = sorted(self.holds | ({held.name} if held else set()))

        with Clone.junked("tidemark-lift.") as scratch:
            passed = Clone.checkout(scratch / "repo").ran(
                log,
                [
                    [
                        "mise", "run", "lock:lift", "--", "--write",
                        *(*("--hold", name) for name in holds)
                    ],
                    ["mise", "x", "--", "uv", "venv", "--clear", "--quiet"],
                    ["mise", "run", "repo:verify"]
                ]
            )

        return Attempt(held=held, log=log, passed=passed)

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
        order, then installs the tools the lift pins, re-resolves every
        lockfile through `lock:sync`, and renders each file `docs:render`
        writes or lays out, `package.json` among them. That render keeps the
        pin table in `docs/pages/reproduce/clone.md` current, writing the
        version of each tool the lift moved.
        """
        for manager in self.found:
            manager.write(root)
        for argv in (
            ["mise", "install"],
            ["mise", "run", "lock:sync"],
            ["mise", "run", "docs:render"]
        ):
            run(argv, check=True, cwd=root)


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
