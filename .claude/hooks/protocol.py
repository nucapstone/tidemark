"""
Declares the records the hooks share, meaning the payload Claude Code
sends, the table `advice.toml` holds, the verdict a hook returns for one
request, the ledger that drops any advisory the same session and agent
already received, and the handoff folder beside a session's transcript
with the record of each session's last clear it keeps. Every record is a
frozen dataclass. `Request.parsed` rejects a payload field a hook reads
that holds anything other than a string, and `Advice.declared` validates
the whole table on the first read, so a malformed payload or entry fails
as it is read. Claude Code treats an exception inside a running hook as a
non-blocking error and lets the call through unchecked.
"""

from collections import ChainMap
from contextlib  import suppress
from dataclasses import dataclass, field
from datetime    import UTC, datetime, timedelta
from functools   import cache, cached_property
from itertools   import pairwise
from json        import dumps
from os          import environ
from pathlib     import Path
from re          import fullmatch, search
from shutil      import rmtree
from time        import time
from tomllib     import loads
from typing      import ClassVar, Self


def text(block: dict, key: str, missing: str = "") -> str:
    """
    Reads the string `block` holds under `key`, falling back to `missing`
    where the key is absent, and raises a `ValueError` for a value of any
    other type.
    """
    value = block.get(key, missing)

    if not isinstance(value, str):
        raise ValueError(f"the payload's {key} is not a string")

    return value


@dataclass(frozen=True, kw_only=True)
class Arguments:
    """
    The `tool_input` block a tool call carries, holding the fields the
    hooks read off one call and nothing else the tool sends, where `content`
    holds the text a `Write` writes or the replacement an `Edit` makes, and
    `replaced` the text that replacement takes the place of.
    """

    command  : str = ""
    content  : str = ""
    notebook : str = ""
    replaced : str = ""
    skill    : str = ""
    written  : str = ""

    def edited(self, path: Path) -> str:
        """
        Reads each line the call writes in the file at `path` whole, as it
        reads once an `Edit` replaces every occurrence of `replaced` there
        with `content`, falling back to `content` alone for a `Write`, for a
        file that cannot be read, and for one not holding `replaced`.
        """
        parts = []

        with suppress(OSError, UnicodeError):
            parts = path.read_text().split(self.replaced) if self.replaced else []

        return "\n".join(
            head.rpartition("\n")[2] + self.content + tail.partition("\n")[0]
            for head, tail in pairwise(parts)
        ) or self.content

    @classmethod
    def parsed(cls, block: dict) -> Self:
        """
        Reads `block` as this record, taking each field from the key Claude
        Code writes it under and ignoring every other key.
        """
        return cls(
            command  = text(block, "command"),
            content  = text(block, "content") or text(block, "new_string"),
            notebook = text(block, "notebook_path"),
            replaced = text(block, "old_string"),
            skill    = text(block, "skill"),
            written  = text(block, "file_path")
        )


