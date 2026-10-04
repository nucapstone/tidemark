"""
Holds `TaskLoader`, the type of the loader the `load_task` fixture returns,
which imports a task script under the worktree root as a module.
"""

from collections.abc import Callable
from types           import ModuleType

type TaskLoader = Callable[[str], ModuleType]
