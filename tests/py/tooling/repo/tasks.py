"""
Pins what the checks on the tasks and the scripts under `.mise/bin/` read,
meaning the outputs and the pages the render check reads and how it tells
a page it cannot read from one that has drifted, the lines a shell runs and
the file each sync finding names, and what `mise tasks validate` reports.
"""

from common.audit      import Copy
from functools         import partial
from json              import dumps
from pathlib           import Path
from pytest            import Config, MonkeyPatch, mark, param
from pytest_subprocess import FakeProcess

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.docs.outputs      import Document, Footnotes, Output, Region
from tidemark.site.identity.marks    import Marks
from tidemark.tooling.repo.tasks     import RenderCheck, SyncCheck, TaskCheck

pytestmark = mark.reads("**/.gitattributes", lists=["**/*.json", "**/*.md"])


@mark.parametrize(
    "page, reported",
    [
        param(
            "<!-- tidemark-stations -->\n\nstale\n\n<!-- /tidemark-stations -->\n",
            "::error file={page}::the stations region has drifted",
            id = "a-drifted-region"
        ),
        param(
            "<!-- tidemark-stations -->\n\nfresh\n\n<!-- /tidemark-stations -->\n",
            "",
            id = "a-current-region"
        ),
        param(
            "a page that lost its markers\n",
            "::error file={page}::{page} carries no single ordered pair",
            id = "a-page-without-its-markers"
        )
    ]
)
def test_the_render_check_tells_a_broken_page_apart_from_a_stale_one(
    page     : str,
    reported : str,
    tmp_path : Path
):
    """
    Asserts that the render check reports a drifted region with the
    annotation the render task prints for it, a current region with nothing,
    and a page missing its markers with the error reading it raised, so a
    broken page is never reported as drift.
    """
    written = tmp_path / "stations.md"
    written.write_text(page, encoding="utf-8")

    annotations = [finding.annotation for finding in RenderCheck(
        outputs = [Region(name="stations", page=written, rendered=lambda: "fresh")]
    ).scan()]

    assert len(annotations) == bool(reported)
    assert "".join(annotations).startswith(reported.format(page=written))


def test_the_render_check_names_a_declaration_it_cannot_open(tmp_path: Path):
    """
    Asserts that an output whose declaration cannot be opened is reported
    with the error opening it raised, as an annotation on the output's page.
    """
    page    = tmp_path / "stations.md"
    missing = tmp_path / "absent.toml"
    page.write_text(
        "<!-- tidemark-stations -->\n\n<!-- /tidemark-stations -->\n",
        encoding = "utf-8"
    )
    region = Region(name="stations", page=page, rendered=missing.read_text)

    assert [finding.annotation for finding in RenderCheck(outputs=[region]).scan()] == [
        f"::error file={page}::[Errno 2] No such file or directory: '{missing}'"
    ]


def test_the_render_check_names_a_key_naming_no_entry_at_its_page(
    references : Bibliography,
    tmp_path   : Path
):
    """
    Asserts that a page citing a key with no entry is reported as an error
    on that page naming the key and its line, rather than as drift the task
    could rewrite.
    """
    page = tmp_path / "cited.md"
    page.write_text("One[^zhu2099].\n", encoding="utf-8")
    notes = Footnotes(bibliography=references, name="footnotes", page=page)

    assert [finding.annotation for finding in RenderCheck(outputs=[notes]).scan()] == [
        f"::error file={page}::line 1: zhu2099 names no entry in "
        "src/tidemark/site/citations/tables/references.bib"
    ]


@mark.parametrize(
    "edited, findings",
    [param(False, 0, id="as-drawn"), param(True, 1, id="a-hex-edited-by-hand")]
)
def test_the_render_check_names_a_mark_edited_by_hand(
    edited   : bool,
    findings : int,
    tmp_path : Path
):
    """
    Asserts the render check passes a mark's file as the marks draw it and
    names the file once a hex in it has been edited by hand.
    """
    drawn = partial(Marks().file, "docs/assets/identity/logo.svg")
    logo  = tmp_path / "logo.svg"
    logo.write_text(drawn().replace("#5069ad", "#5069ae") if edited else drawn())

    assert len(
        list(
            RenderCheck(
                outputs = [Document(
                    name     = "logo",
                    page     = logo,
                    rendered = drawn
                )]
            ).scan()
        )
    ) == findings


