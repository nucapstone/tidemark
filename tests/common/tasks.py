"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture returns,
which imports a task script under the worktree root as a module, beside
`ManifestWriter`, the type of the writer the `manifest` fixture returns,
which puts the TOML text it is given into a scratch `pyproject.toml`, and
`Placer`, the type of the function the `placed` fixture returns, which
writes a stand-in for each command it names ahead of the real one on the
path.
"""

from collections.abc import Callable
from types           import ModuleType

type ManifestWriter = Callable[[str], int]
type Placer         = Callable[..., None]
type TaskLoader     = Callable[[str], ModuleType]