@dataclass(frozen=True, kw_only=True)
class Clear:
    """
    The last clear of one session as its file under the handoff folder's
    `clears/` records it, one value to a line, meaning the UTC time of the
    clear, the transcript the clear left behind, and the title the session
    carried, each an empty string where nothing is recorded.
    """

    at       : str = ""
    previous : str = ""
    title    : str = ""

    @property
    def body(self) -> str:
        """
        Writes the record as the lines its file holds, dropping the empty
        lines it would end on, so a record holding only a time is one line.
        """
        return "\n".join((self.at, self.previous, self.title)).rstrip("\n")

    @property
    def left(self) -> str:
        """
        Says which transcript the clear left behind, or that none was
        recorded, as the sentence each handoff advisory carries.
        """
        if not self.previous:
            return "No previous transcript is recorded for the last clear."

        return f"The last clear left the previous transcript `{self.previous}`."

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads the record the file at `path` holds, stripping each line and
        reading each line the file lacks as an empty string, and returns an
        empty record where the file cannot be read.
        """
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except OSError:
            return cls()

        at, previous, title, *_ = (*map(str.strip, lines), "", "", "")

        return cls(at=at, previous=previous, title=title)


@dataclass(frozen=True, kw_only=True)
class Form:
    """
    The `[form]` table in `advice.toml`, the `scopes` and the `types` a
    commit subject's prefix takes under the conventional form `/commit`
    sets out.
    """

    scopes : tuple[str, ...]
    types  : tuple[str, ...]

    def advisory(self, message: str | None) -> Verdict:
        """
        Builds the advisory naming each part `lacks` names, and an empty
        verdict where it names none.
        """
        return Verdict.naming("form", self.lacks(message), "It lacks")

    def lacks(self, message: str | None) -> list[str]:
        """
        Names each part of the form `message` lacks, in the order the
        message reads, so a title-only message answers for its subject alone
        and a commit giving no message a hook can read answers for nothing.
        The opening word of a description counts as capitalized only where
        it opens on a capital in title case, which leaves an acronym and a
        backticked name lowercase-clean.
        """
        if not message:
            return []

        subject, _, rest   = message.strip().partition("\n")
        prefix             = fullmatch(r"(\w+)(?:\((.*)\))?: (.*)", subject)
        kind, scope, title = prefix.groups() if prefix else ("", None, "")
        lines              = [line for line in rest.splitlines() if line]
        bullets            = [line[2:] for line in lines if line.startswith("- ")]

        return [
            part
            for part, lacking in (
                ("a subject opening on `type: ` or `type(scope): `", not prefix),
                (
                    "a type from the list `/commit` gives",
                    prefix and kind not in self.types
                ),
                (
                    "a scope from the list `/commit` gives",
                    scope and scope not in self.scopes
                ),
                (
                    "a lowercase description after the prefix",
                    title[:1].isupper() and title.partition(" ")[0].istitle()
                ),
                ("a blank line after the subject", rest and not rest.startswith("\n")),
                ("a hyphen opening each body line", len(bullets) < len(lines)),
                (
                    "a capital opening each bullet",
                    any(bullet[:1].islower() for bullet in bullets)
                ),
                ("a second bullet, or a title carrying the lone one", len(lines) == 1)
            )
            if lacking
        ]


@dataclass(frozen=True, kw_only=True)
class Route:
    """
    One event and tool pair beside the hook module `hooks.route` runs for
    it, where an empty tool names an event Claude Code sends with no tool
    call.
    """

    event  : str
    module : str
    tool   : str = ""


@dataclass(frozen=True, kw_only=True)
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
        naming both.
        """
        if bool(self.advice) == bool(self.deny):
            raise ValueError("a rule names either an advice key or a deny key")

    @property
    def verdict(self) -> Verdict:
        """
        Builds the verdict a matching file takes, the denial where the rule
        names one and its advisory otherwise.
        """
        return Verdict(deny=self.deny) if self.deny else Verdict(advice=(self.advice,))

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


@dataclass(frozen=True, kw_only=True)
class Scratch:
    """
    The `[scratch]` table in `advice.toml`, which `hooks.sweep` holds the
    project's scratch under `/tmp` and the data volume to.

    `busy_minutes` is how recently an entry has to have changed for the
    sweep to keep it as in use, and `idle_days` how long an entry has to
    stay unchanged before the sweep removes it, the three days macOS's
    `tmp_cleaner` waits. `floor_gib` is the free space below which a session
    is told what to clear, and `builds` names the folders inside a worktree
    that hold its build output.
    """

    builds       : tuple[str, ...]
    busy_minutes : int
    floor_gib    : int
    idle_days    : int

    @property
    def busy_seconds(self) -> int:
        """
        Converts `busy_minutes` to seconds, the unit a modification time
        counts in.
        """
        return self.busy_minutes * 60

    @property
    def floor_bytes(self) -> int:
        """
        Converts `floor_gib` to bytes, the unit `disk_usage` reports in.
        """
        return self.floor_gib * 2**30

    @property
    def idle_seconds(self) -> int:
        """
        Converts `idle_days` to seconds, the unit a modification time counts
        in.
        """
        return self.idle_days * 86400


