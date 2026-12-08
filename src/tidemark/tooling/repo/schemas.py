"""
Holds the records the repository audit reads and reports, meaning each
`Finding` a check makes and each `Parity` a check compares, beside a
workflow's `Job`, a `Task` the checkout declares, the label `Registry` with
its `Label` rows, and the `Citation` with its `Author` rows, each validated
from the file or the listing declaring it, and the `Frontmatter` an issue
spec opens on, which the draft lint validates against that registry.
"""

from more_itertools import always_iterable
from pathlib        import Path
from pydantic       import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    Field,
    PositiveInt,
    Strict,
    StringConstraints
)
from pydantic_core import from_json
from subprocess    import check_output
from tomllib       import loads
from typing        import Annotated, ClassVar, Literal, Self
from yaml          import safe_load

from tidemark.site.identity.schemas import DIGITS
from tidemark.tooling.repo.tree     import Tree

type LabelName = Annotated[str, AfterValidator(Registry.admits)]
type Number    = Annotated[PositiveInt, Strict()]
type Slug      = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]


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
    One job of a workflow, holding the name GitHub displays, the condition
    it runs under, the ids of the jobs it waits for, the variables it
    sets, the runner it names, the strategy its matrix sits under, and its
    workflow steps, any of which a job may leave unset.

    GitHub writes `needs` as one id or as a list of them and this model
    normalizes both to a list, which the gate check compares against the
    other jobs of the workflow, as it compares `name` against the checks the
    main-branch ruleset requires. A YAML boolean `if` is read as the string
    `True` or `False`, which the gate check reports as a job without the
    draft guard. Every other key a job carries is dropped in the parse.
    """

    condition: Annotated[str, BeforeValidator(str)] = Field(
        default          = "",
        validation_alias = "if"
    )
    env      : frozendict[str, str] = frozendict()
    name     : str | None           = None
    needs    : Annotated[list[str], BeforeValidator(always_iterable)] = []
    runs_on  : str | None = Field(default=None, validation_alias="runs-on")
    steps    : list[dict] = []
    strategy : frozendict = frozendict()

    @property
    def expression(self) -> str:
        """
        Reads the job's `if` without the `${{ }}` wrapper, which GitHub lets
        a job's condition omit unless it opens on `!`.
        """
        return (
            self.condition.removeprefix("${{")
                .removesuffix("}}")
                .strip()
        )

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
    def tasks(self) -> list[str]:
        """
        Names the task each row of the job's matrix runs through `mise run`,
        leaving out the arguments a row passes it.
        """
        return [row["command"].split()[2] for row in self.matrix]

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


class Reference(BaseModel, extra="ignore", frozen=True):
    """
    One work `CITATION.cff` lists the code as drawing on, beside the license
    it is under.
    """

    license : str
    title   : str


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


class Citation(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    The citation `CITATION.cff` declares, meaning the authors it names, the
    license the code is under, the works it draws on, and the repository
    holding the code.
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

    references: list[Reference] = []
    """
    Every work the citation lists the code as drawing on.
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
    The label registry as the `labels` array of `.github/settings.toml`
    holds it, which is an array of label rows and nothing besides.
    """

    file: ClassVar[Path] = Path(".github", "settings.toml")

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
            {
                "labels": (
                    tree.parsed(cls.file) if tree else loads(
                        cls.file.read_text(encoding="utf-8")
                    )
                )["labels"]
            }
        )


class Frontmatter(BaseModel, extra="forbid", frozen=True):
    """
    The fields an issue spec opens on, each one GitHub keeps apart from the
    body, where `depends` holds an issue number or the kebab-case slug of a
    spec not yet filed, validated against the fields `spec-writing.md` sets
    out and the labels `.github/settings.toml` registers.
    """

    depends : tuple[Number | Slug, ...] = ()
    labels  : tuple[LabelName, ...]     = ()
    title   : str | None                = None
