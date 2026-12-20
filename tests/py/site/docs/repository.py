"""
Pins the records of what the repository declares for itself, covering the
table of the checks `mise doctor project` runs, the label table, the pin
table, and the tasks page beside the command line each task runs.
"""

from collections.abc   import Callable
from common.repo       import MISE, ROOT
from common.tables     import tabulated
from pathlib           import Path
from pytest            import Config, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from tomllib           import loads

from tidemark.site.docs.commands   import Invocation
from tidemark.site.docs.outputs    import Region, Table
from tidemark.site.docs.repository import Doctor, Labels, Pins, Tasks
from tidemark.tooling.cli          import app
from tidemark.tooling.repo.schemas import Task
from tidemark.tooling.repo.tree    import Tree

pytestmark = mark.reads(".mise")

# `PAGE` is the tasks page at the repository root.
PAGE          = ROOT / Tasks().page
type Declarer = Callable[[dict[str, dict]], Tree]


@fixture
def declaring(monkeypatch: MonkeyPatch) -> Declarer:
    """
    Stands the tasks a case names in for the listing `Tree` reads from mise.

    Returns:
        A function taking each task's name beside the fields it sets apart
        from a shown task `.mise/config.toml` declares inline, which returns
        a `Tree` listing those tasks.
    """

    def declare(tasks: dict[str, dict]) -> Tree:
        """
        Lists `tasks` as the tasks every `Tree` reads.
        """
        listing = {
            name: Task(
                aliases     = [],
                depends     = [],
                description = "Runs.",
                file        = None,
                hide        = False,
                name        = name,
                run         = ["true"],
                source      = Path(".mise/config.toml")
            ).model_copy(update=fields)
            for name, fields in tasks.items()
        }
        monkeypatch.setattr(Tree, "tasks", property(lambda self: listing))
        return Tree()

    return declare


