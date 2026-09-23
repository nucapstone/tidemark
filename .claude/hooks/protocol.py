"""
Declares the records the hooks share, meaning the payload Claude Code sends,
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
from json                import dumps
from os       import environ
from pathlib  import Path
from pydantic import BaseModel, Field, model_validator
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
    One event and tool pair beside the hook module `hooks.route` runs for
    it, where an empty tool names an event Claude Code sends with no tool
    call.
    """

    event  : str
    module : str
    tool   : str = ""


class Rule(BaseModel, extra="forbid", frozen=True):
    """
    One path rule, the advisory or the denial a matching file takes beside
    the globs it matches against, where `deny` names a `[deny]` key and
    blocks the call rather than adding context.
    """

    patterns : tuple[str, ...]
    advice   : str        = ""
    deny     : str | None = None

    def matches(self, relative: Path) -> bool:
        """
        Reports whether `relative` matches any of this rule's globs, where
        a `**` segment matches no directory as readily as several and a
        pattern matches whatever the case, since a file a rule exists to
        catch is one on a case-insensitive filesystem too.
        """
        return any(
            relative.full_match(pattern, case_sensitive=False)
            for pattern in self.patterns
        )

    @model_validator(mode="after")
    def one_outcome(self) -> Self:
        """
        Rejects a rule naming neither an advisory nor a denial, and one
        naming both, so a rule reaching no `[context]` or `[deny]` entry
        fails on load rather than as a missing key inside a running hook.
        """
        if bool(self.advice) == bool(self.deny):
            raise ValueError("a rule names either an advice key or a deny key")

        return self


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

    def record(self, keys: tuple[str, ...]):
        """
        Records each key in `keys` as received by this agent, doing nothing
        where no directory applies.
        """
        if self.directory is None:
            return

        self.directory.mkdir(exist_ok=True, parents=True)

        for key in keys:
            (self.directory / key).touch(exist_ok=True)

    def unseen(self, keys: tuple[str, ...]) -> list[str]:
        """
        Returns the keys this agent has not received, recording nothing and
        keeping every key where no directory applies.
        """
        if self.directory is None:
            return list(keys)

        return [key for key in keys if not (self.directory / key).exists()]


class Verdict(BaseModel, extra="forbid", frozen=True):
    """
    What one hook decided about one request, as keys into `advice.toml`.

    The `advice` keys index the `[context]` table in display order, and
    `deny` names the one `[deny]` key whose text blocks the call.
    """

    advice : tuple[str, ...] = ()
    deny   : str | None      = None

    def delivered(self, request: Request) -> dict | None:
        """
        Prints this verdict's reply as the JSON Claude Code reads and then
        records every advisory it carries as received, returning the reply.
        The ledger is marked after the print, so a failure writing the reply
        leaves the advisory to show again, and a caller that only renders
        through `reply` marks nothing.
        """
        if (reply := self.reply(request)) is not None:
            print(dumps(reply))
            Ledger.of(request).record(self.advice)

        return reply

    @classmethod
    def merged(cls, *verdicts: Self) -> Self:
        """
        Returns one verdict carrying the first denial any of `verdicts`
        names, and otherwise every advisory they carry in the order given
        with a repeat dropped, which is the precedence a hook reading
        several sources applies.
        """
        if deny := next((found.deny for found in verdicts if found.deny), None):
            return cls(deny=deny)

        keys = (key for found in verdicts for key in found.advice)

        return cls(advice=tuple(dict.fromkeys(keys)))

    def reply(self, request: Request) -> dict | None:
        """
        Returns the JSON reply Claude Code reads for this verdict under
        `request`, meaning a denial carrying its reason or the advisories
        the request's agent has not seen joined into one context, and `None`
        where nothing is left to add, recording nothing either way.
        """
        advice = Advice.declared()

        if self.deny:
            decided = {
                "permissionDecision"       : "deny",
                "permissionDecisionReason" : advice.deny[self.deny]
            }
        elif fresh := Ledger.of(request).unseen(self.advice):
            decided = {
                "additionalContext": " ".join(advice.context[key] for key in fresh)
            }
        else:
            return None

        return {"hookSpecificOutput": {"hookEventName": request.event} | decided}


class Advice(BaseModel, extra="forbid", frozen=True):
    """
    Every advisory, denial reason, and ordered path rule `advice.toml`
    declares, validated as a whole so a key no hook could reach fails on
    load.

    The `context` and `deny` tables hold each advisory's and each denial
    reason's text by its key, `routes` names the module for each event and
    tool, `anywhere` holds the rules matched against a whole path wherever
    it sits, `rules` holds those for a file inside any checkout of the
    clone, and `workspace` holds those for a file in the untracked material
    beside a bare clone's worktrees.
    """

    anywhere  : tuple[Rule, ...]
    context   : dict[str, str]
    deny      : dict[str, str]
    routes    : tuple[Route, ...]
    rules     : tuple[Rule, ...]
    workspace : tuple[Rule, ...]

    @classmethod
    @cache
    def declared(cls) -> Self:
        """
        Returns the table `advice.toml` declares, read and validated on the
        first call rather than at import.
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

    @model_validator(mode="after")
    def keys_resolve(self) -> Self:
        """
        Rejects a path rule naming a `[context]` or `[deny]` key the table
        does not carry, so a misspelled key fails on load rather than
        raising inside a running hook, where a raise reads as a non-blocking
        error and leaves the call unguarded.
        """
        rules   = (*self.anywhere, *self.rules, *self.workspace)
        missing = [
            *(
                rule.advice
                for rule in rules
                if rule.advice and rule.advice not in self.context
            ),
            *(rule.deny for rule in rules if rule.deny and rule.deny not in self.deny)
        ]

        if missing:
            raise ValueError(f"rule keys naming no entry: {sorted(missing)}")

        return self

    @staticmethod
    def matching(relative: Path, rules: tuple[Rule, ...]) -> Verdict | None:
        """
        Returns the verdict of the first rule in `rules` that matches
        `relative`, and `None` where none of them does, so a caller reading
        several tables in order can tell a miss from an empty verdict.
        """
        matched = next((rule for rule in rules if rule.matches(relative)), None)

        if matched is None:
            return None

        return (
            Verdict(deny=matched.deny)
            if matched.deny
            else Verdict(advice=(matched.advice,))
        )

    def routed(self, request: Request) -> str:
        """
        Returns the hook module named for the request's event and tool, and
        an empty string for a call no module handles.
        """
        return next(
            (
                route.module
                for route in self.routes
                if (route.event, route.tool) == request.route
            ),
            ""
        )
