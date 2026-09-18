"""
Parses a Bash tool command with tree-sitter's bash grammar into the simple
commands it runs and the files it writes, for the rules in `hooks.bash`.

A script handed to `bash -c`, `sh -c`, or `eval` is parsed in turn, as is
a heredoc body or a here-string fed to a shell reading standard input, and
Python handed to `python -c` or fed to it on standard input is read with
`ast` for the paths it opens for writing.
"""

from ast                 import Call, Constant, parse as parse_python, walk
from collections.abc     import Collection
from functools           import cache
from importlib.resources import files
from itertools           import chain, dropwhile, pairwise, takewhile
from operator            import attrgetter
from pathlib             import Path
from pydantic            import BaseModel
from tree_sitter         import Language, Node, Parser, Query, QueryCursor
from tree_sitter_bash    import language
from typing              import Self


class Git(BaseModel, extra="forbid", frozen=True):
    """
    One `git` invocation split around its subcommand, where `subcommand`
    is the verb such as `push` or an empty string, `args` is everything
    after it, and `directory` is the path the `-C` options name where any is
    given. Each rule the project keeps about a `git` call reads this record
    alone, so `hooks.bash` decides on the subcommand and asks the record
    about its arguments.
    """

    args       : tuple[str, ...]
    directory  : Path | None
    subcommand : str

    @property
    def forced(self) -> bool:
        """
        Reports whether `git push` arguments force the push, push every ref,
        or name `main` as a destination.
        """
        flags = {arg.partition("=")[0] for arg in self.args if arg.startswith("-")}
        refs  = operands(
            args   = self.args,
            valued = {"--exec", "--push-option", "--receive-pack", "--repo", "-o"}
        )[1:]

        if flags & {"--all", "--branches", "--mirror"}:
            return True
        if any(ref.startswith("+") for ref in refs):
            return True
        if any(flag.startswith("--force") or short(flag, "f") for flag in flags):
            return True

        return bool(
            {ref.rpartition(":")[2] for ref in refs} & {"main", "refs/heads/main"}
        )

    @property
    def pathspec(self) -> bool:
        """
        Reports whether `git checkout` arguments name a ref followed by
        paths, with or without a `--` between them, the form that stages
        that ref's copy of each path into the index. Every operand after the
        first counts as a path.
        """
        rest = operands(self.args, {"--orphan", "-B", "-b"})

        return len(rest) > 1 and "--" not in self.args[: len(self.args) - len(rest)]

    @property
    def shallow(self) -> bool:
        """
        Reports whether `git fetch` or `git pull` arguments limit the
        history depth, the forms that write `.bare/shallow`.
        """
        return any(
            arg.startswith(("--deepen", "--depth", "--shallow-")) for arg in self.args
        )

    @property
    def untagged(self) -> bool:
        """
        Reports whether `git stash` arguments pop or clear the shared stack,
        drop or branch from its top entry without naming one, or create an
        entry with no message, the forms that can take or destroy another
        session's entry. A help request counts as none of them.
        """
        if {"--help", "-h"} & set(self.args):
            return False

        match self.args:
            case ("clear" | "pop", *_) : return True
            case ("drop", *rest)       : return not operands(tuple(rest))
            case ("branch", *rest)     : return len(operands(tuple(rest))) < 2
            case ("save", *rest)       : return all(arg.startswith("-") for arg in rest)
            case (first, *_) if first != "push" and not first.startswith("-"):
                return False

        return not {"--message", "-m"} & set(spread(self.args, frozenset("m")))

    @classmethod
    def from_argv(cls, args: tuple[str, ...]) -> Self | None:
        """
        Splits a `git` argument vector around its subcommand, reading
        every `-C` directory and stepping over the other global options, or
        returns `None` when `args` does not run `git`.
        """
        if Path(args[0]).name != "git":
            return None

        valued = {
            "--attr-source", "--config-env", "--git-dir", "--namespace",
            "--work-tree", "-C", "-c"
        }
        rest    = operands(args[1:], valued)
        options = args[1 : len(args) - len(rest)]
        folders = [value for flag, value in pairwise(options) if flag == "-C"]

        return cls(
            args       = rest[1:],
            directory  = Path(*folders) if folders else None,
            subcommand = rest[0] if rest else ""
        )