@dataclass(frozen=True, kw_only=True)
class Request:
    """
    One payload Claude Code writes to standard input, declaring every field
    a hook reads beside the default each takes when Claude Code leaves it
    out.

    `expansion` reads as a slash command by default, because Claude Code
    sends that field only for an expansion that is something else. `title`
    is the name `--name` or `/rename` gives the session, and `transcript`
    is the path `transcript_path` names joined to `cwd`, which leaves the
    absolute path Claude Code sends as it stands and reads a relative one
    against the session's directory rather than the hook's, and is `None`
    for a payload naming no transcript.
    """

    agent      : str         = "main"
    arguments  : Arguments   = field(default_factory=Arguments)
    cwd        : Path        = field(default_factory=Path.cwd)
    event      : str         = ""
    expansion  : str         = "slash_command"
    session    : str         = ""
    slash      : str         = ""
    source     : str         = ""
    title      : str         = ""
    tool       : str         = ""
    transcript : Path | None = None

    @property
    def reset(self) -> bool:
        """
        Tells whether the session starts from a clear or a compaction,
        the two starts that empty the context the ledger and the handoff
        advisories describe.
        """
        return self.source in {"clear", "compact"}

    @property
    def route(self) -> tuple[str, str]:
        """
        Pairs the event with the tool, the key `hooks.route` names a module
        under.
        """
        return self.event, self.tool

    @property
    def skill(self) -> str:
        """
        Reads the name of the skill the payload runs, taking it from the
        `Skill` tool's input or from a slash command's name, and gives an
        empty string for an expansion that is not a slash command.
        """
        if self.event != "UserPromptExpansion":
            return self.arguments.skill
        if self.expansion != "slash_command":
            return ""

        return self.slash.removeprefix("/")

    @classmethod
    def parsed(cls, payload: dict) -> Self:
        """
        Reads `payload` as this record, taking each field from the key
        Claude Code writes it under and ignoring every other key.
        """
        cwd    = Path(text(payload, "cwd", str(Path.cwd())))
        logged = text(payload, "transcript_path")

        return cls(
            agent      = text(payload, "agent_id", cls.agent),
            arguments  = Arguments.parsed(payload.get("tool_input", {})),
            cwd        = cwd,
            event      = text(payload, "hook_event_name"),
            expansion  = text(payload, "expansion_type", cls.expansion),
            session    = text(payload, "session_id"),
            slash      = text(payload, "command_name"),
            source     = text(payload, "source"),
            title      = text(payload, "session_title"),
            tool       = text(payload, "tool_name"),
            transcript = cwd / logged if logged else None
        )


@dataclass(frozen=True)
class Handoff:
    """
    The `handoff` folder beside a session's transcript in Claude Code's own
    directory for the project, holding the file each named session writes
    before a clear and reads after it, the one previous generation of each,
    and under `clears/` the `Clear` record of each session's last clear, one
    file per session id.

    `transcript` is the transcript of the session the folder is read for,
    and `None` where the payload names none, which leaves `folder` `None`
    too. `recent` is how near a clear another transcript's last write falls
    for it to count as the one the clear left behind, and `stale` is how
    long a recorded clear is kept.
    """

    transcript: Path | None = None

    recent : ClassVar[timedelta] = timedelta(minutes=1)
    stale  : ClassVar[timedelta] = timedelta(weeks=1)

    @property
    def clears(self) -> Path | None:
        """
        Names the directory holding one file per cleared session, and `None`
        where no folder applies.
        """
        return None if self.folder is None else self.folder / "clears"

    @property
    def current(self) -> list[Path]:
        """
        Lists each current handoff file in name order, meaning each Markdown
        file in the folder other than a `.prev.md` generation, and none
        where the folder is absent.
        """
        if self.folder is None or not self.folder.is_dir():
            return []

        return sorted(
            path for path in self.folder.glob("*.md") if not path.stem.endswith(".prev")
        )

    @cached_property
    def folder(self) -> Path | None:
        """
        Names the `handoff` folder beside the transcript with every link
        resolved, and `None` where no transcript applies.
        """
        if self.transcript is None:
            return None

        return self.transcript.resolve().parent / "handoff"

    @classmethod
    def of(cls, request: Request) -> Self:
        """
        Builds the handoff folder beside the transcript the request names.
        """
        return cls(request.transcript)

    def outgoing(self, cleared: datetime) -> Path | None:
        """
        Finds the transcript the clear at `cleared` left behind, meaning the
        newest of the other transcripts beside this session's own whose last
        write falls within `recent` of the clear on either side, and `None`
        where none does, since every session started in the same directory
        writes its transcript to the same folder.
        """
        if self.folder is None:
            return None

        own    = self.transcript.resolve()
        near   = self.recent.total_seconds()
        moment = cleared.timestamp()
        found  = []

        for path in self.folder.parent.glob("*.jsonl"):
            try:
                written = path.stat().st_mtime
            except OSError:
                continue

            if path != own and abs(written - moment) <= near:
                found.append((written, path))

        return max(found, default=(0.0, None))[1]

    def prune(self):
        """
        Removes each recorded clear older than `stale`, doing nothing
        where no `clears/` directory exists, and skipping an entry another
        session's start removed first.
        """
        if self.clears is None or not self.clears.is_dir():
            return

        cutoff = time() - self.stale.total_seconds()

        for entry in self.clears.iterdir():
            with suppress(FileNotFoundError):
                if entry.stat().st_mtime < cutoff:
                    entry.unlink()

    def record(self, session: str, title: str):
        """
        Writes the present UTC time as the last clear of `session`, beside
        the transcript `outgoing` finds for that time and the session's
        `title`, creating the folder on its first write, and does nothing
        where no folder or no session id applies.
        """
        if self.clears is None or not session:
            return

        cleared  = datetime.now(UTC)
        outgoing = self.outgoing(cleared)
        clear    = Clear(
            at       = cleared.strftime("%Y-%m-%dT%H:%M:%SZ"),
            previous = str(outgoing) if outgoing else "",
            title    = title
        )

        self.clears.mkdir(exist_ok=True, parents=True)
        (self.clears / session).write_text(clear.body, encoding="utf-8")

    def recorded(self, session: str) -> Clear:
        """
        Reads the record of the last clear of `session`, and an empty record
        where none is recorded or no folder or session id applies.
        """
        if self.clears is None or not session:
            return Clear()

        return Clear.read(self.clears / session)

    @staticmethod
    def stamp(path: Path) -> str:
        """
        Reads the time the first `Written` row of the file at `path` holds,
        meaning the second cell of the first table row whose first cell is
        `Written`, and an empty string for a file carrying no such row or
        one that cannot be read.
        """
        try:
            found = search(
                r"(?m)^\| *Written *\| *([^|\s]+) *\|",
                path.read_text(encoding="utf-8")
            )
        except OSError:
            return ""

        return found[1] if found else ""

    def titled(self, title: str) -> list[Path]:
        """
        Lists the current handoff file of the session titled `title`, none
        where that session has no current file, and every current file where
        `title` is empty.
        """
        named = f"{title}.md"

        return [path for path in self.current if not title or path.name == named]

    def written(self, title: str) -> list[tuple[Path, str]]:
        """
        Pairs each file `titled` lists for `title` with the time `stamp`
        reads from its `Written` row.
        """
        return [(path, self.stamp(path)) for path in self.titled(title)]


