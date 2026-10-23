"""
Holds `Session`, the fresh install the Install the Toolchain section of
`docs/pages/reproduce/clone.md` sets out, as a Mac's terminal prints it at
80 columns, which `docs:render` writes for the terminal the site replays
it in. The commands are the page's own, the help is the one the app prints,
the tools `mise install` names are the ones `.mise/config.toml` pins,
the clone's lines are as a clone over `file://` from a local copy of the
repository printed them, and every other line is as one install printed it
on a Mac with nothing cached.
"""

lazy from markdown_it import MarkdownIt
from pathlib          import Path
from pydantic         import BaseModel
from rich.color       import ANSI_COLOR_NAMES
from rich.console     import Console
lazy from rich.style  import Style
lazy from rich.text   import Text
from typing           import ClassVar, Self

lazy from tidemark.cli             import app
lazy from tidemark.docs.repository import Pins


class Captured(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one command printed on the install the session replays, and how
    long it took.
    """

    helps: bool = False
    """
    Whether the command ends on the help the app prints.
    """

    lines: list[str] = []
    """
    Each line it printed, in rich's markup, where `{home}` stands for the
    home folder, `{python}` for the version of Python `.mise/config.toml`
    pins, `{tools}` for every tool it pins beside its version, and
    `{count}` for how many tools that is.
    """

    seconds: float | None = None
    """
    How long it took, where the session names the time.
    """


class Run(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A stretch of one printed line set in one style.
    """

    text: str
    """
    The stretch's characters.
    """

    colors: ClassVar[dict[int, str]] = {
        number: name.replace(
            "_",
            "-"
        ) for name, number in ANSI_COLOR_NAMES.items() if number < 16
    }
    """
    The name a terminal gives each of its standard sixteen colors, by its
    number.
    """

    styles: list[str] = []
    """
    Each part of the style the terminal sets the stretch in, `bold` and `dim`
    by those names, a color by the name a terminal gives it among its
    standard sixteen, and a background as that name after `on-`.
    """

    @staticmethod
    def named(style: Style | None) -> list[str]:
        """
        Names each part of `style`, where a run in no style has none.
        """
        if style is None:
            return []
        return [
            *(part for part in ("bold", "dim") if getattr(style, part)),
            *(
                f"{prefix}{Run.colors[color.number]}"
                for prefix, color in (("", style.color), ("on-", style.bgcolor))
                if color is not None and color.number is not None
            )
        ]

    @classmethod
    def split(cls, console: Console, line: Text) -> list[Self]:
        """
        Divides `line` into a run at each change of style, as `console`
        renders it.
        """
        return [
            cls(text=segment.text, styles=cls.named(segment.style))
            for segment in line.render(console)
            if segment.text
        ]


class Step(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One command the session types, what it prints, and how long it took.
    """

    command: str
    """
    The command as the page writes it.
    """

    printed: list[list[Run]]
    """
    Each line it prints, a run per change of style.
    """

    seconds: float | None = None
    """
    How long it took, where the session names the time.
    """


class Session(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The fresh install, the installer a Mac takes ahead of each command of
    the block that clones the repository and installs its tools.
    """

    captured: ClassVar[dict[str, Captured]] = {
        "git clone https://github.com/nucapstone/tidemark.git": Captured(
            lines = [
                "Cloning into 'tidemark'...",
                "remote: Enumerating objects: 7734, done.",
                "remote: Counting objects: 100% (7734/7734), done.",
                "remote: Compressing objects: 100% (4067/4067), done.",
                (
                    "remote: Total 7734 (delta 5173), reused 5559 (delta 3376), "
                    "pack-reused 0 (from 0)"
                ),
                "Receiving objects: 100% (7734/7734), 4.91 MiB | 14.44 MiB/s, done.",
                "Resolving deltas: 100% (5173/5173), done."
            ]
        ),

        "mise trust tidemark": Captured(
            lines   = ["mise trusted {home}/tidemark"],
            seconds = 0.02
        ),

        "mise -C tidemark install": Captured(
            lines   = ["[bright_green]✓[/] installed {count} tools in 7.6s: {tools}"],
            seconds = 7.75
        ),

        "cd tidemark": Captured(),

        "tidemark": Captured(
            helps = True,
            lines = [
                "Using CPython {python} interpreter at: [cyan]{home}/.local/share/"
                "mise/installs/python/{python}/bin/python3[/]",
                "Creating virtual environment at: [cyan].venv[/]",
                "      [bold green]Built[/] tidemark[dim] @ file://{home}/tidemark[/]",
                "[dim]Installed [/][bold dim]103 packages[/] [dim]in 314ms[/]"
            ],
            seconds = 33.69
        )
    }
    """
    What each command of the block printed on one install on a Mac with
    nothing cached, under the command, beside how long it took, the clone's
    lines as a clone over `file://` from a local copy of the repository
    printed them. The tools `mise install` names and the help `tidemark`
    prints are read from the repository instead.
    """

    console: ClassVar[Console] = Console(
        color_system   = "standard",
        force_terminal = True,
        highlight      = False,
        markup         = False,
        width          = 80
    )
    """
    The terminal every line is set in, 80 columns wide in its standard
    colors.
    """

    home: ClassVar[str] = "/Users/you"
    """
    The home folder every path in the session names.
    """

    opens: ClassVar[str] = "git clone"
    """
    What the first line of the block that clones the repository opens on.
    """

    installer: str
    """
    The command installing `mise` on a Mac, whose default shell is zsh.
    """

    steps: list[Step]
    """
    Each command of the block, in the order the page gives them.
    """

    @classmethod
    def printed(cls, command: str, tools: dict[str, str]) -> list[Text]:
        """
        Gives each line `command` printed, naming the tools the pins in
        `tools` hold, and the app's own help after it where it ends on one.

        Raises:
            KeyError: Where the session captured nothing for `command`.
        """
        captured = cls.captured[command]
        named    = ", ".join(
            f"[blue]{tool}[/]@{version}" for tool, version in sorted(tools.items())
        )
        lines = [
            Text.from_markup(
                line.format(
                    count  = len(tools),
                    home   = cls.home,
                    python = tools["python"],
                    tools  = named
                )
            )
            for line in captured.lines
        ]
        if not captured.helps:
            return lines
        with cls.console.capture() as shown:
            app.help_print([], console=cls.console)
        return [*lines, *Text.from_ansi(shown.get().rstrip("\n")).split("\n")]

    @classmethod
    def shipped(cls, page: Path = Path("docs/pages/reproduce/clone.md"), pins: Pins | None = None) -> Self:
        """
        Reads the session from the page, the installer as the first line
        of its first code block and the commands as the lines of the block
        opening on `opens`, beside what each printed.

        Args:
            page : The page setting out the install.
            pins : The tools `.mise/config.toml` pins, where the caller
                   already holds them.
        """
        tools  = (pins or Pins.read()).tools
        fenced = [token.content for token in MarkdownIt().parse(
            page.read_text(encoding="utf-8")
        ) if token.type == "fence"]
        return cls(
            installer = fenced[0].splitlines()[0],
            steps     = [
                Step(
                    command = command,
                    printed = [Run.split(cls.console, line) for line in cls.printed(
                        command,
                        tools
                    )],
                    seconds = cls.captured[command].seconds
                )
                for command in next(
                    content for content in fenced if content.startswith(cls.opens)
                ).splitlines()
            ]
        )
