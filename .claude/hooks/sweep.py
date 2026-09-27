"""
Clears the project's scratch under `/tmp`. `advice.toml` routes a `Stop`
payload to this module, `hooks.session` runs it when a session starts,
and the `hooks:sweep` task runs it for one issue under `/cleanup`. `Sweep`
names each entry whose work is finished or has gone idle and removes it in a
detached process, and `Volume` names what to clear once the data volume runs
low on free space.
"""

from collections.abc import Iterable, Iterator
from dataclasses     import dataclass, field
from functools       import cached_property
from heapq           import nlargest
from os              import environ, scandir, utime
from pathlib         import Path
from shutil          import disk_usage, rmtree
from subprocess      import DEVNULL, PIPE, Popen
from sys             import argv, executable
from time            import time

from hooks.paths    import Checkout
from hooks.protocol import Advice, Request, Scratch, Verdict


@dataclass(frozen=True, kw_only=True)
class Sweep:
    """
    The project's scratch, meaning every entry directly under `root` whose
    name opens on `tidemark-`, beside the limits the sweep holds each entry
    to.

    `root` is `/tmp` resolved, since macOS links `/tmp` to `/private/tmp`.
    Where `HOOKS_SCRATCH_DIR` names another directory, as the test suite
    sets it, `root` is that directory instead. An entry whose name ends in
    `.junk` holds work its session has finished with, so the sweep removes
    it at once. Any other entry is removed once it holds no file changed
    within `idle_days`. The sweep a turn runs reads only an entry and what
    sits directly inside it, and the detached process reads the whole of
    each entry it is handed before removing it. An entry a spec under the
    parent-level `docs/unfiled/` names stays whatever its age, since the
    spec cites it as evidence.
    """

    limits  : Scratch     = field(default_factory=lambda: Advice.declared().scratch)
    root    : Path        = field(default_factory=lambda: Sweep.scratch())
    unfiled : Path | None = field(default_factory=lambda: Sweep.specs())

    @cached_property
    def cited(self) -> str:
        """
        Reads every file under `unfiled` into one text, the text `kept`
        searches for the name of an entry a spec cites.
        """
        return "\n".join(
            path.read_text(encoding="utf-8", errors="replace")
            for path in (self.unfiled.rglob("*") if self.unfiled else ())
            if path.is_file()
        )

    @property
    def stale(self) -> list[Path]:
        """
        Lists every entry the sweep removes, meaning each junked entry and
        each entry unchanged for `idle_days`, leaving out one that `kept`
        names a reason for.
        """
        return [
            entry
            for entry in self.entries()
            if (
                entry.name.endswith(".junk")
                or self.changed(entry) > self.limits.idle_seconds
            )
            and not self.kept(entry)
        ]

    def changed(self, entry: Path) -> float:
        """
        Measures how many seconds have passed since `entry`, or anything
        directly inside it, last changed, reading nothing deeper.
        """
        stamps = [entry.lstat().st_mtime]

        if entry.is_dir(follow_symlinks=False):
            stamps += [child.lstat().st_mtime for child in entry.iterdir()]

        return time() - max(stamps)

    def clear(self):
        """
        Removes every stale entry in a detached process that keeps running
        after the hook returns.
        """
        if stale := self.stale:
            Popen(
                [executable, "-m", "hooks.sweep", "--remove", *map(str, stale)],
                start_new_session = True,
                stderr            = DEVNULL,
                stdin             = DEVNULL,
                stdout            = DEVNULL
            )

    def entries(self, issue: str = "") -> list[Path]:
        """
        Lists every entry directly under `root` whose name opens on
        `tidemark-`, or on `tidemark-<issue>-` where `issue` is given,
        leaving out a symbolic link, which the sweep never follows.
        """
        prefix = f"tidemark-{issue}-" if issue else "tidemark-"

        with scandir(self.root) as found:
            return sorted(
                Path(entry.path)
                for entry in found
                if entry.name.startswith(prefix) and not entry.is_symlink()
            )

    def kept(self, entry: Path) -> str:
        """
        Names why the sweep keeps `entry`, meaning `cited` where a spec
        names it with or without the `.junk` ending and `busy` where it
        changed within `busy_minutes`, or returns an empty string where
        nothing keeps it. A junked entry is never busy, since its session
        has finished with it.
        """
        if entry.name.removesuffix(".junk") in self.cited:
            return "cited"
        if entry.name.endswith(".junk"):
            return ""

        return "busy" if self.changed(entry) < self.limits.busy_seconds else ""

    @staticmethod
    def newest(cutoff: float, entry: Path) -> float:
        """
        Reads the modification time of the newest file at or under `entry`,
        stopping at the first one changed after `cutoff`.
        """
        newest = entry.lstat().st_mtime

        if not entry.is_dir(follow_symlinks=False):
            return newest

        for folder, _, names in entry.walk():
            for name in names:
                if (stamp := (folder / name).lstat().st_mtime) > cutoff:
                    return stamp
                newest = max(newest, stamp)

        return newest

    def owned(self, path: Path) -> bool:
        """
        Tells whether `path` names an entry directly under `root` whose name
        opens on `tidemark-`, the only paths the sweep ever changes.
        """
        return path.parent == self.root and path.name.startswith("tidemark-")

    def removed(self, paths: Iterable[Path]):
        """
        Removes each path in `paths` that names an entry directly under
        `root` whose name opens on `tidemark-`, a directory with everything
        beneath it and anything else as a single file. Any other path is
        skipped.
        """
        for path in filter(self.owned, paths):
            if path.is_dir(follow_symlinks=False):
                rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)

    @staticmethod
    def scratch() -> Path:
        """
        Resolves the directory the sweep reads, which is `HOOKS_SCRATCH_DIR`
        where it is set and `/tmp` otherwise.
        """
        return Path(environ.get("HOOKS_SCRATCH_DIR", "/tmp")).resolve()

    def settled(self, paths: Iterable[Path]):
        """
        Removes each entry in `paths` that is junked or holds no file
        changed within `idle_days`, reading every file beneath it. An entry
        that still holds a recent file stays, and its modification time is
        set to that file's, so the next sweep reads it as recent without
        reading every file in it again.
        """
        cutoff = time() - self.limits.idle_seconds

        for path in filter(self.owned, paths):
            if path.name.endswith(".junk"):
                self.removed([path])
            elif (newest := self.newest(cutoff, path)) <= cutoff:
                self.removed([path])
            else:
                utime(path, (newest, newest), follow_symlinks=False)

    @staticmethod
    def specs() -> Path | None:
        """
        Locates the parent-level `docs/unfiled/` beside the worktrees, or
        returns `None` for a checkout with no workspace above it.
        """
        workspace = Checkout().workspace
        return workspace / "docs" / "unfiled" if workspace else None

    def swept(self, issue: str) -> Iterator[str]:
        """
        Removes every entry under `root` named for `issue` whatever its age,
        keeping one that `kept` names a reason for. It yields one line per
        entry naming what became of it.
        """
        for entry in self.entries(issue):
            if not (reason := self.kept(entry)):
                self.removed([entry])
            yield f"{reason or 'clear':<6} {entry}"


