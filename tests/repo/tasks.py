"""
Pins that each check on the tasks and the scripts under `.mise/bin/` can
still fail, running it over a scratch copy of the files it reads with
one file altered, and that the render check reports a page it cannot read
differently from a page that has drifted.
"""

from common.audit      import Altered, Copy
from json              import dumps
from pathlib           import Path
from pytest            import Config, MonkeyPatch, mark, param
from pytest_subprocess import FakeProcess

from tidemark.citations.schemas import Bibliography
from tidemark.docs.inventory    import Outputs
from tidemark.docs.outputs      import Footnotes, Region
from tidemark.repo.tasks        import RenderCheck, SyncCheck, TaskCheck


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/tasks/data/browse",
                pattern     = r"uv run --exact --locked",
                replacement = "uv run --locked"
            ),
            id = "syncs-inexact"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/bin/tidemark",
                pattern     = r"uv run --exact --locked",
                replacement = "uv run --locked"
            ),
            id = "syncs-script-on-the-path-inexact"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/tasks/gha/summarize.py",
                pattern     = r"uv run --exact --locked --script",
                replacement = "uv run --exact --script"
            ),
            id = "syncs-script-unlocked"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/tasks/gha/summarize.py",
                pattern     = r"-S uv run --exact --locked --script",
                replacement = "-S -u HOME uv run --script"
            ),
            id = "syncs-script-behind-an-env-option"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "the drafts:lint task runs uv without --exact --locked",
                path        = ".mise/config.toml",
                pattern     = r"uv run --exact --locked python -m drafts\.lint",
                replacement = "uv run python -m drafts.lint"
            ),
            id = "syncs-inline-task-inexact"
        ),
        param(
            Altered(
                check   = SyncCheck,
                message = "installs through bun without --frozen-lockfile or "
                "--lockfile-only",
                path        = ".mise/tasks/site/install",
                pattern     = r"bun install --frozen-lockfile",
                replacement = "bun install"
            ),
            id = "syncs-bun-unfrozen"
        ),
        param(
            Altered(
                check   = SyncCheck,
                message = "runs a tool through bunx rather than from node_modules/.bin",
                path    = ".mise/tasks/site/build",
                pattern = r"node_modules/\.bin/vitepress",
                replacement = "bunx --no-install vitepress"
            ),
            id = "syncs-bunx"
        ),
        param(
            Altered(
                check   = SyncCheck,
                message = "installs through bun without --frozen-lockfile or "
                "--lockfile-only",
                path        = ".mise/tasks/lock/check",
                pattern     = r" --frozen-lockfile",
                replacement = ""
            ),
            id = "syncs-bun-unfrozen-inside-a-substitution"
        ),
        param(
            Altered(
                check   = SyncCheck,
                message = "runs a tool through bunx rather than from node_modules/.bin",
                path    = ".mise/tasks/site/test",
                pattern = r"node_modules/\.bin/vitest",
                replacement = "  exec bunx vitest"
            ),
            id = "syncs-bunx-indented-behind-exec"
        ),
        param(
            Altered(
                check   = SyncCheck,
                message = "installs through bun without --frozen-lockfile or "
                "--lockfile-only",
                path        = ".mise/tasks/site/install",
                pattern     = r"bun install --frozen-lockfile --ignore-scripts",
                replacement = "cd docs && bun install"
            ),
            id = "syncs-bun-chained-after-a-cd"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/tasks/data/browse",
                pattern     = r"uv run --exact --locked",
                replacement = "  uv run"
            ),
            id = "syncs-indented"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "runs uv without --exact --locked as its first arguments",
                path        = ".mise/tasks/data/browse",
                pattern     = r"uv run --exact --locked",
                replacement = "mise -C . x -- uv run --locked"
            ),
            id = "syncs-inexact-behind-mise-exec"
        ),
        param(
            Altered(
                check       = SyncCheck,
                message     = "the drafts:lint task runs uv without --exact --locked",
                path        = ".mise/config.toml",
                pattern     = r'"uv run --exact --locked python -m drafts\.lint"',
                replacement = '"""\nuv run --exact --locked python -m drafts.lint\n'
                'uv run pip install x\n"""'
            ),
            id = "syncs-inline-task-body-inexact"
        ),
        param(
            Altered(
                check       = TaskCheck,
                message     = "is used by multiple tasks",
                path        = ".mise/tasks/py/lint",
                pattern     = r'alias       = "lint"',
                replacement = 'alias       = "test"'
            ),
            id = "tasks-alias-shared"
        )
    ]
)
def test_drift_fails_its_check(altered: Altered, audited: Copy):
    """
    Asserts that each case's edit makes the check it names report the
    message it expects.
    """
    assert altered.message in altered.reported(audited)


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


def test_the_render_check_names_a_key_naming_no_entry_at_its_page(tmp_path: Path):
    """
    Asserts that a page citing a key with no entry is reported as an error
    on that page naming the key and its line, rather than as drift the task
    could rewrite.
    """
    page = tmp_path / "cited.md"
    page.write_text("One[^zhu2099].\n", encoding="utf-8")
    notes = Footnotes(bibliography=Bibliography.shipped(), name="footnotes", page=page)

    assert [finding.annotation for finding in RenderCheck(outputs=[notes]).scan()] == [
        f"::error file={page}::line 1: zhu2099 names no entry in docs/references.bib"
    ]


def test_the_render_check_reads_every_output_the_task_writes(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
):
    """
    Asserts the check reads every output the render task writes unless a
    case hands it others, so an output added to the listing is audited with
    no second edit.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    assert [output.name for output in RenderCheck().outputs] == [
        output.name for output in Outputs.shipped()
    ]


def test_the_sync_check_passes_an_inline_task_that_invokes_no_uv(audited: Copy):
    """
    Asserts that an inline task whose body reaches uv nowhere clears the
    check, since the rule holds every `uv run` to the arguments it opens on
    rather than holding every task to being one.
    """
    assert "probe:echo" not in Altered(
        check       = SyncCheck,
        path        = ".mise/config.toml",
        pattern     = r"\Z",
        replacement = '\n[tasks."probe:echo"]\nrun = "echo probe"\n'
    ).reported(audited)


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
        r"uv run --exact --locked python -m drafts\.lint",
        "uv run python -m drafts.lint"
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
