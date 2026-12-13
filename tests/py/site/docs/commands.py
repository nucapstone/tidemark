"""
Pins that the reference reads each subcommand out of a cyclopts app, meaning
its summary, the line its help opens on, what each option accepts, the
worked examples its docstring closes on, and the task whose command line
runs it.
"""

from collections.abc import Mapping
from cyclopts        import App, Group, Parameter
from datetime        import date
from enum            import StrEnum, auto
from pytest          import Config, MonkeyPatch, fixture, mark, param, raises
from re              import MULTILINE, findall, search
from tomllib         import loads
from types           import MappingProxyType
from typing          import Annotated

from tidemark.analysis.pipeline.config import PipelineConfig, Quality, Reference
from tidemark.site.docs.commands       import CommandOption, Commands, Invocation, Subcommand, TaskWrapper
from tidemark.site.docs.outputs        import Output
from tidemark.site.docs.repository     import Tasks
from tidemark.tooling.cli              import app

pytestmark = mark.reads(".mise", "**/.gitattributes", lists=["**/*.json", "**/*.md"])


class Shade(StrEnum):
    """
    The shades the toy app paints in.
    """

    DARK  = auto()
    LIGHT = auto()


def sweep(*, broom: str = "wide"):
    """
    Sweeps every room.

    Args:
        broom: The broom to sweep every room with, from the wide one kept by
               the door to the narrow one kept under the stairs.
    """


def test_a_flag_that_starts_on_comes_to_on_when_left_out():
    """
    Asserts that `shared_pass`, the one flag of `tidemark run` that starts
    on, comes to `On` beside the `--no-shared-pass` that turns it off,
    whereas a flag that starts off comes to `Off`.
    """
    (run,) = [
        one for one in Commands.read(app, []).subcommands if one.name == "tidemark run"
    ]
    lefts = {option.name: option.left for option in run.options if option.flag}

    assert lefts.pop("--shared-pass") == "On"
    assert set(lefts.values()) == {"Off"}


@fixture(scope="module")
def commands() -> Commands:
    """
    Reads the reference of a toy app carrying a group of its own, a command
    it hides from the help, and a task for each subcommand it shows, one
    setting options and forwarding what follows it, and one setting nothing.
    """
    rooms = App(help="Works on the rooms.", name="rooms")
    rooms.command(plan)
    toy = App(default_parameter=Parameter(negative=()), name="paint")
    toy.command(rooms)
    toy.command(sweep)
    toy.command(sweep, name="dust", show=False)

    return Commands.read(
        toy,
        [
            Invocation.read(
                toy,
                task  = "house:plan",
                words = ["rooms", "plan", "$@"]
            ),
            Invocation.read(toy, task="house:sweep", words=["sweep"])
        ]
    )


@fixture(scope="module")
def planned(commands: Commands) -> Subcommand:
    """
    Picks out the toy app's subcommand that takes an option of every kind.
    """
    return commands.subcommands[0]


@fixture(scope="module")
def options(planned: Subcommand) -> Mapping[str, CommandOption]:
    """
    Keys the toy subcommand's options by their own names, in a mapping no
    case can change.
    """
    return MappingProxyType({option.name: option for option in planned.options})


def test_a_reference_lists_every_subcommand_a_reader_can_run(commands: Commands):
    """
    Asserts the reference descends into a group, names each subcommand
    from the command on, and leaves out the help and version flags cyclopts
    answers itself and the command it hides from the help, since a reader
    never meets one there.
    """
    assert [one.name for one in commands.subcommands] == [
        "paint rooms plan", "paint sweep"
    ]


@mark.parametrize(
    "name, accepts, left",
    [
        param("ROOMS", "Text, any number of times", "Optional", id="variadic"),
        param("--coats", "A whole number", "Default `2`", id="whole"),
        param("--dry", "No value", "Off", id="flag"),
        param("--label", "Text", "Default `wall`", id="text"),
        param("--shade", "One of `dark`, `light`", "Default `light`", id="choices"),
        param("--start", "A date, as `YYYY-MM-DD`", "Required", id="date"),
        param("--width", "A number", "Default `1.5`", id="number")
    ]
)
def test_an_option_names_what_it_accepts_and_its_default(
    accepts : str,
    left    : str,
    name    : str,
    options : Mapping[str, CommandOption]
):
    """
    Asserts each kind of option reads in plain words, a closed set naming
    every value it takes, and what it comes to when left out names the
    default the help prints, a flag as off, and a required option as
    required, the same words its table row carries. Only the variadic
    argument is marked as read by its position, and it, the flag, and the
    required option each carry no default.
    """
    assert options[name].accepts == accepts
    assert options[name].left == left
    assert options[name].cells[1:3] == [accepts, left]
    assert options[name].positional == (name == "ROOMS")
    assert (options[name].default is None) == (name in {"--dry", "--start", "ROOMS"})


