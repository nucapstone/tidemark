"""
Holds what the hook and task test modules share, meaning the repository
root the hooks resolve, the `.mise/config.toml` under it read once, the
`Command` record that runs a task or a check it declares the way mise runs
it, the hook package's folder, a scratch directory outside the checkout,
the `assistant` builder of one transcript line reporting input tokens,
`frontmatter`, which reads the block an instruction file opens on, the
`Project` record that poses a session's transcript and the handoff folder
beside it, and the `Payload` record that builds one Claude Code payload per
hook event, reads it as the record every hook reads, and reports what the
hooks make of it.

A case names a payload rather than a hook, because `Payload.verdict` routes
through the same table `hooks.route` reads, so a payload wired to the wrong
module fails here rather than passing against a hook called directly.
"""

from dataclasses import dataclass
from functools   import cached_property
from importlib   import import_module
from json        import dumps
from os          import environ
from pathlib     import Path
from shlex       import split
from subprocess  import CompletedProcess, run as spawn
from tomllib     import loads
from typing      import Self
from yaml        import safe_load_all

from hooks.paths    import Checkout
from hooks.protocol import Advice, Request, Verdict

ROOT    = Checkout.repository()
MISE    = loads((ROOT / ".mise" / "config.toml").read_text(encoding="utf-8"))
PACKAGE = ROOT / ".claude" / "hooks"
SCRATCH = Path("/tmp/tidemark-scratch.abc123")


def assistant(fresh: int, cached: int = 0, caching: int = 0, **fields: object) -> dict:
    """
    Builds an assistant line reporting `fresh`, `cached`, and `caching`
    input tokens, beside any other top-level `fields`.
    """
    return {
        "type"    : "assistant",
        "message" : {
            "usage": {
                "cache_creation_input_tokens" : caching,
                "cache_read_input_tokens"     : cached,
                "input_tokens"                : fresh
            }
        }
    } | fields


def frontmatter(path: Path) -> dict:
    """
    Reads the YAML block the instruction file at `path` opens on.
    """
    return next(safe_load_all(path.read_text(encoding="utf-8")))


