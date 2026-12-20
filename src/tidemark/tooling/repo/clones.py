"""
Holds `Clone`, a scratch clone of the repository the steps of a task run
inside, sharing the checkout's objects and caches, which `lock:lift` tries
a lift in and `site:replay` replays a release or the working tree in, beside
the environment `gha:roll` runs its checks in the checkout under.
"""

from collections.abc import Iterable, Iterator, Mapping, Sequence
from contextlib      import contextmanager
from os              import environ, pathsep
from pathlib         import Path
from pydantic        import BaseModel
from shutil          import copy2, rmtree
from subprocess      import check_output, run
from sysconfig       import get_path
from tempfile        import gettempdir, mkdtemp
from typing          import ClassVar, Self

from tidemark.sources.storage.atomic import published


class Clone(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A clone of the checkout the task runs in, at `path`, whose steps run
    under the task's environment with the clone's config trusted and with
    nothing inherited that would start them in the checkout's `.venv`.
    """

    uv_run: ClassVar[frozenset[str]] = frozenset(
        {"UV", "UV_RUN_RECURSION_DEPTH", "VIRTUAL_ENV"}
    )
    """
    The variables `uv run` sets for the task it starts in the checkout's
    `.venv`, beside the folder of that environment's scripts it puts first
    on `PATH`, which a step inside the clone runs without.
    """

    path: Path
    """
    The clone's working tree.
    """

    @property
    def environment(self) -> dict[str, str]:
        """
        Copies the task's environment for a step inside the clone, trusting
        the clone's config and reading none above it, since a clone under
        the checkout's `.cache/` would otherwise take the checkout's tasks
        beside its own, without each variable `uv_run` names and without
        the folder of the running environment's scripts on `PATH`. A nested
        mise keeps every folder ahead of its own on `PATH` in front of the
        clone's `.mise/bin`, and it reads `__MISE_DIFF`, which stays with
        every other variable mise set, to take back what it set for the
        checkout before it sets what the clone's config declares.
        """
        scripts = get_path("scripts")

        return {
            key: value for key, value in environ.items() if key not in self.uv_run
        } | {
            "MISE_CEILING_PATHS"        : str(self.path.parent),
            "MISE_TRUSTED_CONFIG_PATHS" : str(self.path),
            "PATH": pathsep.join(
                folder for folder in environ["PATH"].split(pathsep) if folder != scripts
            )
        }

    @property
    def head(self) -> str:
        """
        Reads the commit the clone's working tree holds.
        """
        return check_output(
            ["git", "-C", str(self.path), "rev-parse", "HEAD"],
            text = True
        ).strip()

    @classmethod
    def at(cls, commit: str, path: Path) -> Self:
        """
        Clones the checkout into `path`, sharing its objects, at `commit`,
        which the checkout already holds, or reads the clone `path` already
        holds, which stays at the commit it holds.
        """
        if not path.is_dir():
            run(["git", "clone", "--quiet", "--shared", ".", str(path)], check=True)
            run(
                ["git", "-C", str(path), "checkout", "--quiet", "--detach", commit],
                check = True
            )

        return cls(path=path)

    @classmethod
    @published()
    def checkout(cls, path: Path) -> Self:
        """
        Clones the checkout into `path`, sharing its objects, or brings the
        clone `path` already holds back to the commit the checkout heads,
        dropping every change and untracked file laid over it before while
        keeping each file `.gitignore` leaves out, then lays the checkout's
        uncommitted changes and untracked files over the clone, so the clone
        holds the tree as it stands.
        """
        if path.is_dir():
            for step in (
                ["fetch", "--quiet", "origin", "HEAD"],
                ["reset", "--quiet", "--hard", "FETCH_HEAD"],
                ["clean", "--quiet", "-d", "--force"]
            ):
                run(["git", "-C", str(path), *step], check=True)
        else:
            run(["git", "clone", "--quiet", "--shared", ".", str(path)], check=True)

        if changes := check_output(["git", "diff", "--binary", "HEAD"]):
            run(["git", "-C", str(path), "apply"], check=True, input=changes)

        for untracked in check_output(
            ["git", "ls-files", "--exclude-standard", "--others", "-z"],
            text = True
        ).split("\0")[:-1]:
            (path / untracked).parent.mkdir(exist_ok=True, parents=True)
            copy2(untracked, path / untracked)

        return cls(path=path)

    def install(self, *steps: Sequence[str]):
        """
        Installs the clone's own toolchain and locked packages under
        `environment`, each tool taking what its cache holds and downloading
        what the clone's lockfiles pin beyond it, then runs each of `steps`
        there in turn.
        """
        for step in (
            ["mise", "install", "--quiet"],
            ["mise", "x", "--", "uv", "sync", "--quiet"],
            *steps
        ):
            run(step, check=True, cwd=self.path, env=self.environment)

    @staticmethod
    @contextmanager
    def junked(prefix: str) -> Iterator[Path]:
        """
        Makes a scratch directory opening on `prefix` under `scratch`, and
        renames it to end in `.junk` once the block ends, whether or not the
        block raises.
        """
        scratch = Path(mkdtemp(dir=Clone.scratch(), prefix=prefix))

        try:
            yield scratch
        finally:
            scratch.rename(f"{scratch}.junk")

    def ran(self, log: Path, steps: Iterable[Sequence[str]]) -> bool:
        """
        Runs each of `steps` inside the clone under `environment`, in turn,
        writing what each prints into `log`, and stops at the first that
        fails.

        Returns:
            Whether every step passed.
        """
        log.parent.mkdir(exist_ok=True, parents=True)

        with log.open("w", encoding="utf-8") as output:
            return all(
                run(
                    list(step),
                    cwd    = self.path,
                    env    = self.environment,
                    stderr = output,
                    stdout = output
                ).returncode == 0
                for step in steps
            )

    @staticmethod
    def scratch() -> Path:
        """
        Resolves the directory scratch clones sit under, reading
        `TIDEMARK_SCRATCH_DIR` where it is set and the system temporary
        directory otherwise.
        """
        return Path(environ.get("TIDEMARK_SCRATCH_DIR", gettempdir())).resolve()

    def shared(self, caches: Mapping[str, Path]):
        """
        Links each folder `caches` names under the clone's `.cache/` to the
        checkout's folder it pairs with, so a step inside the clone reads
        and fills the checkout's own, such as the packages `bun` keeps or
        the files a seed downloads, creating each checkout folder where
        it is missing. A folder the clone already holds in place of a link
        moves to the checkout's place where that is missing, and is removed
        otherwise.
        """
        (self.path / ".cache").mkdir(exist_ok=True)

        for cache, kept in caches.items():
            if (linked := self.path / ".cache" / cache).is_symlink():
                continue

            kept.parent.mkdir(exist_ok=True, parents=True)

            if linked.is_dir() and not kept.exists():
                linked.replace(kept)
            elif linked.is_dir():
                rmtree(linked)

            kept.mkdir(exist_ok=True)
            linked.symlink_to(kept, target_is_directory=True)

    @classmethod
    def tagged(cls, path: Path, tag: str) -> Self:
        """
        Clones the checkout into `path` at the commit `tag` names, fetching
        the tag from `origin` first, as `at` clones it, or reads the clone
        `path` already holds, which stays at that commit.
        """
        if not path.is_dir():
            run(
                ["git", "fetch", "--quiet", "origin", "tag", tag, "--no-tags"],
                check = True
            )

        return cls.at(tag, path)
