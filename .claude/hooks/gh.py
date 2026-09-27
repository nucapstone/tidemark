"""
Declares `Gh`, one `gh` invocation that files an issue, edits one, or writes
through `gh api`, split into its options and operands and read for whether
it sets an issue's body around `/file`, which the rule in `hooks.bash`
denies. The option tables follow `gh issue create --help`, `gh issue edit
--help`, and `gh api --help` on `gh` 2.101.0.
"""

from dataclasses import dataclass, field
from pathlib     import Path
from re          import Pattern, compile
from typing      import ClassVar, Self

from hooks.options import program, spread
from hooks.paths   import Checkout


@dataclass(frozen=True, kw_only=True)
class Gh:
    """
    One `gh` invocation, where `command` names what it runs as `api`,
    `create`, or `edit`, `options` holds each long option beside every value
    it took, and `operands` holds the words that are neither.
    """

    names: ClassVar[dict[str, dict[str, str]]] = {
        "api": {
            "-F" : "--field",
            "-H" : "--header",
            "-X" : "--method",
            "-f" : "--raw-field",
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
            "-m" : "--milestone",
            "-t" : "--title"
        }
    }
    """
    The long option each short option stands for, per command.
    """

    resource: ClassVar[Pattern[str]] = compile(r"/?repos/[^/]+/[^/]+/issues(/\d+)?")
    """
    The REST address that creates an issue or edits one.
    """

    switches: ClassVar[frozenset[str]] = frozenset(
        {
            "--allow-escape-sequences", "--editor", "--include", "--paginate",
            "--remove-milestone", "--remove-parent", "--remove-type", "--silent",
            "--slurp", "--verbose", "--web"
        }
    )
    """
    The long options that take no value, across every command above.
    """

    command  : str
    operands : tuple[str, ...]
    options  : dict[str, tuple[str, ...]] = field(default_factory=dict)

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
                return bool(inline & self.options.keys()) or self.body_file in {"", "-"}
            case "edit":
                prompts = not self.options.keys() - {"--repo"}
                return "--body" in self.options or self.body_file == "-" or prompts
        return self.rewrites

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
    def rewrites(self) -> bool:
        """
        Reports whether a `gh api` call writes an issue's body or title,
        as a REST `POST` or `PATCH` to an issue carrying either field or an
        input file, or as a GraphQL `createIssue` or `updateIssue`.
        """
        fields   = self.values("--field", "--raw-field")
        keys     = {value.partition("=")[0] for value in fields}
        endpoint = self.operands[0] if self.operands else ""

        if endpoint == "graphql":
            query = " ".join(value for value in fields if value.startswith("query="))
            return "createIssue" in query or "updateIssue" in query

        method = self.last("--method", "POST" if fields else "GET")

        return (
            bool(self.resource.fullmatch(endpoint))
            and method.upper() in {"PATCH", "POST"}
            and bool(keys & {"body", "title"} or "--input" in self.options)
        )

    def denial(self, here: Path) -> str | None:
        """
        Names the `[deny]` key for this command run from `here`, `issue`
        where it sets a body around `/file` and `spec` where the body file,
        the title, or a label fails the checks `drafts:lint` holds a spec
        to, or `None` for a command neither rule reaches.
        """
        if self.bypasses:
            return "issue"
        if self.command == "api" or not (self.body_file or self.fields):
            return None

        # The lint loads Pydantic, so only a filing or an edit imports it.
        from drafts.lint import Spec

        try:
            text = Checkout.resolve(here, self.body_file).read_text(
                encoding = "utf-8"
            ) if self.body_file else ""
        except (OSError, UnicodeDecodeError):
            return "spec"

        return "spec" if Spec.posted(text, **self.fields).failing else None

    @classmethod
    def from_argv(cls, args: tuple[str, ...]) -> Self | None:
        """
        Splits a `gh issue create`, `gh issue new`, `gh issue edit`, or
        `gh api` argument vector into its options and operands, or returns
        `None` for any other command.
        """
        if program(args[0]) != "gh":
            return None

        match args[1:]:
            case ("issue", "create" | "new", *rest) : command = "create"
            case ("issue", "edit", *rest)           : command = "edit"
            case ("api", *rest) : command = "api"
            case _              : return None

        names  = cls.names[command]
        valued = frozenset(
            short[1] for short, long in names.items() if long not in cls.switches
        )
        options  = {}
        operands = []
        words    = iter(spread(rest, valued))

        for word in words:
            word = names.get(word, word)
            if word == "--":
                operands += words
            elif not word.startswith("-"):
                operands.append(word)
            elif word in cls.switches or (value := next(words, None)) is None:
                options.setdefault(word, ())
            else:
                options[word] = (*options.get(word, ()), value)

        return cls(command=command, operands=tuple(operands), options=options)

    def last(self, name: str, default: str = "") -> str:
        """
        Reads the value the last `name` option took, or `default` where
        none did.
        """
        return self.options.get(name, (default,))[-1]

    def values(self, *names: str) -> list[str]:
        """
        Gathers every value the options `names` took, in the order given.
        """
        return [value for name in names for value in self.options.get(name, ())]
