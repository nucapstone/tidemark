"""
Pins the fresh install the site's terminal replays, its commands read from
the page that sets out the install, the tools `mise install` names read from
the pins, the help `tidemark` prints read from the app, and each stretch of
a line named by the style the terminal sets it in.
"""

from pathlib    import Path
from pytest     import mark, param, raises
from rich.style import Style
from rich.text  import Text

from tidemark.site.docs.repository import Pins
from tidemark.site.docs.session    import Run, Session
from tidemark.tooling.repo.tree    import Tree

# A page opening on a Mac's installer, ahead of Linux's and then the clone's block.
PAGE = """# From a Fresh Clone

```bash
curl -fsSL https://mise.run/zsh | sh
```

```bash
curl -fsSL https://mise.run/bash | sh
```

```bash
git clone https://github.com/nucapstone/tidemark.git
mise trust tidemark
mise -C tidemark install
cd tidemark
tidemark
```
"""
# The tools the cases pin, reversed, as `.mise/config.toml` may declare them.
PINS = Pins(
    tools = dict(
        reversed(
            {
                "aqua:lycheeverse/lychee": "0.24.2",
                "python" : "3.14.8",
                "uv"     : "0.12.23"
            }.items()
        )
    )
)


def plain(line: list[Run]) -> str:
    """
    Joins a printed line's runs back into the line.
    """
    return "".join(run.text for run in line)


def shipped(tmp_path: Path, text: str = PAGE) -> Session:
    """
    Reads the session from a page holding `text` under the cases' pins.
    """
    page = tmp_path / "clone.md"
    page.write_text(text, encoding="utf-8")
    return Session.shipped(page, PINS)


def test_a_line_splits_at_each_change_of_style_leaving_no_empty_run():
    """
    Asserts a line divides into a run for each stretch in one style, which
    is how the terminal sets each in its classes.
    """
    line = Text.from_markup("[bold]Usage:[/] tidemark [cyan]COMMAND[/]")
    assert [(run.text, run.styles) for run in Run.split(Session.console, line)] == [
        ("Usage:", ["bold"]),
        (" tidemark ", []),
        ("COMMAND", ["cyan"])
    ]


def test_mise_install_names_every_pinned_tool_in_its_order_beside_its_version(
    tmp_path: Path
):
    """
    Asserts `mise install` names each tool the pins hold, sorted as mise
    lists them, beside the version pinned, and counts them, so a lift of a
    pin reaches the terminal on the next render.
    """
    installed = next(
        step for step in shipped(tmp_path).steps
        if step.command == "mise -C tidemark install"
    )
    assert [plain(line) for line in installed.printed] == [
        "✓ installed 3 tools in 7.6s: aqua:lycheeverse/lychee@0.24.2, "
        "python@3.14.8, uv@0.12.23"
    ]
    assert [run.styles for run in installed.printed[0] if run.text in (
        "✓", "uv"
    )] == [["bright-green"], ["blue"]]


def test_the_clone_row_runs_the_setup_script_the_page_gives():
    """
    Pins that the `🪼 Clone` job of `🌊 CI` stops where a `mise` is already
    installed, links the checkout at `~/tidemark`, runs the checkout's copy
    of the setup script the page's block fetches from `/start`, which the
    site serves from `docs/public/`, and then runs `mise test` there.
    """
    page    = Path("docs/pages/reproduce/clone.md").read_text(encoding="utf-8")
    (step,) = Tree().jobs[Path(".github/workflows/ci.yml")]["clone"].steps[1:]

    assert "```bash\ncurl -fsSL https://tidemark.fyi/start | sh\n```" in page
    assert {
        "sh docs/public/start",
        'PATH="$HOME/.local/bin:$PATH" mise -C "$HOME/tidemark" test',
        'if command -v mise || [ -e "$HOME/.local/bin/mise" ]; then',
        'ln -s "$GITHUB_WORKSPACE" "$HOME/tidemark"'
    } <= set(step["run"].splitlines())


@mark.parametrize(
    "command, seconds",
    [
        param("git clone https://github.com/nucapstone/tidemark.git", None, id="clone"),
        param("mise trust tidemark", 0.02, id="trust"),
        param("cd tidemark", None, id="cd"),
        param("tidemark", 33.69, id="run")
    ]
)
def test_each_command_names_the_time_it_took_on_the_install_replayed(
    command  : str,
    seconds  : float | None,
    tmp_path : Path
):
    """
    Asserts each command keeps the one time figure the install it replays
    took, and none where the session names no time.
    """
    assert next(
        step for step in shipped(tmp_path).steps if step.command == command
    ).seconds == seconds


def test_the_session_stops_on_a_command_it_captured_nothing_for(tmp_path: Path):
    """
    Asserts a command the page adds to its block stops the render with the
    command named, since the terminal would otherwise replay a line it has
    no output for.
    """
    with raises(KeyError, match="mise run data:fetch:gauges"):
        shipped(
            tmp_path = tmp_path,
            text     = PAGE.replace(
                "tidemark\n```",
                "tidemark\nmise run data:fetch:gauges\n```"
            )
        )


def test_the_session_types_the_installer_ahead_of_each_command_of_the_clone_block(
    tmp_path: Path
):
    """
    Asserts the session opens on the first line of the page's first block,
    the installer a Mac takes, and types each line of the block opening on
    the clone, in the page's order.
    """
    session = shipped(tmp_path)
    assert session.installer == "curl -fsSL https://mise.run/zsh | sh"
    assert [step.command for step in session.steps] == [
        "git clone https://github.com/nucapstone/tidemark.git", "mise trust tidemark",
        "mise -C tidemark install", "cd tidemark",
        "tidemark"
    ]


@mark.parametrize(
    "style, named",
    [
        param(Style(), [], id="plain"),
        param(Style(bold=True, color="green"), ["bold", "green"], id="bold"),
        param(Style(dim=True), ["dim"], id="dim"),
        param(
            Style(bgcolor="black", bold=True, color="cyan"),
            ["bold", "cyan", "on-black"],
            id = "background"
        ),
        param(Style(color="bright_green"), ["bright-green"], id="bright"),
        param(None, [], id="none")
    ]
)
def test_a_run_names_each_part_of_its_style_as_the_terminal_sets_it(
    style : Style | None,
    named : list[str]
):
    """
    Asserts a run names its weight, its dimming, its color, and its
    background, each color by the name a terminal gives it.
    """
    assert Run.named(style) == named


def test_tidemark_builds_on_the_pinned_python_and_then_prints_the_apps_help(
    tmp_path: Path
):
    """
    Asserts `tidemark` names the interpreter mise installs for the pinned
    Python under the home folder the session names, and then prints the help
    the app itself renders at the terminal's width.
    """
    printed = [plain(line) for line in shipped(tmp_path).steps[-1].printed]
    assert printed[0] == (
        "Using CPython 3.14.8 interpreter at: /Users/you/.local/share/"
        "mise/installs/python/3.14.8/bin/python3"
    )
    assert printed[4] == "Usage: tidemark COMMAND"
    assert printed[-1].startswith("╰")
    assert max(len(line) for line in printed[4:]) == Session.console.width
