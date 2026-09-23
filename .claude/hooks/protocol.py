"""
Declares the records the hooks share, meaning the payload Claude Code sends,
the table `advice.toml` holds, the verdict a hook returns for one request,
and the ledger that drops any advisory the same session and agent already
received.

Every record is a frozen dataclass, where `Request.parsed` rejects a
payload field a hook reads that holds anything other than a string.
`Advice.declared` validates the whole table on the first read, so
a malformed entry fails there rather than as a missing key inside a
running hook. The ledger keeps one empty file per advisory key under
`HOOKS_STATE_DIR`, which the mise config points at `.cache/ledger`.
"""

from dataclasses import dataclass, field
from functools   import cache
from json        import dumps
from os          import environ
from pathlib     import Path
from shutil      import rmtree
from tomllib     import loads
from typing      import Self


def text(block: dict, key: str, missing: str) -> str:
    """
    Returns the string `block` holds under `key`, or `missing` where the key
    is absent, and raises a `ValueError` for a value of any other type, so a
    malformed payload fails on read rather than inside a running hook.
    """
    value = block.get(key, missing)

    if not isinstance(value, str):
        raise ValueError(f"the payload's {key} is not a string")

    return value


@dataclass(frozen=True)
class Arguments:
    """
    The `tool_input` block a tool call carries, holding the fields the hooks
    read off one call and nothing else the tool sends.
    """

    command  : str = ""
    notebook : str = ""
    skill    : str = ""
    written  : str = ""

    @classmethod
    def parsed(cls, block: dict) -> Self:
        """
        Returns the fields the hooks read off `block`, under the names
        Claude Code writes them with, ignoring every other field.
        """
        return cls(
            command  = text(block, "command", ""),
            notebook = text(block, "notebook_path", ""),
            skill    = text(block, "skill", ""),
            written  = text(block, "file_path", "")
        )


@dataclass(frozen=True)
class Route:
    """
    One event and tool pair beside the hook module `hooks.route` runs for
    it, where an empty tool names an event Claude Code sends with no tool
    call.
    """

    event  : str
    module : str
    tool   : str = ""


@dataclass(frozen=True)
class Rule:
    """
    One path rule, the advisory or the denial a matching file takes beside
    the globs it matches against, where `deny` names a `[deny]` key and
    blocks the call rather than adding context.
    """

    patterns : tuple[str, ...]
    advice   : str        = ""
    deny     : str | None = None

    def __post_init__(self):
        """
        Rejects a rule naming neither an advisory nor a denial, and one
        naming both, so a rule reaching no `[context]` or `[deny]` entry
        fails on load rather than as a missing key inside a running hook.
        """
        if bool(self.advice) == bool(self.deny):
            raise ValueError("a rule names either an advice key or a deny key")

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


@dataclass(frozen=True)
class Request:
    """
    One payload Claude Code writes to standard input, declaring every field
    a hook reads beside the default each takes when Claude Code leaves it
    out.

    `expansion` reads as a slash command by default, because Claude Code
    sends that field only for an expansion that is something else.
    """

    agent     : str       = "main"
    arguments : Arguments = field(default_factory=Arguments)
    cwd       : Path      = field(default_factory=Path.cwd)
    event     : str       = ""
    expansion : str       = "slash_command"
    session   : str       = ""
    slash     : str       = ""
    source    : str       = ""
    tool      : str       = ""

    @property
    def route(self) -> tuple[str, str]:
        """
        Returns the event and tool pair `hooks.route` names a module for.
        """
        return self.event, self.tool

    @classmethod
    def parsed(cls, payload: dict) -> Self:
        """
        Returns the fields the hooks read off `payload`, under the names
        Claude Code writes them with, ignoring every other field.
        """
        return cls(
            agent     = text(payload, "agent_id", "main"),
            arguments = Arguments.parsed(payload.get("tool_input", {})),
            cwd       = Path(payload["cwd"]) if "cwd" in payload else Path.cwd(),
            event     = text(payload, "hook_event_name", ""),
            expansion = text(payload, "expansion_type", "slash_command"),
            session   = text(payload, "session_id", ""),
            slash     = text(payload, "command_name", ""),
            source    = text(payload, "source", ""),
            tool      = text(payload, "tool_name", "")
        )


@dataclass(frozen=True)
class Ledger:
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


@dataclass(frozen=True)
class Verdict:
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


@dataclass(frozen=True)
class Advice:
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

    def __post_init__(self):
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

    @classmethod
    @cache
    def declared(cls) -> Self:
        """
        Returns the table `advice.toml` declares, read and validated on the
        first call rather than at import.
        """
        return cls.parsed(loads(cls.destination().read_text(encoding="utf-8")))

    @classmethod
    def destination(cls) -> Path:
        """
        Returns the path of the `advice.toml` the package ships, which sits
        beside this module.
        """
        return Path(__file__).with_name("advice.toml")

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

    @classmethod
    def parsed(cls, table: dict) -> Self:
        """
        Returns `table` read as this record, building every rule and route
        from its inline table, so a key the record does not declare and
        one it lacks each fail on load, as does a rule or a key reaching
        no entry.
        """
        rules = {
            name: tuple(
                Rule(**rule | {"patterns": tuple(rule["patterns"])})
                for rule in table[name]
            )
            for name in ("anywhere", "rules", "workspace")
        }
        routes = tuple(Route(**route) for route in table["routes"])

        return cls(**table | rules | {"routes": routes})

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
