"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture returns,
which imports a task script under the worktree root as a module, beside
`Compiler`, the type of the function the `compiled` fixture returns, which
registers the lockfile `uv pip compile` answers with, `Lister`, the type of
the function the `listed` fixture returns, which registers the pages `gh`
answers a GitHub listing's read with, `ManifestWriter`, the type of the
writer the `manifest` fixture returns, which puts the TOML text it is given
into a scratch `pyproject.toml`, and `Placer`, the type of the function the
`placed` fixture returns, which writes a stand-in for each command it names
ahead of the real one on the path and returns the folder holding them, and
`TreeWriter`, the type of the writer the `tree` fixture returns, which puts
the text it is given at a path under a scratch checkout.
"""

from collections.abc import Callable
from pathlib         import Path
from types           import ModuleType

type Compiler       = Callable[..., None]
type Lister         = Callable[..., None]
type ManifestWriter = Callable[[str], int]
type Placer         = Callable[..., Path]
type TaskLoader     = Callable[[str], ModuleType]
type TreeWriter     = Callable[[str, str], Path]
