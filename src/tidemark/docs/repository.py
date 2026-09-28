"""
Holds what `docs:render` reads off the repository's own declarations, each
rendering the Markdown the task writes into a region of a page:

- `Doctor`, the checks `mise doctor project` runs
- `Labels`, the label registry
- `Commands`, the `tidemark` command
- `Tasks`, the `mise` tasks
"""

from cyclopts      import App
from cyclopts.docs import generate_markdown_docs
from dataclasses   import dataclass
from functools     import cached_property, partial
from pathlib       import Path
from pydantic      import BaseModel
from re            import MULTILINE, sub
from tomllib       import loads as from_toml
from typing        import ClassVar, Self

from tidemark.docs.targets import Region, Table
from tidemark.repo.schemas import Registry, Task
from tidemark.repo.tree    import Tree


class Doctor(BaseModel, extra="forbid", frozen=True):
    """
    The checks `mise doctor project` runs, as `.mise/config.toml` declares
    them under `[doctor.checks]`, each by name.
    """

    declared: dict[str, dict[str, str]]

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
            declared = from_toml(path.read_text(encoding="utf-8"))["doctor"]["checks"]
        )


@dataclass(frozen=True)
class Commands:
    """
    The `tidemark` command, read for the reference cyclopts renders from the
    docstring each subcommand carries.
    """

    app: App

    @property
    def reference(self) -> str:
        """
        Renders the reference for the app and each subcommand beneath it,
        one heading level below the heading the region sits under, without
        the table of contents that heading stands in for, and with each
        heading's invocation in backticks the way the task reference writes
        a task's own name.

        cyclopts decides whether to render an app's own usage block from
        how deep `app_stack` is, so a render asked for while a subcommand
        runs describes that app as a subcommand and drops the block, whereas
        reading from the root frame alone renders one text either way.
        """
        running = self.app.app_stack.stack
        self.app.app_stack.stack = running[:1]
        try:
            rendered = generate_markdown_docs(
                self.app,
                generate_toc  = False,
                heading_level = 3
            ).strip()
        finally:
            self.app.app_stack.stack = running

        return sub(r"^(#+) (.+)$", r"\1 `\2`", rendered, flags=MULTILINE)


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


class Tasks(BaseModel, extra="forbid", frozen=True):
    """
    The task reference, read as the listing mise keeps rather than as the
    reference mise renders, so `docs:render` decides the shape the page
    takes. The listing is read through `tree` where one is given, and taken
    from mise afresh otherwise.
    """

    prefix: ClassVar[str] = "tasks-"
    """
    What the name of each region the page carries opens with.
    """

    page : Path        = Path("docs/pages/reference/tasks.md")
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
                    if task.name.startswith(f"{group}:")
                ]
            )
        )