class Script(BaseModel, extra="forbid", frozen=True):
    """
    What one command line runs and writes, where `commands` holds each
    simple command as its argument vector with wrappers such as `sudo` and
    `uv run` removed, in source order within each script and the commands
    of a nested script following every command of the line that runs it, and
    `writes` holds each file a redirection or a file-writing command targets
    as written on the command line.
    """

    commands : tuple[tuple[str, ...], ...]
    writes   : tuple[str, ...]

    @staticmethod
    @cache
    def grammar() -> tuple[Parser, Query]:
        """
        Returns the bash parser and the query in `command.scm`, which
        captures every command, the file each writing redirection names, and
        each heredoc body and here-string, both built once per process.
        """
        bash  = Language(language())
        query = (files("hooks") / "command.scm").read_text(encoding="utf-8")

        return Parser(bash), Query(bash, query)

    @classmethod
    def parsed(cls, command: str, depth: int = 0) -> Self:
        """
        Returns the commands `command` runs and the files it writes, parsing
        any script it hands to a shell, to `eval`, or to Python, down to
        three levels of nesting.
        """
        nodes    = captures(command)
        commands = [args for node in nodes["command"] if (args := unwrap(argv(node)))]
        writes   = list(map(word, nodes["redirect"]))
        bodies   = list(map(word, nodes["body"]))
        scripts  = []

        for args in commands:
            writes += edits(args)
            sources = []

            match interpreter(args[0]), flagged(args, "c"), not operands(args[1:]):
                case "shell", int(inline), _  : scripts.append(args[inline + 1])
                case "shell", None, True      : scripts += bodies
                case "eval", _, _             : scripts.append(" ".join(args[1:]))
                case "python", int(inline), _ : sources = [args[inline + 1]]
                case "python", None, True     : sources = bodies

            writes += chain.from_iterable(map(python_writes, sources))

        for script in scripts if depth < 3 else []:
            inner     = cls.parsed(script, depth + 1)
            commands += inner.commands
            writes   += inner.writes

        return cls(commands=tuple(commands), writes=tuple(writes))


def argv(node: Node) -> tuple[str, ...]:
    """
    Returns the argument vector of a `command` node, its name first.

    The bash grammar reads every word after a redirection in the middle of a
    command as a further destination of that redirection, so those words are
    taken back into the vector after the command's own arguments.
    """
    parts = [node.child_by_field_name("name"), *node.children_by_field_name("argument")]
    if (parent := node.parent) and parent.type == "redirected_statement":
        for trailing in parent.children_by_field_name("redirect"):
            parts += trailing.children_by_field_name("destination")[1:]
    return tuple(word(part) for part in parts if part is not None)


def captures(command: str) -> dict[str, list[Node]]:
    """
    Returns the `command`, `redirect`, and `body` nodes the query captures
    from `command`, each list in source order.
    """
    parser, query = Script.grammar()
    found = QueryCursor(query).captures(parser.parse(command.encode()).root_node)
    return {
        name: sorted(found.get(name, []), key=attrgetter("start_byte"))
        for name in ("body", "command", "redirect")
    }


def destinations(names: list[str], values: dict[str, str]) -> list[str]:
    """
    Returns the paths a `cp`, `mv`, `install`, or `ln` writes, meaning each
    source's name inside the destination folder when `-t` names one, the
    destination is `.` or `..` or ends in `/`, or several sources share it,
    and otherwise the destination itself.
    """
    folder  = values.get("-t") or values.get("--target-directory")
    sources = [name for name in names if name != folder] if folder else names[:-1]
    target  = folder or (names[-1] if names else "")
    if folder or target.rpartition("/")[2] in {"", ".", ".."} or len(sources) > 1:
        return [str(Path(target, Path(source).name)) for source in sources]
    return [target]


def edits(args: tuple[str, ...]) -> list[str]:
    """
    Returns the files a file-writing command targets, meaning the operands
    of `tee` and `touch`, what `cp`, `mv`, `install`, and `ln` write, and
    the files `sed -i` and `perl -i` rewrite in place.
    """
    name, rest = Path(args[0]).name, args[1:]
    named      = [arg for arg in rest if arg and not arg.startswith("-")]
    values     = dict(pairwise(rest))
    match name:
        case "tee" | "touch"                : return named
        case "cp" | "install" | "ln" | "mv" : return destinations(named, values)
        case "sed" if any(map(in_place, rest)):
            scripts = list(map(values.get, ("-e", "--expression", "-f", "--file")))
            kept    = [arg for arg in named if arg not in scripts]
            return kept if any(scripts) else kept[1:]
        case "perl" if any(map(in_place, rest)):
            code = {values[flag] for flag in values if short(flag, "e")}
            return [arg for arg in named if arg not in code]
    return []


def flagged(args: tuple[str, ...], letter: str) -> int | None:
    """
    Returns the index of the first short option cluster in `args` holding
    `letter` and followed by a value, such as `-c` or `-lc`, or `None`.
    """
    return next(
        (index for index, arg in enumerate(args[:-1]) if short(arg, letter)),
        None
    )


def in_place(arg: str) -> bool:
    """
    Reports whether `arg` turns on in-place editing in `sed` or `perl`,
    meaning `--in-place` with or without a suffix, or a short option cluster
    holding `i`, whose remaining characters `sed` and `perl` read as a
    backup suffix.
    """
    if arg.startswith("--"):
        return arg.partition("=")[0] == "--in-place"

    letters = "".join(takewhile(str.isalpha, arg.removeprefix("-")))

    return arg.startswith("-") and "i" in letters