@fixture
def rooted(monkeypatch: MonkeyPatch, pytestconfig: Config) -> Path:
    """
    Runs the test from the repository root, where each record reads the
    declaration it sets out, and returns that root.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    return pytestconfig.rootpath


@mark.usefixtures("rooted")
def test_a_group_table_leads_each_task_with_the_shortest_form_a_reader_types(
    subtests: Subtests
):
    """
    Asserts a group's table carries only that group's tasks, leading each
    row with the alias where the task has one and with `mise run` and its
    full name where it has none.
    """
    tasks = Tasks()
    table = tasks.tabled("py")
    rows  = table.splitlines()[2:]

    assert rows

    for row in rows:
        with subtests.test(row=row):
            assert row.split(" | ")[1].startswith("`py:")

    assert "| `mise test` | `py:test` |" in table
    assert "| `mise run data:catalog` | `data:catalog` |" in tasks.tabled("data")


@mark.usefixtures("rooted")
def test_a_hidden_task_reaches_neither_the_list_nor_the_page():
    """
    Asserts a task declaring `hide = true` stays off the page, which is what
    the page's own prose promises, so a task existing for a workflow or a
    hook never reads to a visitor as one to run.
    """
    tasks   = Tasks()
    written = tasks.page.read_text(encoding="utf-8")
    hidden  = [name for name, task in MISE["tasks"].items() if task.get("hide")]
    listed  = [task.name for task in tasks.declared]

    assert hidden
    assert [name for name in hidden if name in listed or f"`{name}`" in written] == []


def test_a_listing_the_audit_already_read_is_tabled_without_listing_again(
    declaring : Declarer,
    fp        : FakeProcess
):
    """
    Asserts that `Tasks` handed the audit's own `Tree` reads the tasks that
    tree listed, leaving a hidden one out, and starts no `mise` process of
    its own.
    """
    tasks = Tasks(tree=declaring({"a:hidden": {"hide": True}, "a:shown": {}}))

    assert ([task.name for task in tasks.declared], len(fp.calls)) == (["a:shown"], 0)


def test_a_python_task_whose_docstring_names_a_subcommand_runs_none(
    declaring : Declarer,
    tmp_path  : Path
):
    """
    Asserts that a Python task whose docstring backticks a subcommand hands
    `tidemark` no line, while a bash task running that subcommand hands on
    its words, so the backticks a shell would read as running the command
    are never read from a Python file.
    """
    python = tmp_path / "python.py"
    shell  = tmp_path / "shell"
    python.write_text(
        '#!/usr/bin/env -S uv run --exact\n"""\nRuns `tidemark catalog`.\n"""\n',
        encoding = "utf-8"
    )
    shell.write_text(
        "#!/usr/bin/env -S bash -euo pipefail\ntidemark catalog\n",
        encoding = "utf-8"
    )

    tree = declaring({"a:python": {"file": python}, "a:shell": {"file": shell}})

    assert Tasks(tree=tree).invocations(app) == [
        Invocation(path=("catalog",), task="a:shell", words=())
    ]


@mark.usefixtures("rooted")
def test_each_task_hands_tidemark_the_line_its_file_runs():
    """
    Asserts only the file of a task a shell runs is read, so a task running
    a subcommand hands on the words after that subcommand's name, and a bash
    task that names a subcommand only inside a message it prints runs none.
    """
    invocations = Tasks().invocations(app)

    assert Invocation(
        path  = ("catalog",),
        task  = "data:catalog",
        words = ("$@",)
    ) in invocations
    assert "data:browse" not in {one.task for one in invocations}


@mark.usefixtures("rooted")
def test_the_checks_table_names_every_check_with_its_hint():
    """
    Asserts the table carries one row per check `.mise/config.toml`
    declares, in the order declared, and that no cell is empty, so a check
    added without a hint never reaches the page as a blank.
    """
    tabulated(
        headers  = "| **Check** | **What It Confirms** | **When It Fails** |",
        keys     = list(MISE["doctor"]["checks"]),
        rendered = Doctor.read().table
    )


@mark.usefixtures("rooted")
def test_the_pin_table_names_every_tool_with_its_version_beside_its_note():
    """
    Asserts the pin table carries one row per tool `.mise/config.toml`
    pins, in the order declared, alphabetical or not, each beside the
    version pinned there and the note the page holds for it, and no row for
    a note whose tool is no longer pinned, so a lift moving a pin reaches
    `docs/pages/reproduce/clone.md` on the next render.
    """
    notes = {f"`{tool}`": f"Note on {tool}" for tool in MISE["tools"]}
    pins  = Pins.read()
    table = pins.table(notes | {"`retired`": "Note on retired"})

    tabulated(
        headers  = "| **Pin** | **Value** | **Note** |",
        keys     = list(MISE["tools"]),
        rendered = table
    )
    assert Table.read(table).rows == [
        [f"`{tool}`", f"`{version}`", f"Note on {tool}"]
        for tool, pin in MISE["tools"].items()
        for version in [pin["version"] if isinstance(pin, dict) else pin]
    ]
    assert [row[0] for row in Table.read(
        Pins(tools=dict(reversed(pins.tools.items()))).table(notes)
    ).rows] == [f"`{tool}`" for tool in reversed(MISE["tools"])]


def test_the_label_table_names_every_label_in_the_order_declared(rooted: Path):
    """
    Asserts the label table carries one row per label the registry at
    `.github/settings.toml` declares, in the order declared, so a label
    added there reaches `.github/CONTRIBUTING.md` without a second edit.
    """
    declared = loads(
        (rooted / ".github/settings.toml").read_text(encoding="utf-8")
    )["labels"]
    table = Labels.read().table

    tabulated(
        headers  = "| **Label** | **Covers** |",
        keys     = [label["name"] for label in declared],
        rendered = table
    )
    assert [row[1] for row in Table.read(table).rows] == [
        label["description"] for label in declared
    ]


def test_the_pin_table_refuses_a_tool_its_page_holds_no_note_for():
    """
    Asserts a tool the page holds no note for stops the render with each
    such tool named, so a pin added to `.mise/config.toml` never reaches the
    page beside an empty note.
    """
    with raises(ValueError, match="holds no note for `gh`, `uv`$"):
        Pins(tools={"bun": "1.4.2", "gh": "2.102.0", "uv": "0.12.23"}).table(
            {"`bun`": "The runner"}
        )


@mark.parametrize(
    "group, heading",
    [
        param("data", "Data", id="spelled-as-its-group"),
        param("gha", "GitHub Actions", id="spelled-apart")
    ]
)
def test_a_group_reads_the_heading_of_the_section_holding_its_table(
    group   : str,
    heading : str
):
    """
    Asserts the heading a group's table sits under is read off the tasks
    page, including one spelled apart from the group's own name.
    """
    assert Tasks(page=PAGE).heading(group) == heading


@mark.parametrize("group", Tasks(page=PAGE).documented)
def test_the_tasks_page_opens_a_section_on_every_group_it_tables(group: str):
    """
    Asserts each group the page tables sits under a heading of its own whose
    prose names the group, so a group reaches the page's prose rather than
    only its table.
    """
    written  = PAGE.read_text(encoding="utf-8")
    opened   = written.partition(Region.marker(f"{Tasks.prefix}{group}"))[0]
    headings = [line for line in opened.splitlines() if line.startswith("### ")]

    assert headings, f"{group} carries no section of its own"
    assert f"`{group}:` group" in opened.rpartition(headings[-1])[2]


@mark.usefixtures("rooted")
def test_the_tasks_page_tables_every_group_a_task_belongs_to():
    """
    Asserts every group a task belongs to is one the page tables, so no
    group is left off it.
    """
    reading = Tasks()

    assert {reading.group_of(task.name) for task in reading.declared} <= set(
        reading.documented
    )
