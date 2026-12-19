"""
Holds what the repository and task test modules share, meaning the
repository root, the `.mise/config.toml` under it read once, and the
`Command` record that runs a task or a check it declares the way mise runs
it.
"""

from dataclasses import dataclass
from os          import environ
from pathlib     import Path
from shlex       import split
from subprocess  import CompletedProcess, run as spawn
from tomllib     import loads
from typing      import Self

ROOT = Path(__file__).resolve().parents[3]
MISE = loads((ROOT / ".mise" / "config.toml").read_text(encoding="utf-8"))


@dataclass(frozen=True)
class Command:
    """
    The body of one task or doctor check in `.mise/config.toml`, which runs
    through the interpreter a shebang on its first line names, and otherwise
    through `sh -o errexit -c`, the shell mise runs a check through.
    """

    run: str

    @property
    def interpreter(self) -> list[str]:
        """
        Reads the words that start the body off its shebang, followed by
        `-c`, and falls back on `sh -o errexit -c` where it opens on none.
        """
        if self.shebang is None:
            return ["sh", "-o", "errexit", "-c"]
        return [*split(self.shebang), "-c"]

    @property
    def shebang(self) -> str | None:
        """
        Reads the interpreter line the body opens on without its `#!`, or
        nothing where the body opens on no shebang.
        """
        first = self.run.partition("\n")[0]
        return first.removeprefix("#!") if first.startswith("#!") else None

    @classmethod
    def checks(cls) -> dict[str, Self]:
        """
        Reads every doctor check `.mise/config.toml` declares, keyed by
        its name.
        """
        return {name: cls(
            check["run"]
        ) for name, check in MISE["doctor"]["checks"].items()}

    def ran(self, cwd: Path) -> CompletedProcess:
        """
        Runs the body from `cwd`, with `MISE_PROJECT_ROOT` naming that
        directory the way mise names it.
        """
        return spawn(
            [*self.interpreter, self.run],
            capture_output = True,
            cwd            = cwd,
            env            = environ | {"MISE_PROJECT_ROOT": str(cwd)},
            text           = True
        )

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads the task file at `path`, whose shebang names the interpreter
        that runs it.
        """
        return cls(path.read_text(encoding="utf-8"))

    @classmethod
    def tasks(cls) -> dict[str, Self]:
        """
        Reads every inline task `.mise/config.toml` declares, keyed by its
        name.
        """
        return {name: cls(task["run"]) for name, task in MISE["tasks"].items()}