def interpreter(program: str) -> str:
    """
    Returns `shell` for a POSIX shell, `python` for a Python interpreter,
    and otherwise the program's own name.
    """
    name = Path(program).name
    if name in {"bash", "dash", "sh", "zsh"}:
        return "shell"
    if not name.startswith("python"):
        return name

    release  = name.removeprefix("python")
    numbered = release.startswith("3.") and release[2:].isdigit()

    return "python" if release in {"", "3"} or numbered else name


def opens_for_writing(call: Call) -> bool:
    """
    Reports whether a Python call writes a file, meaning `write_text`,
    `write_bytes`, or an `open` whose mode writes, appends, or creates.
    """
    name = getattr(call.func, "id", None) or getattr(call.func, "attr", "")
    if name in {"write_bytes", "write_text"}:
        return True
    if name != "open":
        return False
    values = [*call.args, *(keyword.value for keyword in call.keywords)]
    modes  = [str(value.value) for value in values if isinstance(value, Constant)]
    return any(
        set(mode) <= set("rwxabt+") and any(char in mode for char in "wax")
        for mode in modes
    )


def operands(args: tuple[str, ...], valued: Collection[str] = ()) -> tuple[str, ...]:
    """
    Returns `args` from its first operand on, stepping over each leading
    option, the value of any option in `valued`, and a `--` separator.
    """
    index = 0
    while index < len(args) and args[index].startswith("-"):
        if args[index] == "--":
            return args[index + 1 :]
        index += 2 if args[index] in valued else 1
    return args[index:]


def python_writes(code: str) -> list[str]:
    """
    Returns the path-like string constants in Python `code` that writes a
    file, or an empty list for code that writes nothing or does not parse.
    """
    try:
        nodes = list(walk(parse_python(code)))
    except SyntaxError:
        return []
    if not any(isinstance(node, Call) and opens_for_writing(node) for node in nodes):
        return []
    strings = [
        node.value for node in nodes
        if isinstance(node, Constant) and isinstance(node.value, str)
    ]
    return [
        text for text in strings
        if not any(char.isspace() for char in text) and ("." in text or "/" in text)
    ]


def setting(arg: str) -> bool:
    """
    Reports whether a word between a wrapper and the command it runs
    configures the wrapper, meaning an option, an `env` assignment, or a
    `timeout` duration.
    """
    return arg.startswith("-") or "=" in arg or arg[:1].isdigit()


def short(arg: str, letter: str) -> bool:
    """
    Reports whether `arg` is a short option cluster holding `letter`, such
    as `-f`, `-fu`, or `-xdf` for `f`.
    """
    cluster = arg.removeprefix("-")

    return arg.startswith("-") and cluster.isalpha() and letter in cluster


def spread(args: tuple[str, ...], valued: frozenset[str] = frozenset()) -> list[str]:
    """
    Returns `args` with each long option's `=value`, and the value glued
    to a short option whose letter is in `valued`, split into a word of its
    own, so an option always sits beside its value.
    """
    words = []
    for arg in args:
        match arg[:2], arg[2:]:
            case "--", _: words += arg.split("=", 1)
            case flag, value if value and flag[0] == "-" and flag[1] in valued:
                words += [flag, value.removeprefix("=")]
            case _: words.append(arg)
    return words


def unwrap(args: tuple[str, ...]) -> tuple[str, ...]:
    """
    Returns `args` with each leading wrapper removed, meaning `command`,
    `env`, `exec`, `nice`, `nohup`, `sudo`, `time`, `timeout`, and `xargs`
    with their settings, `mise exec` through its `--`, and `uv run` with
    its options.
    """
    match args:
        case (head, *rest) if head in {
            "command", "env", "exec", "nice", "nohup",
            "sudo", "time", "timeout", "xargs"
        }:
            return unwrap(tuple(dropwhile(setting, rest)))
        case ("mise", "x" | "exec", *rest) if "--" in rest:
            return unwrap(tuple(rest[rest.index("--") + 1 :]))
        case ("uv", "run", *rest):
            valued = {
                "--directory", "--env-file", "--extra", "--group", "--index",
                "--package", "--project", "--python", "--with",
                "--with-editable", "--with-requirements", "-p", "-w"
            }
            return unwrap(operands(tuple(rest), valued))
    return args


def word(node: Node) -> str:
    """
    Returns the text an argument node stands for, with the quotes around a
    string removed and the parts of a concatenation joined.
    """
    raw = node.text.decode()
    match node.type:
        case "string" | "raw_string" : return raw[1:-1]
        case "ansi_c_string"         : return raw[2:-1]
        case "command_name" | "concatenation":
            return "".join(word(part) for part in node.named_children)
    return raw


