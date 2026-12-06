"""
Holds the checks on what the tasks run and write, meaning `RenderCheck`
on the files `docs:render` writes, `SyncCheck` on the lockfile behind each
command a task or a script under `.mise/bin/` runs, and `TaskCheck`, which
runs `mise tasks validate`.
"""

from collections.abc import Iterator
from itertools       import chain
from more_itertools  import filter_map, unique
from pathlib         import Path
from pydantic        import Field
from pydantic_core   import from_json
from subprocess      import run

from tidemark.site.docs.inventory  import Outputs
from tidemark.tooling.repo.checks  import Check
from tidemark.tooling.repo.schemas import Finding


class RenderCheck(Check):
    """
    Every file `docs:render` writes still matches the declaration it
    is rendered from, so a column renamed in a schema reaches the page
    documenting it and a label added to the registry reaches the table
    `.github/CONTRIBUTING.md` carries.
    """

    outputs: Outputs = Field(default_factory=lambda data: Outputs.shipped(data["tree"]))
    """
    The files the check reads, every file the task writes by default, with
    the task listing read through the check's own `tree`.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each output that has drifted from its declaration, and the
        error an output raises where it cannot be read, such as a page
        carrying no single ordered pair of markers, so a broken page is
        never read as drift.
        """
        for output in self.outputs:
            try:
                if output.drift:
                    yield from output.findings
            except (OSError, ValueError) as error:
                yield Finding(file=output.page, message=str(error))


class SyncCheck(Check):
    """
    Every `uv run` a task or a script under `.mise/bin/` invokes,
    whether the task is a file under `.mise/tasks/` or declared inline in
    `.mise/config.toml`, opens its arguments on `--exact --locked`, which a
    script declaring its own dependencies follows with `--script`, so no `uv
    run` call keeps a package its lockfile no longer declares. Every `bun
    install` carries `--frozen-lockfile` or `--lockfile-only`, and no task
    or script runs `bunx`, so the site's tools come from `bun.lock` alone.

    The `hooks:hook` task is the one exemption, opening its `uv run` on
    `--no-sync` so a lockfile lagging its manifest never fails the hook, per
    `.claude/docs/ci.md`.
    """

    def filed(self) -> Iterator[Finding]:
        """
        Names each command `unsynced` reports at its line in a script under
        `.mise/bin/` or in a task file, reading each line `scripted` yields.
        """
        for path in [*self.tree.scripts, *self.tree.task_files]:
            for number, line in self.scripted(path):
                if message := self.unsynced(line):
                    yield Finding(file=path, line=number, message=message)

    def inlined(self) -> Iterator[Finding]:
        """
        Names each command `unsynced` reports under the name of a task
        `.mise/config.toml` declares inline, whose `run` is read, leaving
        out the `hooks:hook` task, which runs `uv run --no-sync`.
        """
        for name, task in self.tree.tasks.items():
            if not task.file and name != "hooks:hook":
                lines = "\n".join(task.run).splitlines()
                for message in unique(filter_map(self.unsynced, lines)):
                    yield Finding(
                        file    = task.declared,
                        message = f"the {name} task {message}"
                    )

    def scan(self) -> Iterator[Finding]:
        """
        Names each command `filed` and `inlined` report.
        """
        yield from chain(self.filed(), self.inlined())

    def scripted(self, path: Path) -> Iterator[tuple[int, str]]:
        """
        Reads the number and the text of every line in `path` that a shell
        runs, meaning its shebang and, where `Tree.shell` reads that shebang
        as handing the file to a shell, each line of its body.
        """
        lines = self.tree.read(path).splitlines()
        yield from enumerate(lines if self.tree.shell(path) else lines[:1], start=1)

    def unsynced(self, line: str) -> str | None:
        """
        Names what `line` runs outside its lockfile.

        The line is read as bash, so an invocation behind a `&&`, a `||`, an
        `exec`, a `mise x --`, or a substitution is one these rules match.

        A `uv run` opens its arguments on `--exact --locked`, which covers a
        call missing a flag and a call placing one after the command, where
        uv passes the flag on to that command. A script declaring its own
        dependencies follows the pair with `--script` and reads the lockfile
        `lock:sync` writes beside it, so `--locked` fails the call where
        that lockfile is missing or lags the script's inline metadata.

        A `bun install` carries `--frozen-lockfile` or `--lockfile-only`,
        where a bare one would resolve the manifest afresh while installing,
        and only `lock:sync` resolves, writing the lockfile alone. No
        line runs `bunx`, and a task runs a tool from `node_modules/.bin`
        instead. A `bun add`, `install`, `outdated`, or `update` carries
        `--minimum-release-age`, which holds a new release back as
        `exclude-newer` does for uv. Where `node_modules` lacks the tool,
        `bunx` downloads its newest release, and `bunx --no-install` runs
        the copy an earlier download left in bun's temporary directory.

        Returns:
            The rule the line breaks, or `None` where it runs nothing these
            rules cover.
        """
        for args in self.tree.invoked(line):
            if args[:2] == ("uv", "run") and args[2:4] != ("--exact", "--locked"):
                return "runs uv without --exact --locked as its first arguments"
            if args[:2] == ("bun", "install") and {
                "--frozen-lockfile", "--lockfile-only"
            }.isdisjoint(args):
                return (
                    "installs through bun without --frozen-lockfile or "
                    "--lockfile-only"
                )
            if args[:1] == ("bun",) and args[1:2] in (
                ("add",),
                ("install",),
                ("outdated",),
                ("update",)
            ) and not any(
                arg.startswith("--minimum-release-age=") for arg in args
            ):
                return "resolves through bun without --minimum-release-age"
            if args[:1] == ("bunx",):
                return "runs a tool through bunx rather than from node_modules/.bin"

        return None


class TaskCheck(Check):
    """
    Every task passes `mise tasks validate`, so no alias is shared and no
    dependency names a task that does not exist.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each error `mise tasks validate` finds across the task tree,
        and passes each warning it finds on as a warning.
        """
        validation = run(
            ["mise", "tasks", "validate", "--json"],
            capture_output = True,
            text           = True
        )
        if not validation.stdout:
            silent = "mise tasks validate wrote no report"
            yield Finding(message=validation.stderr.strip() or silent)
            return

        for issue in from_json(validation.stdout)["issues"]:
            message = f"{issue['task']}: {issue['message']}"
            if details := issue.get("details"):
                message = f"{message} ({details})"
            yield Finding(
                level   = "error" if issue["severity"] == "error" else "warning",
                message = message
            )