@dataclass(frozen=True, kw_only=True)
class Volume:
    """
    The data volume the workspace sits on, which a session is told to
    clear once its free space falls below `floor_gib`. A checkout with no
    workspace above it, such as a clone on a CI runner, is never measured.
    """

    checkout : Checkout = field(default_factory=Checkout)
    sweep    : Sweep    = field(default_factory=Sweep)

    @property
    def builds(self) -> list[Path]:
        """
        Lists each worktree's build folders the `[scratch]` table names,
        which the advisory names without their sizes.
        """
        trees = self.checkout.trees
        return [
            build
            for folder in self.sweep.limits.builds
            for build in (trees.glob(f"*/{folder}/") if trees else ())
        ]

    @property
    def largest(self) -> list[tuple[int, Path]]:
        """
        Measures through one `du` call each scratch entry the sweep keeps,
        leaving out the entries the sweep is already removing.

        Returns:
            The five largest, each beside its size in bytes, largest first.
        """
        stale = set(self.sweep.stale)
        kept  = [str(entry) for entry in self.sweep.entries() if entry not in stale]

        # With no path named, `du` measures the directory it runs in.
        if not kept:
            return []

        listing = Popen(
            ["du", "-sk", *kept],
            encoding = "utf-8",
            stderr   = DEVNULL,
            stdout   = PIPE
        ).communicate()[0]

        return nlargest(
            5,
            (
                (int(size) * 1024, Path(path))
                for size, path in (line.split("\t", 1) for line in listing.splitlines())
            )
        )

    @property
    def low(self) -> bool:
        """
        Tells whether the volume holding the workspace has less free space
        than `floor_gib`.
        """
        workspace = self.checkout.workspace
        floor     = self.sweep.limits.floor_bytes

        return workspace is not None and disk_usage(workspace).free < floor

    @property
    def verdict(self) -> Verdict:
        """
        Builds the disk advisory where the volume runs low, naming the
        largest scratch entries beside their sizes and each worktree's build
        folders, or an empty verdict otherwise.
        """
        if not self.low:
            return Verdict()

        named = ", ".join(
            f"`{path}` at {size / 2**30:.1f} GiB" for size, path in self.largest
        )
        builds = ", ".join(f"`{path}`" for path in self.builds)
        said   = [
            *([f"The largest scratch entries are {named}."] if named else []),
            *([f"The worktrees hold the build folders {builds}."] if builds else [])
        ]

        return Verdict(advice=("disk",), details={"disk": " ".join(said)})


def main():
    """
    Removes or keeps each path named after `--remove`, as the detached
    process `Sweep.clear` starts does. Given one issue instead, it clears
    that issue's scratch and prints one line per entry, as the `hooks:sweep`
    task does.
    """
    match argv[1:]:
        case ["--remove", *paths]: Sweep().settled(map(Path, paths))
        case [issue]:
            for line in Sweep().swept(issue):
                print(line)
        case _:
            raise SystemExit("Name one issue, such as `mise run hooks:sweep -- 47`.")


def run(request: Request) -> Verdict:
    """
    Removes the stale scratch in a detached process when a turn ends, and
    adds nothing to the reply.
    """
    Sweep().clear()
    return Verdict()


if __name__ == "__main__":
    main()
