"""
Holds the records the repository audit reads and reports, meaning each
`Finding` a check makes and each `Parity` a check compares, beside a
workflow's `Job`, a `Task` the checkout declares, and the label `Registry`
with its `Label` rows, each validated from the file or the listing declaring
it.
"""

from more_itertools import always_iterable
from pathlib        import Path
from pydantic       import BaseModel, BeforeValidator, StringConstraints
from pydantic_core  import from_json
from subprocess     import check_output
from tomllib        import loads
from typing         import Annotated, ClassVar, Literal, Self, TYPE_CHECKING

from tidemark.identity.schemas import DIGITS

if TYPE_CHECKING:
    from tidemark.repo.tree import Tree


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
    One job of a workflow, holding the name GitHub displays, the ids of the
    jobs it waits for, the variables it sets, the strategy its matrix sits
    under, and its workflow steps, any of which a job may leave unset.

    GitHub writes `needs` as one id or as a list of them and this model
    normalizes both to a list, which the gate check compares against the
    other jobs of the workflow, as it compares `name` against the checks the
    main-branch ruleset requires. Every other key a job carries, such as the
    runner it names, is dropped in the parse.
    """

    env      : dict[str, str] = {}
    name     : str | None     = None
    needs    : Annotated[list[str], BeforeValidator(always_iterable)] = []
    steps    : list[dict] = []
    strategy : dict       = {}

    @property
    def matrix(self) -> list[dict]:
        """
        Reads the rows the job's matrix lists under `include`, where a row
        may name the command it runs and the tool subset it installs.
        """
        return self.strategy.get("matrix", {}).get("include", [])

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
