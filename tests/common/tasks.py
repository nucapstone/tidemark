"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture
returns, which imports a task script under the worktree root as a module,
beside `Lister`, the type of the function the `listed` fixture returns,
which registers the pages `gh` answers a GitHub listing's read with, and
`ManifestWriter`, the type of the writer the `manifest` fixture returns,
which puts the TOML text it is given into a scratch `pyproject.toml`.
"""

from collections.abc import Callable
from types           import ModuleType

type Lister         = Callable[..., None]
type ManifestWriter = Callable[[str], int]
type TaskLoader     = Callable[[str], ModuleType]