def test_a_subcommand_reads_its_help_as_the_help_screen_does(planned: Subcommand):
    """
    Asserts a summary written across two lines reads as one sentence, the
    paragraphs beneath it and the worked examples each join onto one line
    per paragraph with the code block kept whole, and the usage names the
    required option before marking where the rest go.
    """
    assert planned.summary == (
        "Plans a coat of paint for each room named, starting on the day the span "
        "opens and going room by room."
    )
    assert planned.description == (
        "Prints each room as it is planned, beside the coats it takes and the "
        "shade they go on in."
    )
    assert planned.examples == (
        "Plan the hall, waiting for each coat to dry:\n\n"
        "```bash\nmise run house:plan -- hall\n```"
    )
    assert planned.usage == "paint rooms plan --start DATE [OPTIONS] [ARGS...]"


@mark.parametrize(
    "words",
    [("--coats", "3", "$@"), ("hall",)],
    ids = ["option", "argument"]
)
def test_a_task_handing_its_subcommand_a_word_of_its_own_is_refused(
    words: tuple[str, ...]
):
    """
    Asserts a task line handing its subcommand an option or an argument of
    its own is refused, since the page shows each task as the bare line a
    reader's words follow.
    """
    with raises(ValueError, match="house:plan hands the subcommand"):
        TaskWrapper.read(
            Invocation(path=("rooms", "plan"), task="house:plan", words=words)
        )


def test_a_task_forwards_only_where_its_line_closes_on_the_shells_arguments(
    commands: Commands
):
    """
    Asserts a line closing on the shell's own arguments forwards what a
    reader types after the task's name, and a line without them forwards
    nothing.
    """
    assert [one.task for one in commands.subcommands] == [
        TaskWrapper(forwards=True, name="house:plan"),
        TaskWrapper(forwards=False, name="house:sweep")
    ]


def test_an_option_carries_the_meaning_each_of_its_values_states(reference: Commands):
    """
    Asserts that an option reading a closed set whose members each state
    a meaning carries every meaning under its value, while one reading a
    closed set whose members state none, or reading a number, carries no
    reading at all.
    """
    [run]      = [one for one in reference.subcommands if one.name == "tidemark run"]
    options    = {option.name: option for option in run.options}
    bands      = {str(band): band.meaning for band in Quality}
    references = {str(one): one.meaning for one in Reference}

    assert options["--quality-flag"].readings == bands
    assert options["--reference"].readings == references
    assert options["--collection-variant"].readings == {}
    assert options["--radius-m"].readings == {}


def test_an_option_reads_its_help_on_one_line(commands: Commands):
    """
    Asserts an option's help written across several lines of its docstring
    reads on one, the form a table cell and the site's panel both hold it
    in.
    """
    broom, = commands.subcommands[1].options

    assert broom.help == (
        "The broom to sweep every room with, from the wide one kept by the door "
        "to the narrow one kept under the stairs."
    )


@mark.parametrize(
    "text, unwrapped",
    [
        param("one\ntwo", "one two", id="paragraph"),
        param("- one\n  more\n- two", "- one more\n- two", id="continued"),
        param("lead:\n\n- one\n- two", "lead:\n\n- one\n- two", id="list"),
        param(
            "say:\n\n```bash\na\n\nb\n```",
            "say:\n\n```bash\na\n\nb\n```",
            id = "code-gap"
        ),
        param("```bash\na\n```\nthen", "```bash\na\n```\nthen", id="after-code"),
        param("say\n```bash\na\n```", "say\n```bash\na\n```", id="before-code"),
        param(
            "```bash\na\n```\n\nsay\nmore:\n\n```bash\nb\n```",
            "```bash\na\n```\n\nsay more:\n\n```bash\nb\n```",
            id = "between-code"
        ),
        param("1. one\n2. two", "1. one\n2. two", id="numbered")
    ]
)
def test_a_docstring_paragraph_joins_onto_one_line(text: str, unwrapped: str):
    """
    Asserts a paragraph wrapped at a docstring's width joins onto one line,
    whereas each item of a list and each line of a code block keeps its own,
    and a paragraph beside a code block joins without reaching into it or
    onto either of its fences.
    """
    assert Subcommand.unwrapped(text) == unwrapped


@mark.parametrize("name", [one.name for one in Commands.read(app, []).subcommands])
def test_each_section_sets_out_what_the_page_promises(name: str, reference: Commands):
    """
    Asserts each subcommand's section opens on its heading, carries the
    paragraphs its help sets beneath the summary, sets the line `--help`
    opens on above the sentence naming the task that runs it, carries a
    table of options wherever the subcommand takes one and says it takes
    none otherwise, and closes on the worked examples its docstring carries.
    """
    header     = "| **Option** | **Accepts** | **Left Out** | **Meaning** |"
    subcommand = next(one for one in reference.subcommands if one.name == name)
    section    = subcommand.section

    assert section.startswith(f"{'#' * 3} `{name}`")
    assert f"```console\n{subcommand.usage}\n```" in section
    assert (header in section) == bool(subcommand.options)
    assert ("It takes no options." in section) != bool(subcommand.options)
    assert subcommand.description in section
    assert section.rstrip().endswith(subcommand.examples)