@dataclass(frozen=True)
class Command:
    """
    The body of one task or doctor check in `.mise/config.toml`, which runs
    through the interpreter a shebang on its first line names, and otherwise
    through `sh -o errexit -c`, the shell mise runs a check through.
    """

    run: str

    @property
    def interpreter(self) -> list[str]:
        """
        Reads the words that start the body off its shebang, followed by
        `-c`, and falls back on `sh -o errexit -c` where it opens on none.
        """
        if self.shebang is None:
            return ["sh", "-o", "errexit", "-c"]
        return [*split(self.shebang), "-c"]

    @property
    def shebang(self) -> str | None:
        """
        Reads the interpreter line the body opens on without its `#!`, or
        nothing where the body opens on no shebang.
        """
        first = self.run.partition("\n")[0]
        return first.removeprefix("#!") if first.startswith("#!") else None

    @classmethod
    def checks(cls) -> dict[str, Self]:
        """
        Reads every doctor check `.mise/config.toml` declares, keyed by
        its name.
        """
        return {name: cls(
            check["run"]
        ) for name, check in MISE["doctor"]["checks"].items()}

    def ran(self, cwd: Path) -> CompletedProcess:
        """
        Runs the body from `cwd`, with `MISE_PROJECT_ROOT` naming that
        directory the way mise names it.
        """
        return spawn(
            [*self.interpreter, self.run],
            capture_output = True,
            cwd            = cwd,
            env            = environ | {"MISE_PROJECT_ROOT": str(cwd)},
            text           = True
        )

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads the task file at `path`, whose shebang names the interpreter
        that runs it.
        """
        return cls(path.read_text(encoding="utf-8"))

    @classmethod
    def tasks(cls) -> dict[str, Self]:
        """
        Reads every inline task `.mise/config.toml` declares, keyed by its
        name, leaving out a block carrying no `run`, which configures the
        file task of its name rather than declaring one.
        """
        return {
            name: cls(
                task["run"]
            ) for name, task in MISE["tasks"].items() if "run" in task
        }


@dataclass(frozen=True)
class Project:
    """
    A posed folder in Claude Code's own directory for the project, holding
    this session's transcript, any other session's, and the handoff folder
    beside them.
    """

    root: Path

    @property
    def folder(self) -> Path:
        """
        Names the handoff folder beside the transcripts.
        """
        return self.root / "handoff"

    @property
    def transcript(self) -> Path:
        """
        Names this session's transcript, which the fixture creates empty.
        """
        return self.root / "own.jsonl"

    def cleared(self, session: str, *lines: str) -> Path:
        """
        Writes the record of the last clear of `session` as `lines`, one
        value to a line, the way `Handoff.record` writes it.
        """
        path = self.folder / "clears" / session
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text("\n".join(lines), encoding="utf-8")

        return path

    def handed(self, name: str, written: str = "") -> Path:
        """
        Writes the handoff file of the session `name` as the header table,
        its `Written` row holding `written`, or carrying no such row where
        `written` is empty.
        """
        rows = [
            "| Header | Value |", "|---|---|",
            f"| Session | {name} |",
            *([f"| Written | {written} |"] if written else [])
        ]
        path = self.folder / f"{name}.md"
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text("\n".join(rows) + "\n", encoding="utf-8")

        return path

    def logged(self, name: str, *entries: dict) -> Path:
        """
        Writes the transcript `name` beside this session's, one JSON line
        per entry in `entries`.
        """
        path = self.root / name
        path.write_text(
            "".join(f"{dumps(entry)}\n" for entry in entries),
            encoding = "utf-8"
        )

        return path

    def started(self, source: str, title: str = "tidemark") -> Payload:
        """
        Builds the `SessionStart` payload of the session `s2` starting from
        `source`, titled `title` and naming this session's transcript.
        """
        return Payload.session(
            source,
            identifier      = "s2",
            session_title   = title,
            transcript_path = str(self.transcript)
        )

    def typed(self, session: str = "s2") -> Payload:
        """
        Builds the `UserPromptExpansion` payload of the session `session`
        typing `/handoff` with no argument, naming this session's
        transcript.
        """
        return Payload.slash(
            "handoff",
            args            = "",
            session_id      = session,
            transcript_path = str(self.transcript)
        )


@dataclass(frozen=True)
class Payload:
    """
    Holds one Claude Code hook payload beside the verdict the hook it routes
    to returns for it.
    """

    body: dict[str, object]

    @cached_property
    def request(self) -> Request:
        """
        Parses this payload as the record every hook reads, through the same
        validation `hooks.route` runs.
        """
        return Request.parsed(self.body)

    @property
    def route(self) -> str:
        """
        Finds the hook module `advice.toml` names for this payload's event
        and tool.
        """
        return Advice.declared().routed(self.request)

    @classmethod
    def bash(cls, command: str, cwd: Path) -> Self:
        """
        Builds a `Bash` payload running `command` from `cwd`.
        """
        return cls.tool_call("Bash", {"command": command}, cwd=str(cwd))

    def context(self, *keys: str) -> str | None:
        """
        Delivers the `[context]` entries `keys` names under this payload,
        recording them as delivered the way `hooks.route` does.

        Returns:
            The context the reply adds, or `None` when it adds nothing.
        """
        reply = Verdict(advice=keys).delivered(self.request)

        return reply and reply["hookSpecificOutput"]["additionalContext"]

    @classmethod
    def edit(cls, path: Path, tool: str = "Edit") -> Self:
        """
        Builds an `Edit` payload for `path`, or the `Write` or
        `NotebookEdit` one `tool` names, under the input field that tool
        writes its path to.
        """
        written = "notebook_path" if tool == "NotebookEdit" else "file_path"

        return cls.tool_call(tool, {written: str(path)})

    @classmethod
    def from_agent(cls, **fields: str) -> Self:
        """
        Builds the bare `PreToolUse` payload of one session's main agent,
        beside any other top-level `fields` such as `agent_id`, so a ledger
        case poses a second agent or a second session.
        """
        return cls({"hook_event_name": "PreToolUse", "session_id": "s1"} | fields)

    @classmethod
    def prompt(cls, **fields: str) -> Self:
        """
        Builds a `UserPromptSubmit` payload for a typed prompt, beside any
        other top-level `fields` such as `transcript_path`.
        """
        return cls({"hook_event_name": "UserPromptSubmit", "prompt": "next"} | fields)

    def reply(self, verdict: Verdict) -> dict | None:
        """
        Renders the reply Claude Code reads for `verdict` under this
        payload.
        """
        return verdict.reply(self.request)

    @classmethod
    def session(
        cls,
        source     : str = "startup",
        *,
        identifier : str = "",
        **fields   : str
    ) -> Self:
        """
        Builds a `SessionStart` payload from `source`, carrying a session
        id when `identifier` names one, beside any other top-level `fields`
        such as `session_title` or `transcript_path`.
        """
        return cls(
            {
                "hook_event_name" : "SessionStart",
                "source"          : source
            } | ({"session_id": identifier} if identifier else {}) | fields
        )

    @classmethod
    def skill(cls, name: str, *, args: str = "", **fields: str) -> Self:
        """
        Builds a `Skill` payload running the skill `name` with `args`,
        beside any other top-level `fields` such as `transcript_path`.
        """
        return cls.tool_call("Skill", {"args": args, "skill": name}, **fields)

    @classmethod
    def slash(
        cls,
        name     : str,
        *,
        args     : str = "12",
        kind     : str = "slash_command",
        **fields : str
    ) -> Self:
        """
        Builds a `UserPromptExpansion` payload for typing `/name args`,
        beside any other top-level `fields` such as `transcript_path`.
        """
        return cls(
            {
                "command_args"    : args,
                "command_name"    : name,
                "expansion_type"  : kind,
                "hook_event_name" : "UserPromptExpansion",
                "prompt"          : f"/{name} {args}"
            } | fields
        )

    @classmethod
    def tool_call(cls, tool: str, tool_input: dict, **fields: str) -> Self:
        """
        Builds a `PreToolUse` payload calling `tool` with `tool_input`,
        beside any other top-level `fields` such as `cwd`.
        """
        return cls(
            {
                "hook_event_name" : "PreToolUse",
                "tool_input"      : tool_input,
                "tool_name"       : tool
            } | fields
        )

    def verdict(self) -> Verdict:
        """
        Runs the hook module this payload routes to and returns the verdict
        it decides, recording nothing in the ledger.
        """
        return import_module(f"hooks.{self.route}").run(self.request)