@dataclass(frozen=True)
class Ledger:
    """
    The advisories one agent has already received in one session, recorded
    as an empty file per key under the agent's own directory beneath
    `HOOKS_STATE_DIR`, which the mise config points at `.cache/ledger`.
    """

    directory: Path | None = None

    def forget(self):
        """
        Removes this agent's ledger, so every advisory shows again the next
        time it applies.
        """
        if self.directory is not None:
            rmtree(self.directory, ignore_errors=True)

    @classmethod
    def of(cls, request: Request) -> Self:
        """
        Builds the ledger for the request's agent, carrying no directory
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
        Lists the keys this agent has not received, recording nothing and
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
    `deny` names the one `[deny]` key whose text blocks the call. `details`
    maps an advisory's key to text built from what this machine reports,
    such as the entries the disk advisory names, and the reply appends that
    text after the advisory's own.
    """

    advice  : tuple[str, ...] = ()
    deny    : str | None      = None
    details : dict[str, str]  = field(default_factory=dict, hash=False)

    def delivered(self, request: Request) -> dict | None:
        """
        Prints this verdict's reply as the JSON Claude Code reads, then
        records every advisory it carries as received and returns the reply,
        so a failure writing the reply leaves the advisory to show again.
        """
        if (reply := self.reply(request)) is not None:
            print(dumps(reply))
            Ledger.of(request).record(self.advice)

        return reply

    @classmethod
    def detailed(cls, key: str, text: str) -> Self:
        """
        Builds the one advisory `key`, whose reply appends `text` after the
        advisory's own.
        """
        return cls(advice=(key,), details={key: text})

    @classmethod
    def merged(cls, *verdicts: Self) -> Self:
        """
        Merges `verdicts` into one carrying the first denial any of them
        names, or otherwise every advisory they carry in the order given
        with a repeat dropped, beside the details each attaches. That order
        is the precedence a hook reading several sources applies.
        """
        if deny := next((verdict.deny for verdict in verdicts if verdict.deny), None):
            return cls(deny=deny)

        keys = (key for verdict in verdicts for key in verdict.advice)

        return cls(
            advice  = tuple(dict.fromkeys(keys)),
            details = dict(ChainMap(*(verdict.details for verdict in verdicts)))
        )

    @classmethod
    def naming(cls, key: str, names: list[str], opening: str) -> Self:
        """
        Builds the advisory `key` whose details read `opening` ahead of
        each of `names`, as `detailed` builds it, or an empty verdict where
        `names` holds none.
        """
        return cls.detailed(key, f"{opening} {', '.join(names)}.") if names else cls()

    def reply(self, request: Request) -> dict | None:
        """
        Builds the JSON reply Claude Code reads for this verdict under
        `request`, meaning a denial carrying its reason or one context
        joining each `repeated` advisory and each other advisory the
        request's agent has not seen, giving `None` where nothing is left to
        add and recording nothing either way.
        """
        advice = Advice.declared()
        unseen = Ledger.of(request).unseen(self.advice)

        if self.deny:
            decided = {
                "permissionDecision"       : "deny",
                "permissionDecisionReason" : advice.deny[self.deny]
            }
        elif fresh := [
            key for key in self.advice if key in unseen or key in advice.repeated
        ]:
            said = (
                " ".join(filter(None, (advice.context[key], self.details.get(key))))
                for key in fresh
            )
            decided = {"additionalContext": " ".join(said)}
        else:
            return None

        return {"hookSpecificOutput": {"hookEventName": request.event} | decided}


