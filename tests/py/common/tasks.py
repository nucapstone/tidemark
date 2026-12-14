"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture returns,
which imports a task script under the worktree root as a module, beside
`Compiler`, the type of the function the `compiled` fixture returns, which
registers the lockfile `uv pip compile` answers with, `Header`, the type
of the function the `headed` fixture returns, which registers the commit
`main` heads after each fetch of it, `Drafter`, the type of the function the
`drafted` fixture returns, which registers one read of the open milestones
and the releases carrying one tag, `Lister`, the type of the functions the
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
the type of the writer the `tree` fixture returns, which puts the text it
is given at a path under a scratch checkout, beside `transcribed`, which
writes the commands a task ran the way a snapshot of them reads, `IDENTITY`,
the options a commit in a scratch repository gives `git`, and `MISE`, the
settings a scratch `.mise/config.toml` holds so mise compares the contents
of a task's `sources`.
"""

from collections.abc import Callable, Iterable
from json            import dumps, loads
from pathlib         import Path
from shlex           import join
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
MISE = "[settings.task]\nsource_freshness_hash_contents = true\n"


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
