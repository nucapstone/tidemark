"""
Declares the records a hook works in, meaning the payload Claude Code sends,
the table `advice.toml` holds, the verdict a hook returns for one request,
and the ledger that drops any advisory the same session and agent already
received.

`Advice.declared` validates the whole table on the first read, so
a malformed entry fails there rather than as a missing key inside a
running hook. The ledger keeps one empty file per advisory key under
`HOOKS_STATE_DIR`, which the mise config points at `.cache/ledger`.
"""

from functools           import cache
from importlib.resources import files
from os       import environ
from pathlib  import Path
from pydantic import BaseModel, Field
from shutil   import rmtree
from tomllib  import loads
from typing   import Self


class Arguments(BaseModel, extra="ignore"):
    """
    The `tool_input` block a tool call carries, holding the fields the hooks
    read off one call and nothing else the tool sends.
    """

    command  : str = ""
    notebook : str = Field(alias="notebook_path", default="")
    skill    : str = ""
    written  : str = Field(alias="file_path", default="")


class Route(BaseModel, extra="forbid", frozen=True):
    """
    One event and tool pair beside the hook module that answers it, where an
    empty tool names an event Claude Code sends with no tool call.
    """

    event  : str
    module : str
    tool   : str = ""


class Rule(BaseModel, extra="forbid", frozen=True):
    """
    One path rule, the advisory a matching file takes beside the globs it
    matches against.
    """

    advice   : str
    patterns : tuple[str, ...]

    def matches(self, relative: Path) -> bool:
        """
        Reports whether `relative` matches any of this rule's globs, where a
        `**` segment matches no directory as readily as several.
        """
        return any(relative.full_match(pattern) for pattern in self.patterns)


class Request(BaseModel, extra="ignore"):
    """
    One payload Claude Code writes to standard input, declaring every field
    a hook reads beside the default each takes when Claude Code leaves it
    out.

    `expansion` reads as a slash command by default, because Claude Code
    sends that field only for an expansion that is something else.
    """

    agent     : str       = Field(alias="agent_id", default="main")
    arguments : Arguments = Field(alias="tool_input", default_factory=Arguments)
    cwd       : Path      = Field(default_factory=Path.cwd)
    event     : str       = Field(alias="hook_event_name", default="")
    expansion : str       = Field(alias="expansion_type", default="slash_command")
    session   : str       = Field(alias="session_id", default="")
    slash     : str       = Field(alias="command_name", default="")
    source    : str       = ""
    tool      : str       = Field(alias="tool_name", default="")

    @property
    def route(self) -> tuple[str, str]:
        """
        Returns the event and tool pair `hooks.route` names a module for.
        """
        return self.event, self.tool


class Ledger(BaseModel, extra="forbid", frozen=True):
    """
    The advisories one agent has already received in one session, recorded
    as an empty file per key under the agent's own directory.
    """

    directory: Path | None = None

    def forget(self):
        """
        Removes this agent's record, so every advisory shows again the next
        time it applies.
        """
        if self.directory is not None:
            rmtree(self.directory, ignore_errors=True)

    @classmethod
    def of(cls, request: Request) -> Self:
        """
        Returns the ledger for the request's agent, carrying no directory
        when either `HOOKS_STATE_DIR` or the session id is missing, which is
        what makes every advisory repeat in a clone that sets neither.
        """
        folder = environ.get("HOOKS_STATE_DIR")

        if not folder or not request.session:
            return cls()

        return cls(directory=Path(folder) / request.session / request.agent)

    def unseen(self, keys: tuple[str, ...]) -> list[str]:
        """
        Returns the keys this agent has not received and records each one as
        received, keeping every key where no directory applies.
        """
        if self.directory is None:
            return list(keys)

        self.directory.mkdir(exist_ok=True, parents=True)
        fresh = []

        for key in keys:
            try:
                (self.directory / key).touch(exist_ok=False)
            except FileExistsError:
                continue
            fresh.append(key)

        return fresh


class Verdict(BaseModel, extra="forbid", frozen=True):
    """
    What one hook decided about one request, as keys into `advice.toml`.

    The `advice` keys index the `[context]` table in display order, and
    `deny` names the one `[deny]` key whose text blocks the call.
    """

    advice : tuple[str, ...] = ()
    deny   : str | None      = None

    def reply(self, request: Request) -> dict | None:
        """
        Returns the JSON reply Claude Code reads for this verdict under
        `request`, meaning a denial carrying its reason or the advisories
        the request's agent has not seen joined into one context, and `None`
        where nothing is left to add.
        """
        if self.deny:
            return {
                "hookSpecificOutput": {
                    "hookEventName"            : request.event,
                    "permissionDecision"       : "deny",
                    "permissionDecisionReason" : Advice.declared().deny[self.deny]
                }
            }
        if fresh := Ledger.of(request).unseen(self.advice):
            return {
                "hookSpecificOutput": {
                    "additionalContext" : " ".join(
                        Advice.declared().context[key] for key in fresh
                    ),
                    "hookEventName"     : request.event
                }
            }

        return None


class Advice(BaseModel, extra="forbid", frozen=True):
    """
    Every advisory, denial reason, and ordered path rule `advice.toml`
    declares, validated as a whole so a key no hook could reach fails on
    load.

    The `context` and `deny` tables hold each advisory's and each denial
    reason's text by its key, `routes` names the module that answers each
    event and tool, `rules` holds the path rules for a file inside the
    repository, and `workspace` holds those for a file in the untracked
    trees beside a bare clone's worktrees.
    """

    context   : dict[str, str]
    deny      : dict[str, str]
    routes    : tuple[Route, ...]
    rules     : tuple[Rule, ...]
    workspace : tuple[Rule, ...]

    @classmethod
    @cache
    def declared(cls) -> Self:
        """
        Returns the table `advice.toml` declares, validated once per process
        rather than at import, so nothing is read until a hook asks for it.
        """
        return cls.model_validate(
            loads(cls.destination().read_text(encoding="utf-8"))
        )

    @classmethod
    def destination(cls) -> Path:
        """
        Returns the path of the `advice.toml` the package ships, read
        through `importlib.resources` so it resolves whether the package is
        installed or reached through the import path.
        """
        return files("hooks") / "advice.toml"

    def matching(self, relative: Path, rules: tuple[Rule, ...]) -> Verdict:
        """
        Returns the advisory of the first rule in `rules` that matches
        `relative`, or no advisory where none of them does.
        """
        matched = next((rule for rule in rules if rule.matches(relative)), None)

        return Verdict(advice=(matched.advice,)) if matched else Verdict()

    def routed(self, request: Request) -> str:
        """
        Returns the hook module named for the request's event and tool, and
        an empty string for a call no module handles.
        """
        found = next(
            (
                route
                for route in self.routes
                if (route.event, route.tool) == request.route
            ),
            None
        )

        return found.module if found else ""
