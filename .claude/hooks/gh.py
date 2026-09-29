"""
Declares `Gh`, one `gh` invocation that files an issue, edits one, or writes
through `gh api`, split into its options and operands and read for whether
it sets an issue's body around `/file`, which the rule in `hooks.bash`
denies. `Pflag` reads each command's options as `gh` does, from tables that
follow `gh issue create --help`, `gh issue edit --help`, and `gh api --help`
on `gh` 2.101.0.
"""

from collections.abc import Mapping, Sequence
from dataclasses     import dataclass, field
from json            import loads
from pathlib         import Path
from re              import Pattern, compile
from typing          import ClassVar, Self
from urllib.parse    import urlsplit

from hooks.options import Usage, program
from hooks.paths   import Checkout


@dataclass(frozen=True, kw_only=True)
class Pflag(Usage):
    """
    A command reading its options through `pflag`, as each `gh` command
    does, as `Usage` declares them beside `shorthands`, the long option each
    short option stands for. `pflag` reads an option after an operand as
    readily as one before it, and reads no unique prefix of a long option as
    that option, so `flags` stays empty.
    """

    shorthands: Mapping[str, str] = field(default_factory=dict)

    def sets(self, arg: str) -> list[tuple[str, str | None]]:
        """
        Reads `arg` as `Usage.sets` does, naming each short option by the
        long option it stands for, and reading a short option's glued value
        past an `=` opening it, as `pflag` reads `-X=PATCH` as `-X PATCH`
        where `getopt` keeps the `=`.
        """
        *ahead, (name, value) = super().sets(arg)
        if value and not arg.startswith("--"):
            value = value.removeprefix("=") or value

        return [
            (self.shorthands.get(option, option), glued)
            for option, glued in [*ahead, (name, value)]
        ]

    def split(
        self,
        args: Sequence[str]
    ) -> tuple[dict[str, tuple[str, ...]], list[str]]:
        """
        Splits `args` into every value each option took, read as `sets`
        reads each word wherever it stands before a `--`, and the operands,
        where an option taking no value took none.
        """
        options  = {}
        operands = []
        rest     = args

        while rest:
            read, rest = self.partition(rest)
            for option in read:
                if option.name == "--":
                    return options, [*operands, *rest]
                taken = (option.value,) if option.name in self.valued else ()
                options[option.name] = (*options.get(option.name, ()), *taken)
            operands, rest = [*operands, *rest[:1]], rest[1:]

        return options, operands


