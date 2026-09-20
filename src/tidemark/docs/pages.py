"""
Rewrites the generated block each reference page under `docs/` carries,
so the page listing every `tidemark` subcommand and the page listing every
`mise` task are both regenerated from the code rather than kept in step
by hand. `tidemark render`, which the `docs:render` task runs, writes both
blocks or reports how far each has drifted from what the generators produce
now.
"""

from abc           import ABC, abstractmethod
from cyclopts.docs import generate_markdown_docs
from dataclasses   import dataclass
from difflib       import unified_diff
from functools     import cached_property
from pathlib       import Path
from pydantic      import BaseModel, Field
from re            import escape, search
from subprocess    import check_output
from typing        import ClassVar

from tidemark.storage.cache import Store


@dataclass(frozen=True, kw_only=True)
class Spliced:
    """
    A page split on the pair of markers its generated block sits between,
    in three parts:

    - The text above, running from the start of the page through the
      opening marker
    - The block itself, which is everything between the two markers
    - The rest, running from the closing marker to the end of the page

    Joining the three in that order returns the page byte for byte.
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
        ) or [f"{self.relative} differs only in the blank lines around its block"]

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

        Each marker matches only as a whole line, so a page whose prose
        names its own marker inline keeps that paragraph rather than losing
        it to the splice.

        Returns:
            The text through the opening marker, the generated block, and
            the text from the closing marker on, so joining the three
            returns the page byte for byte, or `None` where the page
            carries neither marker or only one of them.
        """
        found = search(
            rf"(?ms)\A(?P<above>.*?^{escape(self.opens)}$)"
            rf"(?P<block>.*?)"
            rf"(?P<rest>^{escape(self.closes)}$.*)\Z",
            self.path.read_text(encoding="utf-8")
        )

        return Spliced(**found.groupdict()) if found else None

    @property
    def relative(self) -> Path:
        """
        Places this page against the repository root.

        Returns:
            The path a reader and an annotation both cite, which GitHub
            resolves against the checkout rather than against the machine
            that ran the audit, and the path itself for a page sitting
            outside the repository, as a test's scratch page does.
        """
        root = Store.repository()

        if not self.path.is_relative_to(root):
            return self.path

        return self.path.relative_to(root)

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
        Words the line reported for a page missing its markers.

        Returns:
            One line naming the page and the pair of comments its generated
            block has to sit between.
        """
        return f"{self.relative} carries no {self.opens} and {self.closes} pair"

    @classmethod
    def every(cls) -> list[Page]:
        """
        Gathers one instance of every page a render rewrites.

        Returns:
            One instance of each page, which the render, the drift check,
            and the repository audit all read.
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

    path: Path = Field(
        default_factory = lambda: Store.repository() / "docs/commands.md"
    )

    @classmethod
    def generated(cls) -> str:
        """
        Renders every subcommand the app registers, one heading level
        below the page section the block sits in, leaving out the table of
        contents that section already stands in for.

        cyclopts decides whether to render the app's usage block from how
        deep `app_stack` is, so a render asked for while a subcommand runs
        describes the app as a subcommand and drops that block. Reading from
        the root frame alone renders one text either way.

        Returns:
            The block cyclopts renders for the app and for each subcommand
            beneath it.
        """
        # `tidemark.cli` imports the module that reads this one.
        from tidemark.cli import app

        running             = app.app_stack.stack
        app.app_stack.stack = running[:1]

        try:
            return generate_markdown_docs(app, generate_toc=False, heading_level=3)
        finally:
            app.app_stack.stack = running


class Tasks(Page):
    """
    The page naming every `mise` task it renders, whose block mise builds
    from the frontmatter each task declares, whether that is a file under
    `.mise/tasks/` or an inline table in `.mise/config.toml`. A task
    carrying `hide = true` reaches neither the block nor the page.
    """

    marker: ClassVar[str] = "mise-tasks"

    path: Path = Field(default_factory=lambda: Store.repository() / "docs/tasks.md")

    @classmethod
    def generated(cls) -> str:
        """
        Renders every task mise discovers, reading from the repository root
        so the answer does not follow the working directory.

        Returns:
            The block `mise generate task-docs` prints, naming each task's
            usage, its alias where it declares one, the tasks it depends
            on, and its description.
        """
        return check_output(
            ["mise", "generate", "task-docs"],
            cwd      = Store.repository(),
            encoding = "utf-8"
        )