@dataclass(frozen=True, kw_only=True)
class Advice:
    """
    Every advisory, denial reason, and ordered path rule `advice.toml`
    declares, validated as a whole so a key no hook could reach fails on
    load.

    The `context` and `deny` tables hold each advisory's and each denial
    reason's text by its key, `form` holds what a commit message takes,
    `routes` names the module for each event and tool, `anywhere` holds the
    rules matched against a whole path wherever it sits, `rules` holds those
    for a file inside any checkout of the clone, and `workspace` holds those
    for a file in the untracked material beside a bare clone's worktrees.
    `scratch` holds the limits `hooks.sweep` reads, and `repeated` lists
    the advisories a reply carries every time they apply, whether or not the
    ledger has recorded them.
    """

    anywhere  : tuple[Rule, ...]
    context   : dict[str, str]
    deny      : dict[str, str]
    form      : Form
    routes    : tuple[Route, ...]
    rules     : tuple[Rule, ...]
    scratch   : Scratch
    workspace : tuple[Rule, ...]
    repeated  : tuple[str, ...] = ()

    def __post_init__(self):
        """
        Rejects a path rule naming a `[context]` or `[deny]` key the table
        does not carry, and a `repeated` entry naming no `[context]` key.
        """
        rules   = (*self.anywhere, *self.rules, *self.workspace)
        missing = [
            *(
                rule.advice
                for rule in rules
                if rule.advice and rule.advice not in self.context
            ),
            *(rule.deny for rule in rules if rule.deny and rule.deny not in self.deny),
            *(key for key in self.repeated if key not in self.context)
        ]

        if missing:
            raise ValueError(f"rule keys naming no entry: {sorted(missing)}")

    @classmethod
    @cache
    def declared(cls) -> Self:
        """
        Reads the table `advice.toml` declares, validating it once, on the
        first call.
        """
        return cls.parsed(loads(cls.destination().read_text(encoding="utf-8")))

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `advice.toml` the package ships, which sits beside this
        module.
        """
        return Path(__file__).with_name("advice.toml")

    @staticmethod
    def matching(relative: Path, rules: tuple[Rule, ...]) -> Verdict | None:
        """
        Finds the verdict of the first rule in `rules` that matches
        `relative`, giving `None` where none of them does, so a caller
        reading several tables in order can tell a miss from an empty
        verdict.
        """
        return next((rule.verdict for rule in rules if rule.matches(relative)), None)

    @classmethod
    def parsed(cls, table: dict) -> Self:
        """
        Reads `table` as this record, building every rule and route from its
        inline table, so a key the record does not declare and one it lacks
        each fail on load, as does a rule or a key reaching no entry.
        """
        rules = {
            name: tuple(
                Rule(**rule | {"patterns": tuple(rule["patterns"])})
                for rule in table[name]
            )
            for name in ("anywhere", "rules", "workspace")
        }
        form    = Form(**{key: tuple(each) for key, each in table["form"].items()})
        scratch = Scratch(
            **table["scratch"] | {"builds": tuple(table["scratch"]["builds"])}
        )

        return cls(
            **table
            | rules
            | {
                "form"     : form,
                "repeated" : tuple(table.get("repeated", ())),
                "routes"   : tuple(Route(**route) for route in table["routes"]),
                "scratch"  : scratch
            }
        )

    def routed(self, request: Request) -> str:
        """
        Names the hook module for the request's event and tool, giving an
        empty string for a call no module handles.
        """
        return next(
            (
                route.module
                for route in self.routes
                if (route.event, route.tool) == request.route
            ),
            ""
        )