def test_an_option_with_no_help_of_its_own_takes_its_groups(
    options: Mapping[str, CommandOption]
):
    """
    Asserts an option documented only through the group it sits in carries
    that group's description, since an empty cell reads as an omission.
    """
    assert options["--start"].help == "The days to cover."
    assert options["--start"].cells[3] == "*The days to cover*"


def test_every_subcommand_the_app_carries_works_an_example():
    """
    Asserts every subcommand of the `tidemark` command closes its docstring
    on a worked example, so a subcommand added later reaches the page's
    examples rather than only its table.
    """
    read = Commands.read(app, [])

    assert read.subcommands
    assert [one.name for one in read.subcommands if "```bash" not in one.examples] == []


def test_no_default_the_page_shows_prints_as_a_python_repr():
    """
    Asserts that no option of any subcommand shows a default naming a class
    or an enum member, as the repr of a model or a mapping does, and that
    the `--heads` default reads back through `tomllib` as the setting's own
    default, so a reader can pass it back as a value.
    """
    options = [
        option
        for one in Commands.read(app, []).subcommands
        for option in one.options
    ]
    reprs = [
        (option.name, option.default)
        for option in options
        if option.default and search(r"\w\(|<\w+\.", option.default)
    ]
    shown = next(option.default for option in options if option.name == "--heads")
    read  = PipelineConfig(heads=loads(f"heads = {shown}")["heads"])

    assert reprs == []
    assert read.heads == PipelineConfig.model_fields["heads"].default


@fixture(scope="module")
def reference(pytestconfig: Config) -> Commands:
    """
    Reads the `tidemark` command beside the command line of each task the
    checkout declares, from the repository root, as `docs:render` reads it,
    once for every case below.
    """
    with MonkeyPatch.context() as patch:
        patch.chdir(pytestconfig.rootpath)
        return Commands.read(app, Tasks().invocations(app))


def test_the_commands_page_heads_every_subcommand_and_states_it_once(
    outputs   : tuple[Output, ...],
    reference : Commands
):
    """
    Asserts every subcommand the app carries sits under a heading of its own
    at the level the page's outline lists, and that its summary appears on
    the page once, rather than again in a list above the sections.
    """
    page = next(output for output in outputs if output.name == "commands").committed

    assert findall(r"^### `(.+)`$", page, MULTILINE) == [
        one.name for one in reference.subcommands
    ]
    assert [one.name for one in reference.subcommands if page.count(
        one.summary
    ) != 1] == []


def test_the_commands_read_the_same_while_a_subcommand_runs():
    """
    Asserts the command reads the same while a subcommand sits on cyclopts'
    stack as it does from the root, since cyclopts reads a subcommand's
    usage and defaults through that stack.
    """
    read = Commands.read(app, [])

    with app.app_stack([app, app["cite"]]):
        assert Commands.read(app, []) == read


def test_the_region_heads_every_subcommand_once_in_the_order_help_lists_them(
    reference: Commands
):
    """
    Asserts the region the commands page carries sets out the section of
    every subcommand once, in the order `--help` lists them.
    """
    assert findall(r"^### `(.+)`$", reference.sections, MULTILINE) == [
        one.name for one in reference.subcommands
    ]


def test_the_site_reads_neither_the_description_nor_the_examples(commands: Commands):
    """
    Asserts the file the site reads carries each subcommand's summary,
    usage, options, and task beside the sentence naming that task, and each
    option beside what it comes to when left out, since only the page sets
    out the paragraphs beneath a summary and the worked examples.
    """
    dumped = commands.model_dump()

    assert set(dumped) == {"subcommands"}
    assert set(dumped["subcommands"][0]) == {
        "name", "options", "summary", "task", "usage"
    }
    assert "left" in dumped["subcommands"][0]["options"][0]


def plan(
    *rooms : str,
    start  : Annotated[date, Parameter(group=Group("Span", help="The days to cover."))],
    coats  : int   = 2,
    dry    : bool  = False,
    label  : str   = "wall",
    shade  : Shade = Shade.LIGHT,
    width  : float = 1.5
):
    """
    Plans a coat of paint for each room named, starting on the day the span
    opens and going room by room.

    Prints each room as it is planned, beside the coats it takes and the
    shade they go on in.

    Examples:
        Plan the hall, waiting for
        each coat to dry:

        ```bash
        mise run house:plan -- hall
        ```
    """