@dataclass(frozen=True, kw_only=True)
class Gh:
    """
    One `gh` invocation, where `command` names what it runs as `api`,
    `create`, or `edit`, `directory` is the directory it runs in, `options`
    holds each long option beside every value it took, and `operands` holds
    the words that are neither.
    """

    commands: ClassVar[dict[str, Pflag]] = {
        "api": Pflag(
            shorthands = {
                "-F" : "--field",
                "-H" : "--header",
                "-X" : "--method",
                "-f" : "--raw-field",
                "-h" : "--help",
                "-i" : "--include",
                "-p" : "--preview",
                "-q" : "--jq",
                "-t" : "--template"
            },
            valued = {
                "--cache", "--field", "--header", "--hostname", "--input", "--jq",
                "--method", "--preview", "--raw-field", "--template", "-F", "-H",
                "-X", "-f", "-p", "-q", "-t"
            }
        ),

        "create": Pflag(
            shorthands = {
                "-F" : "--body-file",
                "-R" : "--repo",
                "-T" : "--template",
                "-a" : "--assignee",
                "-b" : "--body",
                "-e" : "--editor",
                "-h" : "--help",
                "-l" : "--label",
                "-m" : "--milestone",
                "-p" : "--project",
                "-t" : "--title",
                "-w" : "--web"
            },
            valued = {
                "--assignee", "--attach", "--blocked-by", "--blocking", "--body",
                "--body-file", "--label", "--milestone", "--parent", "--project",
                "--recover", "--repo", "--template", "--title", "--type",
                "-F", "-R", "-T", "-a", "-b",
                "-l", "-m", "-p", "-t"
            }
        ),

        "edit": Pflag(
            shorthands = {
                "-F" : "--body-file",
                "-R" : "--repo",
                "-b" : "--body",
                "-h" : "--help",
                "-m" : "--milestone",
                "-t" : "--title"
            },
            valued = {
                "--add-assignee", "--add-blocked-by", "--add-blocking", "--add-label",
                "--add-project", "--add-sub-issue", "--attach",
                "--body", "--body-file", "--milestone",
                "--parent", "--remove-assignee", "--remove-blocked-by",
                "--remove-blocking", "--remove-label", "--remove-project",
                "--remove-sub-issue", "--repo", "--title",
                "--type", "-F", "-R",
                "-b", "-m", "-t"
            }
        )
    }
    """
    The options each command reads, keyed as `command` names it.
    """

    piped: ClassVar[frozenset[str]] = frozenset(
        {"-", "/dev/fd/0", "/dev/stdin", "/proc/self/fd/0"}
    )
    """
    The names `gh` reads as standard input, which the hook has already
    consumed as its own payload, so a body read from one of them is never
    the body the hook checks.
    """

    resource: ClassVar[Pattern[str]] = compile(r"repos/[^/]+/[^/]+/issues(/\d+)?")
    """
    The REST address that creates an issue or edits one.
    """

    command  : str
    operands : tuple[str, ...]

    directory : Path = field(default_factory=Path)
    options   : dict[str, tuple[str, ...]] = field(default_factory=dict)

    @property
    def body_file(self) -> str:
        """
        Reads the path the last `--body-file` names, empty where none does.
        """
        return self.last("--body-file")

    @property
    def bypasses(self) -> bool:
        """
        Reports whether the command sets an issue's body some way other than
        a file the hook can read, meaning inline, through the editor or the
        browser, from standard input, from a failed run or a template, by
        prompting, or through a `gh api` write.
        """
        match self.command:
            case "create":
                inline = {"--body", "--editor", "--recover", "--template", "--web"}
                return (
                    bool(inline & self.options.keys())
                    or not self.body_file
                    or self.stdin(self.body_file)
                )
            case "edit":
                prompts = not self.options.keys() - {"--repo"}
                return "--body" in self.options or self.stdin(self.body_file) or prompts
        return self.rewrites

    @property
    def endpoint(self) -> str:
        """
        Reads the path the first operand of a `gh api` call names, whether
        it is written bare, as a full address, or with a query string,
        without the slashes at either end or the `api/v3/` or `api/` a
        GitHub Enterprise address opens on.
        """
        return (
            urlsplit(self.operands[0] if self.operands else "")
            .path.strip("/")
            .removeprefix("api/v3/")
            .removeprefix("api/")
        )

    @property
    def fields(self) -> dict[str, object]:
        """
        Gathers the title and the labels the command sets, the frontmatter
        a filing carries, where the last title wins and each label value
        splits on its commas as `gh` reads it.
        """
        labels = [
            name.strip()
            for value in self.values("--label", "--add-label")
            for name in value.split(",")
        ]
        return {
            key: value
            for key, value in {
                "labels" : labels,
                "title"  : self.last("--title")
            }.items()
            if value
        }

    @property
    def query(self) -> str | None:
        """
        Reads the GraphQL document a `gh api graphql` call sends, from an
        inline `query` field, a file a typed `query=@path` field names,
        or the `query` key of the JSON an `--input` file holds, and `None`
        where it arrives on standard input or from a file that cannot be
        read.
        """
        typed = [
            value.partition("=")[2]
            for value in self.values("--field")
            if value.startswith("query=")
        ]
        inline = [
            value.partition("=")[2]
            for value in self.values("--raw-field")
            if value.startswith("query=")
        ]

        try:
            return " ".join(
                [
                    *inline,
                    *(self.read(value[1:]) if value.startswith(
                        "@"
                    ) else value for value in typed),
                    *(loads(self.read(name))["query"] for name in self.values(
                        "--input"
                    ))
                ]
            )
        except (KeyError, OSError, TypeError, ValueError):
            return None

    @property
    def rewrites(self) -> bool:
        """
        Reports whether a `gh api` call writes an issue's body or title,
        as a REST `POST` or `PATCH` to an issue carrying either field or an
        input file, or as a GraphQL `createIssue` or `updateIssue`.
        """
        fields = self.values("--field", "--raw-field")
        keys   = {value.partition("=")[0] for value in fields}

        if self.endpoint == "graphql":
            query = self.query
            return query is None or "createIssue" in query or "updateIssue" in query

        posts  = bool(fields) or "--input" in self.options
        method = self.last("--method", "POST" if posts else "GET")

        return (
            bool(self.resource.fullmatch(self.endpoint))
            and method.upper() in {"PATCH", "POST"}
            and bool(keys & {"body", "title"} or "--input" in self.options)
        )

    def denial(self) -> str | None:
        """
        Names the `[deny]` key for this command, `issue` where it sets a
        body around `/file` and `spec` where the body file, the title, or a
        label fails the checks `drafts:lint` holds a spec to, or `None` for
        a command neither rule reaches.
        """
        if self.bypasses:
            return "issue"
        if self.command == "api" or not (self.body_file or self.fields):
            return None

        # The lint loads Pydantic, so only a filing or an edit imports it.
        from drafts.lint import Spec

        try:
            text = self.read(self.body_file) if self.body_file else ""
        except (OSError, ValueError):
            return "spec"

        return "spec" if Spec.posted(text, **self.fields).failing else None

    @classmethod
    def from_argv(cls, args: tuple[str, ...], directory: Path = Path()) -> Self | None:
        """
        Splits a `gh issue create`, `gh issue new`, `gh issue edit`, or
        `gh api` argument vector run from `directory` into its options and
        operands, reading any option written ahead of the command or of its
        subcommand as one of them, or returns `None` for any other command
        or a request for help. Ahead of a subcommand, an option carrying
        no `=` takes the next word as its value, the way `gh` finds the
        subcommand.
        """
        if program(args[0]) != "gh":
            return None

        words = args[1:]
        ahead = Usage(
            clusters = False,
            valued   = {
                word
                for word in words
                if word.startswith("-")
                and (len(word) == 2 or word.startswith("--") and "=" not in word)
            }
        )
        tail        = ahead.operands(words)
        leading     = [*words[: len(words) - len(tail)]]
        head, *rest = tail or [""]

        if head == "issue":
            after    = ahead.operands(rest)
            leading += rest[: len(rest) - len(after)]
            head     = f"issue {after[0]}" if after else head
            rest     = after[1:]

        match head:
            case "issue create" | "issue new" : command = "create"
            case "issue edit"                 : command = "edit"
            case "api" : command = "api"
            case _     : return None

        options, operands = cls.commands[command].split([*leading, *rest])

        if "--help" in options:
            return None

        return cls(
            command   = command,
            directory = directory,
            operands  = tuple(operands),
            options   = options
        )

    def last(self, name: str, default: str = "") -> str:
        """
        Reads the value the last `name` option took, or `default` where
        none did.
        """
        return self.options.get(name, (default,))[-1]

    def read(self, name: str) -> str:
        """
        Reads the file `name` names from the directory the command runs in,
        raising an `OSError` where `name` spells standard input, which `gh`
        reads for it.
        """
        if self.stdin(name):
            raise OSError("standard input")
        return Checkout.resolve(self.directory, name).read_text(encoding="utf-8")

    def stdin(self, name: str) -> bool:
        """
        Tells whether `name` spells standard input, meaning it resolves from
        the directory the command runs in to where one of `piped` does.
        """
        return Checkout.resolve(self.directory, name) in {
            Checkout.resolve(self.directory, pipe) for pipe in self.piped
        }

    def values(self, *names: str) -> list[str]:
        """
        Gathers every value the options `names` took, in the order given.
        """
        return [value for name in names for value in self.options.get(name, ())]
