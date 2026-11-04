"""
Holds the records the repository audit reads and reports, meaning each
`Finding` a check makes and each `Parity` a check compares, beside a
workflow's `Job`, a `Task` the checkout declares, the label `Registry` with
its `Label` rows, and the `Citation` with its `Author` rows, each validated
from the file or the listing declaring it.
"""

from collections.abc import Iterator, Mapping
from more_itertools  import always_iterable
from pathlib         import Path
from pydantic        import BaseModel, BeforeValidator, Field, StringConstraints
from pydantic_core   import from_json
from re              import search
from subprocess      import check_output
from tomllib         import loads
from typing          import Annotated, ClassVar, Literal, Self
from yaml            import safe_load

from tidemark.identity.schemas import DIGITS
from tidemark.repo.tree        import Tree


class Author(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One author as `CITATION.cff` names them, by their given and family
    names beside the GitHub login the citation keeps as their alias and the
    LinkedIn profile it keeps as their website where they give one.
    """

    family: str = Field(alias="family-names")
    """
    The author's family name.
    """

    given: str = Field(alias="given-names")
    """
    The author's given name.
    """

    linkedin: str | None = Field(
        None,
        alias   = "website",
        pattern = r"^https://www\.linkedin\.com/in/[\w-]+/$"
    )
    """
    The address of the author's LinkedIn profile, which the citation's
    `website` field holds for an author who gives one.
    """

    login: str = Field(alias="alias")
    """
    The author's GitHub login, the one `.github/CODEOWNERS` lists them by.
    """

    @property
    def listed(self) -> dict[str, str]:
        """
        Lists the author the way the site reads them, by their given name,
        their GitHub login, and their name in full beside the address of
        their GitHub profile, and of their LinkedIn profile where they give
        one.
        """
        return self.model_dump(
            exclude_none = True,
            include      = {"given", "linkedin", "login"}
        ) | {
            "name"    : self.name,
            "profile" : self.profile
        }

    @property
    def name(self) -> str:
        """
        Writes the author's name the way `[project].authors` writes it, the
        given name first.
        """
        return f"{self.given} {self.family}"

    @property
    def profile(self) -> str:
        """
        Writes the address of the author's GitHub profile.
        """
        return f"https://github.com/{self.login}"


class Finding(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One thing a check found wrong with the checkout, or one warning it
    passes on, located at a file and a line where the check can name them.
    """

    message: str
    """
    What is wrong, in a sentence a reader acts on.
    """

    file: Path | None = None
    """
    The file the finding sits in, where one does.
    """

    level: Literal["error", "warning"] = "error"
    """
    Whether the finding fails the audit or is passed on for a reader alone.
    """

    line: int | None = None
    """
    The line of `file` the finding sits at, counted from one, where the
    check can name it.
    """

    @property
    def annotation(self) -> str:
        """
        Writes the finding as the GitHub Actions annotation the runner shows
        on the file and the line it names.
        """
        placed = self.model_dump(exclude_none=True, include={"file", "line"})
        place  = ",".join(f"{key}={value}" for key, value in placed.items())
        return f"::{' '.join(filter(None, [self.level, place]))}::{self.message}"


class Job(BaseModel, extra="ignore", frozen=True):
    """
    One job of a workflow, holding the name GitHub displays, the ids of
    the jobs it waits for, the variables it sets, the runner it names, the
    minutes GitHub lets it run, the strategy its matrix sits under, and its
    workflow steps, any of which a job may leave unset.

    GitHub writes `needs` as one id or as a list of them and this model
    normalizes both to a list, which the gate check compares against the
    other jobs of the workflow, as it compares `name` against the checks the
    main-branch ruleset requires. Every other key a job carries is dropped
    in the parse.
    """

    # `timeout` takes the 360 minutes GitHub allows a job setting no `timeout-minutes`
    env      : frozendict[str, str] = frozendict()
    name     : str | None           = None
    needs    : Annotated[list[str], BeforeValidator(always_iterable)] = []
    runs_on  : str | None = Field(default=None, validation_alias="runs-on")
    steps    : list[dict] = []
    strategy : frozendict = frozendict()
    timeout  : int        = Field(default=360, validation_alias="timeout-minutes")

    @property
    def image(self) -> str | None:
        """
        Reads the runner image the job names, alone or as the image an
        expression falls back on past its last `||`, or nothing for a job
        calling a reusable workflow, which names no runner.
        """
        if self.runs_on is None:
            return None

        # Captures the quoted image the `||` fallback names, as in || 'ubuntu-26.04' }}
        fallback = search(r"\|\|\s*'([^']+)'\s*}}\s*$", self.runs_on)
        return fallback[1] if fallback else self.runs_on

    @property
    def matrix(self) -> list[dict]:
        """
        Reads the rows the job's matrix lists under `include`, where a row
        may name the command it runs and the tool subset it installs.
        """
        return self.strategy.get("matrix", {}).get("include", [])

    @property
    def runs(self) -> int:
        """
        Counts the runs the job starts, one for each row its matrix lists,
        or one where it lists none.
        """
        return len(self.matrix) or 1

    @property
    def saves(self) -> bool:
        """
        Tells whether the job passes the provisioning action `save: 'true'`.
        """
        return any(step.get("with", {}).get("save") == "true" for step in self.steps)

    @property
    def tools(self) -> set[str]:
        """
        Gathers every tool subset the job passes to the provisioning action,
        read from its `TOOLS` variable, a matrix row's `tools`, and a
        workflow step's own `tools` input. A value holding an expression
        only forwards one of the others, as `${{ matrix.tools }}` does, so
        it is left out.
        """
        return {
            value
            for value in (
                self.env.get("TOOLS"),
                *(row.get("tools") for row in self.matrix),
                *(step.get("with", {}).get("tools") for step in self.steps)
            )
            if value and "${{" not in value
        }


class Label(BaseModel, extra="forbid", frozen=True):
    """
    One row of the label registry, carrying the name, the one-line
    description, and the six lowercase hex digits of the color that `mise
    run gha:sync:labels` syncs to the repository.
    """

    color       : Annotated[str, StringConstraints(pattern=f"^{DIGITS}$")]
    description : str
    name        : str

    @property
    def hex(self) -> str:
        """
        Writes the label's color with the `#` a palette color opens on.
        """
        return f"#{self.color}"


class Task(BaseModel, extra="ignore", frozen=True):
    """
    One task the checkout declares, as `mise tasks ls --json` lists it.

    A file task names the file it lives in under `file`, whereas a task
    `.mise/config.toml` declares inline leaves `file` unset and carries the
    lines it runs under `run`, with `source` naming the file declaring it. A
    hidden task exists for a workflow or a hook rather than for a reader.
    """

    aliases     : list[str]
    depends     : list[str]
    description : str
    file        : Path | None
    hide        : bool
    name        : str
    run         : list[str]
    source      : Path

    @property
    def declared(self) -> Path:
        """
        Names the file declaring the task, relative to the working directory
        the audit runs from, the task's own file for a file task and
        `.mise/config.toml` for one declared inline.
        """
        return self.source.relative_to(Path.cwd())

    @property
    def invocation(self) -> str:
        """
        Builds the shortest command a reader types to run the task, which
        opens on its first alias where it has one.
        """
        return f"mise {self.aliases[0]}" if self.aliases else f"mise run {self.name}"

    @classmethod
    def listed(cls) -> list[Self]:
        """
        Reads every task the checkout declares in name order, hidden ones
        included and global ones left out.
        """
        listing = check_output(
            ["mise", "tasks", "ls", "--hidden", "--json", "--local"],
            encoding = "utf-8"
        )
        return [cls.model_validate(task) for task in from_json(listing)]


class ToolPin(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    One tool `.mise/config.toml` pins, under `[tools]` for every task or in
    a task's own `tools` table for that task alone, which mise installs on
    each platform `os` names, or on every platform where it names none.
    """

    version: str
    """
    The release the pin holds.
    """

    os: tuple[str, ...] = ()
    """
    Each platform mise installs the tool on, an operating system alone or
    one beside an architecture after a `/`, as `macos/arm64`.
    """

    def covers(self, platform: str) -> bool:
        """
        Tells whether mise installs the tool on `platform`, a platform
        `.mise/mise.lock` locks, as `macos-arm64` or `linux-x64-musl`.
        """
        system, architecture, *_ = platform.split("-")
        return (
            not self.os or not {f"{system}/{architecture}", system}.isdisjoint(self.os)
        )

    @staticmethod
    def scoped(config: Mapping) -> Iterator[tuple[str, Mapping]]:
        """
        Reads each tool a task's own `tools` table in `config`, the parsed
        `.mise/config.toml`, pins, beside the entry pinning it.
        """
        for task in config.get("tasks", {}).values():
            yield from task.get("tools", {}).items()


class Citation(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    The citation `CITATION.cff` declares, meaning the authors it names, the
    license the code is under, and the repository holding the code.
    """

    file: ClassVar[Path] = Path("CITATION.cff")

    authors: list[Author]
    """
    Every author the citation names, in the order it lists them.
    """

    license: str
    """
    The SPDX identifier of the license the code is under.
    """

    repository: str = Field(alias="repository-code")
    """
    The address of the repository holding the code.
    """

    @property
    def listed(self) -> list[dict[str, str]]:
        """
        Lists every author the way the site reads them, in the citation's
        order.
        """
        return [author.listed for author in self.authors]

    @property
    def names(self) -> list[str]:
        """
        Names every author the citation lists, in its order.
        """
        return [author.name for author in self.authors]

    @property
    def owners(self) -> str:
        """
        Writes every author's login the way `.github/CODEOWNERS` lists an
        owner, in the citation's order.
        """
        return " ".join(f"@{author.login}" for author in self.authors)

    @classmethod
    def read(cls, tree: Tree | None = None) -> Self:
        """
        Reads the citation at `file`, through `tree` where one is given, so
        the file is parsed once however many checks read it.
        """
        return cls.model_validate(
            tree.parsed(cls.file) if tree else safe_load(
                cls.file.read_text(encoding="utf-8")
            )
        )


class Parity(BaseModel, extra="forbid", frozen=True):
    """
    One declaration beside the one it has to equal, a label naming the file
    each of the two sits in, and the subject naming the value the two hold
    equal, such as the license or the Python version.
    """

    label   : str
    left    : object
    right   : object
    subject : str

    @property
    def findings(self) -> list[Finding]:
        """
        Names the two values where they differ, and nothing where they
        agree.
        """
        if self.left == self.right:
            return []

        return [
            Finding(
                message = f"parity mismatch in {self.label}: {self.left!r} vs "
                f"{self.right!r}"
            )
        ]


class Registry(BaseModel, extra="forbid", frozen=True):
    """
    The label registry as `.github/labels.toml` holds it, which is an array
    of label rows and nothing besides, so a key at the file's top level
    fails the parse.
    """

    file: ClassVar[Path] = Path(".github", "labels.toml")

    labels: list[Label]

    @property
    def names(self) -> frozenset[str]:
        """
        Names every label the registry declares.
        """
        return frozenset(label.name for label in self.labels)

    @classmethod
    def admits(cls, name: str) -> str:
        """
        Passes `name` through where the registry at `file` declares it, and
        raises a `ValueError` naming that file otherwise, which is the check
        a spec's frontmatter runs on each of its labels.
        """
        if name not in cls.read().names:
            raise ValueError(f"not a label `{cls.file}` registers")
        return name

    @classmethod
    def read(cls, tree: Tree | None = None) -> Self:
        """
        Reads the registry at `file`, through `tree` where one is given, so
        the file is parsed once however many checks read it.
        """
        return cls.model_validate(
            tree.parsed(cls.file) if tree else loads(
                cls.file.read_text(encoding="utf-8")
            )
        )
