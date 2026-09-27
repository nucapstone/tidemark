"""
Declares `Gh`, one `gh` invocation that files an issue, edits one, or writes
through `gh api`, split into its options and operands and read for whether
it sets an issue's body around `/file`, which the rule in `hooks.bash`
denies. The option tables follow `gh issue create --help`, `gh issue edit
--help`, and `gh api --help` on `gh` 2.101.0.
"""

from dataclasses  import dataclass, field
from json         import loads
from pathlib      import Path
from re           import Pattern, compile
from typing       import ClassVar, Self
from urllib.parse import urlsplit

from hooks.options import operands, program, spread
from hooks.paths   import Checkout


@dataclass(frozen=True, kw_only=True)
class Gh:
    """
    One `gh` invocation, where `command` names what it runs as `api`,
    `create`, or `edit`, `directory` is the directory it runs in, `options`
    holds each long option beside every value it took, and `operands` holds
    the words that are neither.
    """

    names: ClassVar[dict[str, dict[str, str]]] = {
        "api": {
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

        "create": {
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

        "edit": {
            "-F" : "--body-file",
            "-R" : "--repo",
            "-b" : "--body",
            "-h" : "--help",
            "-m" : "--milestone",
            "-t" : "--title"
        }
    }
    """
    The long option each short option stands for, per command.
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

    switches: ClassVar[frozenset[str]] = frozenset(
        {
            "--allow-escape-sequences", "--editor", "--help", "--include",
            "--paginate", "--remove-milestone", "--remove-parent", "--remove-type",
            "--silent", "--slurp", "--verbose", "--web"
        }
    )
    """
    The long options that take no value, across every command above.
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

        words = list(args[1:])
        leads = {
            word
            for word in words
            if word.startswith("-")
            and (len(word) == 2 or word.startswith("--") and "=" not in word)
        }
        tail        = operands(words, leads)
        leading     = words[: len(words) - len(tail)]
        head, *rest = tail or [""]

        if head == "issue":
            after    = operands(rest, leads)
            leading += rest[: len(rest) - len(after)]
            head     = f"issue {after[0]}" if after else head
            rest     = after[1:]

        rest = [*leading, *rest]

        match head:
            case "issue create" | "issue new" : command = "create"
            case "issue edit"                 : command = "edit"
            case "api" : command = "api"
            case _     : return None

        names  = cls.names[command]
        valued = frozenset(
            short[1] for short, long in names.items() if long not in cls.switches
        )
        options     = {}
        positionals = []
        words       = iter(spread(rest, valued))

        for word in words:
            word = names.get(word, word)
            if word == "--":
                positionals += words
            elif not word.startswith("-"):
                positionals.append(word)
            elif word in cls.switches or (value := next(words, None)) is None:
                options.setdefault(word, ())
            else:
                options[word] = (*options.get(word, ()), value)

        if "--help" in options:
            return None

        return cls(
            command   = command,
            directory = directory,
            operands  = tuple(positionals),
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
