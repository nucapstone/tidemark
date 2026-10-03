"""
Holds the input and output the GitHub tasks run beyond their own
logic, meaning `GhCall`, one command for the `gh` the machine carries,
`EnvironmentFile`, the files the runner names for a workflow step to
append its outputs and its summary to, and `Manifest`, the checkout's
`pyproject.toml`. It runs on the standard library alone, since `gha:cut`
and `gha:prune` import it on the runner's own `python3`, and it carries
no execute bit, so mise lists no task for it. A task beside it imports
it from its own directory, and a task elsewhere reaches it through the
project's editable install, whose `dev-mode-dirs` put this directory on the
environment's path.
"""

from collections.abc import Iterable
from contextlib      import AbstractContextManager, nullcontext
from dataclasses     import dataclass
from enum            import StrEnum
from json            import dumps, loads
from os              import environ
from pathlib         import Path
from subprocess      import CompletedProcess, check_output, run
from tomllib         import loads as from_toml
from typing          import Any, ClassVar, IO, Self


class EnvironmentFile(StrEnum):
    """
    A file the runner names in an environment variable for a workflow step
    to append to, where each member's value is that variable.
    """

    OUTPUT  = "GITHUB_OUTPUT"
    SUMMARY = "GITHUB_STEP_SUMMARY"

    def opened(self) -> AbstractContextManager[IO[str] | None]:
        """
        Opens the file the variable names for appending, or stands in for
        stdout where the variable is unset or empty, since `print` writes to
        stdout when handed `None`.
        """
        path = environ.get(self)
        return open(path, "a", encoding="utf-8") if path else nullcontext()

    def write(self, outputs: Iterable[tuple[str, str]]):
        """
        Appends each of `outputs`, a name beside its value, as a
        `name=value` line in the order given, the form the runner reads
        a step output in, or prints the lines where the variable is unset
        or empty.

        Raises:
            ValueError: Where a value holds a line break, which the runner
                        would read as the start of another output.
        """
        pairs = list(outputs)
        if spanning := [name for name, value in pairs if "\n" in value]:
            raise ValueError(f"the {spanning[0]} output spans more than one line")

        with self.opened() as file:
            for name, value in pairs:
                print(f"{name}={value}", file=file)


@dataclass(frozen=True)
class GhCall:
    """
    One command for `gh`, holding its arguments and the JSON body every
    run of it sends on stdin, if any. The command acts on the repository
    `gh` resolves, which is the one `GH_REPO` names when it is set and the
    working tree's otherwise.
    """

    repository: ClassVar[str] = "repos/{owner}/{repo}"
    """
    The path of the repository under GitHub's REST API, which `gh` fills in
    with the repository it resolves.
    """

    arguments : tuple[str, ...]
    body      : dict | None = None

    @property
    def argv(self) -> list[str]:
        """
        Spells the command out, asking `gh` to read the body from stdin
        wherever the call carries one.
        """
        return [
            "gh",
            *self.arguments,
            *(["--input", "-"] if self.stdin is not None else [])
        ]

    @property
    def stdin(self) -> str | None:
        """
        Writes the body as the JSON each run sends `gh` on stdin, or nothing
        where the call carries no body.
        """
        return dumps(self.body) if self.body is not None else None

    @classmethod
    def api(
        cls,
        path   : str,
        *flags : str,
        body   : dict | None = None,
        method : str | None  = None
    ) -> Self:
        """
        Builds a call to GitHub's REST API at `path` under the repository,
        or at the repository itself where `path` is empty, sent with the
        HTTP `method` where one is given and the one `gh` picks otherwise,
        with `flags` following the address and `body` sent on stdin.
        """
        return cls.of(
            "api",
            f"{cls.repository}/{path}".removesuffix("/"),
            *["--method", method] if method else [],
            *flags,
            body = body
        )

    def attempt(self) -> CompletedProcess[str]:
        """
        Runs the command, capturing both streams as text, and returns the
        finished process whatever status it exits with.
        """
        return run(self.argv, capture_output=True, encoding="utf-8", input=self.stdin)

    def call(self):
        """
        Runs the command with its output reaching the terminal, raising on a
        nonzero status.
        """
        run(self.argv, check=True, encoding="utf-8", input=self.stdin)

    def lines(self) -> list[str]:
        """
        Runs the command and splits its stdout into lines.
        """
        return self.output().splitlines()

    @classmethod
    def of(cls, *arguments: str, body: dict | None = None) -> Self:
        """
        Builds the command from `arguments` and the `body` it sends.
        """
        return cls(arguments, body)

    def output(self) -> str:
        """
        Runs the command and raises on a nonzero status.

        Returns:
            Its stdout as text, with the surrounding whitespace removed.
        """
        return check_output(self.argv, encoding="utf-8", input=self.stdin).strip()

    def read(self) -> Any:
        """
        Runs the command and parses its stdout as JSON.
        """
        return loads(self.output())


@dataclass(frozen=True)
class Manifest:
    """
    The `pyproject.toml` in the working directory, as the tasks that run
    without the `tidemark` package read it.
    """

    table: dict

    @property
    def precision(self) -> int:
        """
        Reads how many decimals coverage.py reports a total to, from
        `[tool.coverage.report]`.
        """
        return self.table["tool"]["coverage"]["report"]["precision"]

    @property
    def version(self) -> str:
        """
        Reads the version `[project]` declares.
        """
        return self.table["project"]["version"]

    @classmethod
    def read(cls) -> Self:
        """
        Parses `pyproject.toml` in the working directory.
        """
        return cls(from_toml(Path("pyproject.toml").read_text(encoding="utf-8")))
