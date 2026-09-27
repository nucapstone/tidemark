"""
Pins the records of what the repository declares for itself, covering the
table of the checks `mise doctor project` runs, the label table, the command
reference and the worked examples on its page, and the task reference.
"""

from common.hooks      import MISE
from common.tables     import tabulated
from pathlib           import Path
from pytest            import Config, MonkeyPatch, fixture
from pytest_subprocess import FakeProcess
from tomllib           import loads as from_toml

from tidemark.cli             import app
from tidemark.docs.repository import Commands, Doctor, Labels, Tasks
from tidemark.docs.targets    import Region
from tidemark.repo.schemas    import Task
from tidemark.repo.tree       import Tree


@fixture
def rooted(monkeypatch: MonkeyPatch, pytestconfig: Config) -> Path:
    """
    Runs the test from the repository root, where each record reads the
    declaration it sets out, and returns that root.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    return pytestconfig.rootpath


def test_a_group_table_leads_each_task_with_the_shortest_form_a_reader_types(
    rooted: Path
):
    """
    Asserts a group's table carries only that group's tasks, leading each
    row with the alias where the task has one and with `mise run` and its
    full name where it has none.
    """
    tasks = Tasks(page=Path("docs/pages/reference/tasks.md"))
    table = tasks.tabled("py")
    rows  = table.splitlines()[2:]

    assert rows
    assert all(row.split(" | ")[1].startswith("`py:") for row in rows)
    assert "| `mise test` | `py:test` |" in table
    assert "| `mise run data:catalog` | `data:catalog` |" in tasks.tabled("data")


def test_a_hidden_task_reaches_neither_the_list_nor_the_page(rooted: Path):
    """
    Asserts a task declaring `hide = true` stays off the page, which is what
    the page's own prose promises, so a task existing for a workflow or a
    hook never reads to a visitor as one to run.
    """
    tasks   = Tasks(page=Path("docs/pages/reference/tasks.md"))
    written = tasks.page.read_text(encoding="utf-8")
    hidden  = [name for name, task in MISE["tasks"].items() if task.get("hide")]
    listed  = [task.name for task in tasks.declared]

    assert hidden
    assert [name for name in hidden if name in listed or f"`{name}`" in written] == []


def test_a_listing_the_audit_already_read_is_tabled_without_listing_again(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `Tasks` handed the audit's own `Tree` reads the tasks that
    tree listed, leaving a hidden one out, and starts no `mise` process of
    its own.
    """
    listing = {
        name: Task(
            aliases     = [],
            depends     = [],
            description = "Runs.",
            file        = None,
            hide        = hide,
            name        = name,
            run         = ["true"],
            source      = Path(".mise/config.toml")
        )
        for name, hide in (("a:hidden", True), ("a:shown", False))
    }
    monkeypatch.setattr(Tree, "tasks", property(lambda self: listing))

    tasks = Tasks(page=Path("docs/pages/reference/tasks.md"), tree=Tree())

    assert ([task.name for task in tasks.declared], len(fp.calls)) == (["a:shown"], 0)


def test_the_checks_table_names_every_check_with_its_hint(rooted: Path):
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


def test_the_command_reference_names_every_subcommand_in_backticks():
    """
    Asserts the reference opens on the app's own heading and heads a section
    on every subcommand the app registers, each heading's invocation in
    backticks.
    """
    reference = Commands(app).reference
    headings  = [line for line in reference.splitlines() if line.startswith("#")]

    assert headings[0] == "### `tidemark`"
    assert all(
        any(heading.endswith(f"`tidemark {name}`") for heading in headings)
        for name in app
        if not name.startswith("-")
    )


def test_the_command_reference_reads_the_same_while_a_subcommand_runs():
    """
    Asserts the reference renders the same text while a subcommand sits
    on cyclopts' stack as it does from the root, since cyclopts renders an
    app's own usage block or leaves it out depending on how deep that stack
    is.
    """
    reference = Commands(app).reference

    with app.app_stack([app, app["cite"]]):
        assert Commands(app).reference == reference


def test_the_commands_page_works_an_example_for_every_subcommand(rooted: Path):
    """
    Asserts the hand-written half of the command page works an example for
    every subcommand the app registers, so a subcommand added later reaches
    the page's prose rather than only the block the task renders.
    """
    examples = Path("docs/pages/reference/commands.md").read_text(
        encoding = "utf-8"
    ).partition("## Worked Examples")[2]
    registered = [name for name in app if not name.startswith("-")]

    assert registered
    assert [name for name in registered if f"`tidemark {name}`" not in examples] == []


def test_the_label_table_names_every_label_in_the_order_declared(rooted: Path):
    """
    Asserts the label table carries one row per label the registry at
    `.github/labels.toml` declares, in the order declared, so a label added
    there reaches `.github/CONTRIBUTING.md` without a second edit.
    """
    declared = from_toml(
        (rooted / ".github/labels.toml").read_text(encoding="utf-8")
    )["labels"]
    header, ruled, *rows = Labels.read().table.splitlines()

    assert (header, ruled) == ("| **Label** | **Covers** |", "|---|---|")
    assert rows == [
        f"| `{label['name']}` | {label['description']} |" for label in declared
    ]


def test_the_tasks_page_opens_a_section_on_every_group_it_tables(rooted: Path):
    """
    Asserts every group a task belongs to is one the page tables, and that
    each of those sits under a heading of its own, so a group reaches the
    page's prose rather than only its table and no group is left off it.
    """
    reading = Tasks(page=Path("docs/pages/reference/tasks.md"))
    written = reading.page.read_text(encoding="utf-8")
    tabled  = reading.documented

    assert tabled
    assert {task.name.partition(":")[0] for task in reading.declared} <= set(tabled)

    for group in tabled:
        opened   = written.partition(Region.marker(f"tasks-{group}"))[0]
        headings = [line for line in opened.splitlines() if line.startswith("### ")]

        assert headings, f"{group} carries no section of its own"
        assert f"`{group}:` group" in opened.rpartition(headings[-1])[2]
