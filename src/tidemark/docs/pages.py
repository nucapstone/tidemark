"""
Rewrites the generated block each reference page under `docs/` carries,
so the page listing every `tidemark` subcommand and the page listing every
`mise` task are both regenerated from the code rather than kept in step
by hand. `tidemark render`, which the `docs:render` task runs, writes both
blocks or reports how far each has drifted from what the generators produce
now.
"""

from abc        import ABC, abstractmethod
from difflib    import unified_diff
from functools  import cached_property
from pathlib    import Path
from pydantic   import BaseModel
from subprocess import check_output
from typing     import ClassVar, NamedTuple


class Spliced(NamedTuple):
    """
    A page split on the pair of markers its generated block sits between,
    in three parts:

    - The text above, running from the start of the page through the
      opening marker
    - The block itself, which is everything between the two markers
    - The rest, running from the closing marker to the end of the page

    Joining the three returns the page byte for byte. The names run in the
    alphabetical order the formatter sorts a positional run into.
    """

    above : str
    block : str
    rest  : str


class Page(BaseModel, ABC, extra="forbid"):
    """
    One page under `docs/` holding a generated block between a pair of
    Markdown comment markers.

    A subclass names the marker its block sits between and renders what the
    block should hold, whereas this base does what every such page needs:

    - Splices the block out of the page as it stands
    - Compares that block against the rendered answer
    - Writes the answer back, leaving every hand-written sentence around
      it exactly as it stood
    """

    marker: ClassVar[str]

    path: Path

    @property
    def closes(self) -> str:
        """
        Spells the Markdown comment that closes the generated block.

        Returns:
            The closing comment, which carries a leading slash the way a
            closing HTML tag does.
        """
        return f"<!-- /{self.marker} -->"

    @property
    def drift(self) -> list[str]:
        """
        Compares the block the page carries against the answer its generator
        renders now, so a page this reports as current is one a rewrite
        would leave byte for byte as it stands.

        Returns:
            An empty list where a rewrite would change nothing, and
            otherwise one of:

            - One line naming the pair of markers, where the page carries
              neither of them or only one
            - One line saying so, where the two differ only in the blank
              lines around the block
            - The unified diff, committed side first, where the two differ
              line by line
        """
        if (pieces := self.pieces) is None:
            return [self.unpaired]

        if pieces.block == self.filled:
            return []

        return list(
            unified_diff(
                pieces.block.strip().splitlines(),
                self.rendered.splitlines(),
                fromfile = "committed",
                lineterm = "",
                n        = 0,
                tofile   = "live"
            )
        ) or [f"{self.path} differs only in the blank lines around its block"]

    @property
    def filled(self) -> str:
        """
        Renders the text that sits between a page's two markers when nothing
        has drifted.

        Returns:
            The generator's answer with one newline before it and one
            after, which is both the text a rewrite writes and the text a
            check compares the committed block against.
        """
        return f"\n{self.rendered}\n"

    @property
    def line(self) -> int:
        """
        Locates the generated block inside the page.

        Returns:
            The line the opening marker sits on, counted from one, and the
            first line where the page carries no marker pair at all.
        """
        return 1 if (pieces := self.pieces) is None else pieces.above.count("\n") + 1

    @property
    def opens(self) -> str:
        """
        Spells the Markdown comment that opens the generated block.

        Returns:
            The opening comment, naming the marker this page's block sits
            under.
        """
        return f"<!-- {self.marker} -->"

    @property
    def pieces(self) -> Spliced | None:
        """
        Splits the page on its two markers, reading the file each time it is
        asked for, so a read that follows a write sees what the write left
        rather than what stood before it.

        Returns:
            The text through the opening marker, the generated block, and
            the text from the closing marker on, so joining the three
            returns the page byte for byte, or `None` where the page
            carries neither marker or only one of them.
        """
        page                = self.path.read_text(encoding="utf-8")
        head, opener, rest  = page.partition(self.opens)
        block, closer, tail = rest.partition(self.closes)

        if not (opener and closer):
            return None

        return Spliced(above=head + opener, block=block, rest=closer + tail)

    @cached_property
    def rendered(self) -> str:
        """
        Renders this page's answer once and keeps it, so reading this
        property a second time returns the first answer rather than running
        the generator again.

        Returns:
            The generator's answer, with the blank lines above and below it
            removed.
        """
        return self.generated().strip()

    @property
    def unpaired(self) -> str:
        """
        Spells the complaint a page missing its markers earns.

        Returns:
            One line naming the page and the pair of comments its
            generated block has to sit between.
        """
        return f"{self.path} carries no {self.opens} and {self.closes} pair"

    @classmethod
    def every(cls) -> list[Page]:
        """
        Gathers one instance of every page a render rewrites.

        Returns:
            One instance of each page, so the render, the drift check, and
            the repository audit all read one list rather than three that
            can fall out of step.
        """
        return [Commands(), Tasks()]

    @classmethod
    @abstractmethod
    def generated(cls) -> str:
        """
        Renders what this page's generated block should hold.

        Returns:
            The text that belongs between this page's two markers, which
            each subclass reads from the generator that owns its answer.
        """

    def write(self):
        """
        Replaces the generated block with the answer its generator renders
        now, leaving every hand-written sentence around it as it stood.

        Raises:
            ValueError: Where the page carries no marker pair, so the block
                        cannot be located.
        """
        if (pieces := self.pieces) is None:
            raise ValueError(self.unpaired)

        self.path.write_text(
            f"{pieces.above}{self.filled}{pieces.rest}",
            encoding = "utf-8"
        )


class Commands(Page):
    """
    The page naming every `tidemark` subcommand, whose block cyclopts
    renders from the docstring on each function the app registers.
    """

    marker: ClassVar[str] = "tidemark-commands"

    path: Path = Path("docs/commands.md")

    @classmethod
    def generated(cls) -> str:
        """
        Renders every subcommand the app registers, one heading level below
        the page section the block sits in.

        Two behaviors of cyclopts shape this render:

        - It decides whether to render the app's usage block from how deep
          `app_stack` is, so a render asked for while a subcommand is
          running describes the app as a subcommand and drops that block.
          Reading from the root frame alone renders one text either way.
        - It renders the table-of-contents heading two levels deep whatever
          heading level it is given, which would otherwise file every
          subcommand under that heading rather than under the app.

        Returns:
            The block cyclopts renders, its table-of-contents heading moved
            down to sit beside the subcommand headings.
        """
        # The app is imported here rather than at the top because
        # `tidemark.cli` imports the module that reads this one.
        from tidemark.cli import app

        depth               = 3
        running             = app.app_stack.stack
        app.app_stack.stack = running[:1]

        try:
            rendered = app.generate_docs(heading_level=depth)
        finally:
            app.app_stack.stack = running

        return rendered.replace(
            "## Table of Contents",
            f"{'#' * (depth + 1)} Table of Contents"
        )


class Tasks(Page):
    """
    The page naming every `mise` task, whose block mise renders from the
    frontmatter each task file carries.
    """

    marker: ClassVar[str] = "mise-tasks"

    path: Path = Path("docs/tasks.md")

    @classmethod
    def generated(cls) -> str:
        """
        Renders every task mise discovers under `.mise/tasks/`.

        Returns:
            The block `mise generate task-docs` prints, naming each task's
            usage, its alias where it declares one, the tasks it depends
            on, and its description.
        """
        return check_output(["mise", "generate", "task-docs"], text=True)
