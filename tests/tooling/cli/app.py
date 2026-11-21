"""
Pins what the `tidemark` command itself defines, meaning the help text its
docstrings render, the version its metadata carries, and the consoles it
writes through.
"""

from collections.abc     import Iterator
from common.cli          import invoke
from common.interpreters import loaded
from cyclopts            import App
from cyclopts.docs.base  import iterate_commands
from importlib.metadata  import version
from pytest              import FixtureRequest, fixture, mark, param
from rich.console        import Console
from syrupy.assertion    import SnapshotAssertion

from tidemark.tooling.cli import app, terminal

pytestmark = mark.reads("src/tidemark")


@fixture(params=[param(app.console, id="out"), param(app.error_console, id="error")])
def console(request: FixtureRequest) -> Console:
    """
    Hands a case each console the app carries, the one a command prints
    through and the one it writes each failure through.
    """
    return request.param


def commands(command: App, *words: str) -> Iterator[tuple[str, ...]]:
    """
    Walks every subcommand beneath `command`, each before the ones beneath
    it, in the order the app lists them.

    Returns:
        The words that invoke each subcommand after `tidemark`.
    """
    for name, subcommand in iterate_commands(command):
        yield (*words, name)
        yield from commands(subcommand, *words, name)


@mark.parametrize(
    "argv",
    [
        param((), id="tidemark"),
        *(param((*words, "--help"), id="-".join(words)) for words in commands(app))
    ]
)
def test_help_text(argv: tuple[str, ...], snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation and each subcommand's `--help` exit zero
    and print the help text its fixture file holds, so a change to what a
    command or a parameter documents is reviewed as a diff.
    """
    result = invoke(*argv)

    assert result.code == 0
    assert result.output == snapshot


def test_neither_console_styles_ordinary_prose(console: Console):
    """
    Asserts that both consoles the app carries render a message with no
    style of their own, leaving the `~/.netrc` path, the `401` status
    code, and the parentheses around it unstyled. A bracketed word and a
    colon-wrapped word in what a service answered both stay in the line,
    rather than being read as a style tag or an emoji code and replaced.
    """
    rendered = console.render_str(
        "rejected the login the urs.earthdata.nasa.gov entry in ~/.netrc supplies "
        "([bold] :x: 401 Unauthorized)"
    )

    assert rendered.spans == []
    assert "[bold]" in rendered.plain
    assert ":x:" in rendered.plain


def test_the_error_console_writes_to_standard_error():
    """
    Asserts that the error console writes to standard error and the console
    to standard output, so a failure line stays apart from what a command
    prints.
    """
    assert (app.console.stderr, app.error_console.stderr) == (False, True)


@mark.parametrize("name", list(terminal.styles))
def test_both_consoles_print_in_the_terminals_styles(console: Console, name: str):
    """
    Asserts that both consoles the app carries resolve each style the
    terminal declares to the style its palette gives it, so every line a
    command prints takes the one look.
    """
    assert console.get_style(name) == terminal.theme.styles[name]


def test_the_help_imports_none_of_the_analysis_stack():
    """
    Asserts that `tidemark --help` imports none of the packages a command
    reads only once it runs, nor any the command line's own libraries load
    only once a line reads them, since an interpreter of the environment
    loads each import where a line first reads it, unless a module of one of
    the packages `EAGER` names in `tidemark.tooling.startup.imports` makes
    it.
    """
    help = loaded("from tidemark.tooling.cli import app; app(['--help'])")

    assert "tidemark.tooling.cli.fetch" in help
    assert {
        "asyncio", "dotenv", "earthaccess", "hamilton", "netCDF4", "numpy", "pandas",
        "pandera", "polars", "pyarrow", "pygments", "requests", "scipy", "xarray"
    }.isdisjoint(help)


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