def test_the_render_check_reads_every_output_the_task_writes(
    monkeypatch  : MonkeyPatch,
    outputs      : tuple[Output, ...],
    pytestconfig : Config
):
    """
    Asserts the check reads every output the render task writes unless a
    case hands it others, so an output added to the listing is audited with
    no second edit.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    assert [output.name for output in RenderCheck().outputs] == [
        output.name for output in outputs
    ]


@mark.parametrize(
    "text, lines",
    [
        param("", [], id="empty-task"),
        param(
            "#!/usr/bin/env -S bash -euo pipefail\n\nuv run x\n",
            [(1, "#!/usr/bin/env -S bash -euo pipefail"), (2, ""), (3, "uv run x")],
            id = "bash-task"
        ),
        param(
            '#!/usr/bin/env -S uv run --exact --locked\n"""\nuv run x\n"""\n',
            [(1, "#!/usr/bin/env -S uv run --exact --locked")],
            id = "python-task"
        ),
        param(
            "#!/bin/sh\nexec uv run x\n",
            [(1, "#!/bin/sh"), (2, "exec uv run x")],
            id = "sh-script"
        ),
        param(
            "#!/usr/bin/env zsh\nuv run x\n",
            [(1, "#!/usr/bin/env zsh"), (2, "uv run x")],
            id = "zsh-script"
        ),
        param(
            '#!/usr/bin/env python3\n"""\nuv run x\n"""\n',
            [(1, "#!/usr/bin/env python3")],
            id = "python-by-name"
        ),
        param(
            "#!/usr/bin/env\nuv run x\n",
            [(1, "#!/usr/bin/env")],
            id = "shebang-naming-no-program"
        ),
        param(
            "#!/usr/bin/env fish\nuv run x\n",
            [(1, "#!/usr/bin/env fish")],
            id = "shell-no-interpreter-declares"
        )
    ]
)
def test_the_sync_check_reads_the_lines_a_shell_runs(
    lines    : list[tuple[int, str]],
    text     : str,
    tmp_path : Path
):
    """
    Asserts that `scripted` yields each line of a bash task, a POSIX `sh`
    script, or a zsh one with its line number, and only the shebang of a
    Python task, whose body no shell runs, of a shebang naming no program,
    or of a script for a shell `Interpreter` does not declare, and nothing
    for an empty task.
    """
    task = tmp_path / "task"
    task.write_text(text, encoding="utf-8")

    assert list(SyncCheck().scripted(task)) == lines


@mark.parametrize(
    "line, message",
    [
        param(
            "bun add --exact vue",
            "resolves through bun without --minimum-release-age",
            id = "add"
        ),
        param(
            "bun outdated",
            "resolves through bun without --minimum-release-age",
            id = "outdated"
        ),
        param(
            "bun update --lockfile-only",
            "resolves through bun without --minimum-release-age",
            id = "update"
        ),
        param(
            "bun install --lockfile-only",
            "resolves through bun without --minimum-release-age",
            id = "install-behind-another-flag"
        ),
        param(
            "bun update --minimum-release-age=259200", None, id = "aged-update"
        ),
        param("bun run build", None, id = "other-subcommand")
    ]
)
def test_the_sync_check_holds_each_bun_resolution_to_a_release_age(
    line    : str,
    message : str | None
):
    """
    Asserts that a `bun` call that adds, installs, updates, or lists
    outdated packages is refused where it sets no `--minimum-release-age`,
    and that one setting it, or one running another subcommand, passes.
    """
    assert SyncCheck().unsynced(line) == message


@mark.parametrize(
    "stderr, message",
    [
        param("no config\n", "no config", id="error-on-stderr"),
        param("", "mise tasks validate wrote no report", id="nothing-on-stderr")
    ]
)
def test_the_task_check_names_a_validation_that_wrote_no_report(
    fp      : FakeProcess,
    message : str,
    stderr  : str
):
    """
    Asserts that where `mise tasks validate` prints nothing to standard
    output, the task check reports what it printed to standard error, or a
    line saying it wrote no report where standard error is empty too.
    """
    fp.register(["mise", "tasks", "validate", "--json"], returncode=1, stderr=stderr)

    assert [finding.message for finding in TaskCheck().scan()] == [message]


def test_the_sync_check_places_each_finding_in_the_file_declaring_it(audited: Copy):
    """
    Asserts that a finding in a script under `.mise/bin/` names the
    script and the line holding the call, and that one in a task
    `.mise/config.toml` declares inline names that file with no line, so
    each annotation opens where the call is written.
    """
    audited.drift(".mise/bin/tidemark", r"uv run --exact --locked", "uv run --locked")
    audited.drift(
        ".mise/config.toml",
        r"uv run --exact --locked python -m tidemark\.tooling\.repo\.drafts",
        "uv run python -m tidemark.tooling.repo.drafts"
    )

    assert [(finding.file, finding.line) for finding in SyncCheck().scan()] == [
        (Path(".mise/bin/tidemark"), 3),
        (Path(".mise/config.toml"), None)
    ]


def test_the_task_check_passes_on_a_warning_and_fails_on_an_error(fp: FakeProcess):
    """
    Asserts that the task check reports an error `mise tasks validate`
    finds as an error annotation and a warning as a warning annotation,
    each naming its task, with the warning's details in parentheses after
    its message.
    """
    fp.register(
        ["mise", "tasks", "validate", "--json"],
        stdout = dumps(
            {
                "issues": [
                    {
                        "message"  : "is used by multiple tasks",
                        "severity" : "error",
                        "task"     : "a"
                    },
                    {
                        "details"  : "no such file",
                        "message"  : "names a missing source",
                        "severity" : "warning",
                        "task"     : "b"
                    }
                ]
            }
        )
    )

    assert [finding.annotation for finding in TaskCheck().scan()] == [
        "::error::a: is used by multiple tasks",
        "::warning::b: names a missing source (no such file)"
    ]
