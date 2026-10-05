"""
Defines the fixtures the task tests share, meaning `load_task`, which
imports a task script as a module, and `placed`, which puts a stand-in for a
command a bash task runs ahead of the real one on the path.
"""

from common.tasks   import Placer, TaskLoader
from importlib.util import module_from_spec, spec_from_file_location
from os             import pathsep
from pathlib        import Path
from pytest         import Config, MonkeyPatch, fixture
from types          import ModuleType


@fixture(scope="session")
def load_task(pytestconfig: Config) -> TaskLoader:
    """
    Imports a task script as a module, so a test calls that script's checks
    directly.

    Returns:
        A loader taking a path under the worktree root.
    """
    def load(path: str) -> ModuleType:
        """
        Imports the script at `path` under the worktree root as a module
        named for its file stem.
        """
        spec   = spec_from_file_location(Path(path).stem, pytestconfig.rootpath / path)
        module = module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    return load


@fixture
def placed(monkeypatch: MonkeyPatch, tmp_path: Path) -> Placer:
    """
    Puts `tmp_path` first on the path, so a command a bash task runs reaches
    a stand-in written there ahead of the real one.

    Returns:
        A function writing the shell script it is given, under `/bin/sh`, as
        an executable stand-in for each command it names.
    """
    monkeypatch.setenv("PATH", str(tmp_path), prepend=pathsep)

    def place(script: str, *names: str):
        """
        Writes `script` as the stand-in for each of `names`.
        """
        for name in names:
            stand_in = tmp_path / name
            stand_in.write_text(f"#!/bin/sh\n{script}", encoding="utf-8")
            stand_in.chmod(0o755)

    return place
