"""
Holds what `docs:render` reads off the repository's own declarations, each
rendering the Markdown the task writes into a region of a page:

- `Doctor`, the checks `mise doctor project` runs
- `Labels`, the label registry
- `Pins`, the tools mise pins
- `Tasks`, the `mise` tasks

`Tasks` reads the command line each task runs through `hooks.shell`, which
sits under `.claude/` rather than in the package, so this module imports
only inside a checkout.
"""

lazy from collections.abc import Mapping
lazy from cyclopts        import App
from functools            import cached_property, partial
lazy from itertools       import pairwise
lazy from markdown_it     import MarkdownIt
from pathlib              import Path
from pydantic             import BaseModel
lazy from tomllib         import loads
from typing               import ClassVar, Self

lazy from hooks.shell            import Script
lazy from tidemark.docs.commands import Invocation
lazy from tidemark.docs.outputs  import Region, Table
from tidemark.repo.schemas       import Registry, Task
from tidemark.repo.tree          import Tree


class Doctor(BaseModel, extra="forbid", frozen=True):
    """
    The checks `mise doctor project` runs, as `.mise/config.toml` declares
    them under `[doctor.checks]`, each by name.
    """

    declared: frozendict[str, frozendict[str, str]]

    @property
    def table(self) -> str:
        """
        Writes one row per check, giving what the check confirms beside the
        hint mise prints when it fails.
        """
        return str(
            Table(
                headers = ["Check", "What It Confirms", "When It Fails"],
                rows    = [
                    [
                        f"`{name}`",
                        f"*{Table.cell(check['description'])}*",
                        Table.cell(check["hint"])
                    ]
                    for name, check in self.declared.items()
                ]
            )
        )

    @classmethod
    def read(cls, path: Path = Path(".mise/config.toml")) -> Self:
        """
        Reads the checks the mise configuration at `path` declares.
        """
        return cls(
            declared = loads(path.read_text(encoding="utf-8"))["doctor"]["checks"]
        )


class Labels(Registry):
    """
    The label registry, read for the table `.github/CONTRIBUTING.md`
    carries.
    """

    @property
    def table(self) -> str:
        """
        Writes one row per label, in the order the registry declares them.
        """
        return str(
            Table(
                headers = ["Label", "Covers"],
                rows = [[f"`{label.name}`", label.description] for label in self.labels]
            )
        )


class Pins(BaseModel, extra="forbid", frozen=True):
    """
    The tools `.mise/config.toml` pins, read for the table the Tooling
    section of `.claude/CLAUDE.md` carries, where the note beside each
    version is written by hand.
    """

    tools: frozendict[str, str]

    @classmethod
    def read(cls, tree: Tree | None = None) -> Self:
        """
        Reads the pins through `tree` where one is given, and from the
        checkout afresh otherwise.
        """
        return cls(tools=(tree or Tree()).tools)

    def table(self, notes: Mapping[str, str]) -> str:
        """
        Writes one row per tool in the order `[tools]` declares them, its
        version beside the note `notes` holds under the tool's name in
        backticks.

        Raises:
            ValueError: Where `notes` holds no note for a tool, naming each
                        such tool.
        """
        pins = {f"`{tool}`": f"`{version}`" for tool, version in self.tools.items()}
        if missing := [pin for pin in pins if pin not in notes]:
            raise ValueError(f"the pin table holds no note for {', '.join(missing)}")

        return str(
            Table(
                headers = ["Pin", "Value", "Note"],
                rows    = [[pin, version, notes[pin]] for pin, version in pins.items()]
            )
        )


class Tasks(BaseModel, extra="forbid", frozen=True):
    """
    The tasks page, read as the listing mise keeps rather than as the
    reference mise renders, so `docs:render` decides the shape the page
    takes. The listing is read through `tree` where one is given, and taken
    from mise afresh otherwise.
    """

    prefix: ClassVar[str] = "tasks-"
    """
    What the name of each region the page carries opens with.
    """

    page : Path        = Path("docs/pages/reproduce/tasks.md")
    tree : Tree | None = None

    @cached_property
    def declared(self) -> list[Task]:
        """
        Reads every task the checkout declares in name order, leaving out a
        global task and a task marked `hide`.
        """
        listed = self.tree.tasks.values() if self.tree else Task.listed()
        return [task for task in listed if not task.hide]

    @property
    def documented(self) -> list[str]:
        """
        Reads off the page the groups it carries markers for.

        Returns:
            Each group's own prefix, in alphabetical order.
        """
        return Region.named(self.page, self.prefix)

    @staticmethod
    def group_of(name: str) -> str:
        """
        Names the group the task `name` is listed under, which is the part
        of its name before the first colon.
        """
        return name.partition(":")[0]

    def heading(self, group: str) -> str:
        """
        Reads the heading of the section holding the table of `group`,
        which is the last third-level heading above the opening marker of
        its region.
        """
        above = self.page.read_text(encoding="utf-8").partition(
            Region.marker(f"{self.prefix}{group}")
        )[0]
        return [
            inline.content
            for opening, inline in pairwise(MarkdownIt().parse(above))
            if opening.type == "heading_open" and opening.tag == "h3"
        ][-1]

    def invocations(self, app: App) -> list[Invocation]:
        """
        Reads the command line each task runs `app` with, from the file of
        every task a shell runs, so a Python task whose docstring names the
        command is not read, and parsing that file as bash, so a line that
        only names the command inside a message is not taken for running it.
        """
        tree = self.tree or Tree()
        return [
            Invocation.read(app, task=task.name, words=command[1:])
            for task in self.declared
            if task.file and tree.shell(task.file)
            for command in Script.parsed(tree.read(task.file)).commands
            if command[0] == app.name[0]
        ]

    def regions(self) -> list[Region]:
        """
        Builds one region per group the page documents, so a group's tasks
        sit under the prose describing that group.

        Returns:
            Those regions, each rendering its own group's table.
        """
        return Region.each(
            self.page,
            self.prefix,
            {group: partial(self.tabled, group) for group in self.documented}
        )

    def tabled(self, group: str) -> str:
        """
        Renders one group's table, each row leading with the shortest form a
        reader types.

        Args:
            group: The prefix every task in the group is named under.
        """
        return str(
            Table(
                headers = ["Run", "Task", "What It Does"],
                rows    = [
                    [
                        f"`{task.invocation}`",
                        f"`{task.name}`",
                        f"*{Table.cell(task.description)}*"
                    ]
                    for task in self.declared
                    if self.group_of(task.name) == group
                ]
            )
        )
