"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture returns,
which imports a task script under the worktree root as a module, beside
`Compiler`, the type of the function the `compiled` fixture returns, which
registers the lockfile `uv pip compile` answers with, `Header`, the type
of the function the `headed` fixture returns, which registers the commit
`main` heads after each fetch of it, `Drafter`, the type of the function the
`drafted` fixture returns, which registers one read of the open milestones
and the releases carrying `0.4.0`, `Lister`, the type of the functions the
`listed` and the `milestoned` fixtures return, which register the pages
`gh` answers a GitHub listing's read with, `ManifestWriter`, the type of
the writer the `manifest` fixture returns, which puts the TOML text it is
given into a scratch `pyproject.toml`, `Pinner`, the type of the function
the `pinning` fixture returns, which pins the files a commit's `packs.json`
names and keeps them in the release cache, `Placer`, the type of the
function the `placed` fixture returns, which writes a stand-in for each
command it names ahead of the real one on the path and returns the folder
holding them, `Siter`, the type of the function the `sited` fixture returns,
which registers the runs of `🌊 Pages` keeping the site, and `TreeWriter`,
the type of the writer the `tree` fixture returns, which puts the text it is
given at a path under a scratch checkout, beside `transcribed`, which writes
the commands a task ran the way a snapshot of them reads, `IDENTITY`, the
options a commit in a scratch repository gives `git`, and `Repository`, the
scratch repository the `repository` fixture lays out.
"""

from collections.abc import Callable, Iterable, Mapping
from dataclasses     import dataclass
from json            import dumps, loads
from os              import utime
from pathlib         import Path
from shlex           import join
from subprocess      import check_output
from types           import ModuleType

from tidemark.sources.storage.releases import Packs

type Compiler       = Callable[..., None]
type Drafter        = Callable[..., None]
type Header         = Callable[..., None]
type Lister         = Callable[..., None]
type ManifestWriter = Callable[[str], int]
type Pinner         = Callable[..., Packs]
type Placer         = Callable[..., Path]
type Siter          = Callable[..., None]
type TaskLoader     = Callable[[str], ModuleType]
type TreeWriter     = Callable[[str, str], Path]
# `HEAD` is the commit a case gives `main`'s head where it names none of its own.
HEAD     = "4f2a9c0d"
IDENTITY = (
    "-c", "commit.gpgsign=false", "-c",
    "user.email=tests@tidemark.fyi", "-c", "user.name=Tidemark"
)


def transcribed(calls: Iterable[list[str]], bodies: Iterable[str] = ()) -> str:
    """
    Writes each command a task ran as one shell line, in the order run, with
    the JSON body each command reading `--input -` sent written beneath it,
    taken in turn from `bodies`.
    """
    sent = iter(bodies)
    return "".join(
        f"{join(command)}\n"
        + (f"  {dumps(loads(next(sent)))}\n" if "--input" in command else "")
        for command in calls
    )


@dataclass(frozen=True)
class Repository:
    """
    A scratch git repository at `root` ignoring `.cache/` as the project
    does, so what a task records there stays out of its tree.
    """

    root: Path

    def committed(self, files: Mapping[str, str | None]) -> str:
        """
        Writes `files` through `written` and commits every change.

        Returns:
            The commit's hash.
        """
        self.written(files)
        self.git("add", "--all")
        self.git(*IDENTITY, "commit", "--allow-empty", "--message", "change", "--quiet")

        return self.git("rev-parse", "HEAD")

    def git(self, *args: str) -> str:
        """
        Runs `git` in the repository.

        Returns:
            What `git` prints, stripped.
        """
        return check_output(["git", *args], cwd=self.root, text=True).strip()

    def rewritten(self, files: Mapping[str, str]):
        """
        Writes `files` over tracked files of the same size, as an edit made
        in the second git last wrote the index. Git checks an entry whose
        stat matches against the file's content only while the index file is
        no newer than the entry.

        Sets `core.trustCtime` to `false`, leaving the modification time,
        the size, the inode, and the owner as the fields git compares.
        Each file takes a whole-second time in September 2001 before `git
        update-index --refresh` caches it and again after the edit, which
        writes the file in place, and the index file then takes the same
        time. That time is older than any index the test writes.
        """
        cached = (10**9, 10**9)
        self.git("config", "core.trustCtime", "false")
        paths = [self.root / name for name in files]
        for path in paths:
            utime(path, cached)
        self.git("update-index", "--refresh")
        self.written(files)
        for path in [*paths, self.root / ".git/index"]:
            utime(path, cached)

    def written(self, files: Mapping[str, str | None]):
        """
        Writes the text each path in `files` maps to under `root`, removing
        the file at each path mapped to `None`.
        """
        for name, text in files.items():
            path = self.root / name
            if text is None:
                path.unlink()
            else:
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text(text, encoding="utf-8")
