"""
Parses a Bash tool command with tree-sitter's bash grammar into the simple
commands it runs and the files it writes, for the rules in `hooks.bash` and
for the `repo:audit` task, which reads a task's invocations the same way.

A script handed to `bash -c`, `sh -c`, or `eval` is parsed in turn, as is
a heredoc body or a here-string fed to a shell reading standard input, and
Python handed to `python -c` or fed to it on standard input is read with
`ast` for the paths it opens for writing.
"""

from collections.abc  import Sequence
from dataclasses      import dataclass
from functools        import cache
from itertools        import chain, dropwhile
from operator         import attrgetter
from pathlib          import Path
from tree_sitter      import Language, Node, Parser, Query, QueryCursor
from tree_sitter_bash import language
from typing           import Self

from hooks.options import flagged, operands, program, setting
from hooks.writes  import edits, python_writes


@dataclass(frozen=True)
class Script:
    """
    What one command line runs and writes, where `commands` holds each
    simple command as its argument vector with wrappers such as `sudo` and
    `uv run` removed, in source order within each script and the commands
    of a nested script following every command of the line that runs
    it. `depths` holds how many subshells enclose each command, a nested
    script's commands sitting one level deeper than every command before
    them, and `writes` holds each file a redirection or a file-writing
    command targets as written on the command line.
    """

    commands : tuple[tuple[str, ...], ...]
    depths   : tuple[int, ...]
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
        query = Path(__file__).with_name("command.scm").read_text(encoding="utf-8")

        return Parser(bash), Query(bash, query)

    @classmethod
    def parsed(cls, command: str, nesting: int = 0) -> Self:
        """
        Returns the commands `command` runs and the files it writes, parsing
        any script it hands to a shell, to `eval`, or to Python, down to
        three levels of nesting.
        """
        nodes    = captures(command)
        commands = []
        depths   = []
        writes   = list(map(word, nodes["redirect"]))
        bodies   = list(map(word, nodes["body"]))
        scripts  = []

        for node in nodes["command"]:
            if not (args := unwrap(argv(node))):
                continue

            commands.append(args)
            depths.append(enclosing(node))
            writes += edits(args)
            sources = []

            match interpreter(args[0]), flagged(args, "c"), not operands(args[1:]):
                case "shell", int(inline), _  : scripts.append(args[inline + 1])
                case "shell", None, True      : scripts += bodies
                case "eval", _, _             : scripts.append(" ".join(args[1:]))
                case "python", int(inline), _ : sources = [args[inline + 1]]
                case "python", None, True     : sources = bodies

            writes += chain.from_iterable(map(python_writes, sources))

        for script in scripts if nesting < 3 else []:
            inner     = cls.parsed(script, nesting + 1)
            deepest   = max(depths, default=0) + 1
            commands += inner.commands
            depths   += [deepest + nested for nested in inner.depths]
            writes   += inner.writes

        return cls(
            commands = tuple(commands),
            depths   = tuple(depths),
            writes   = tuple(writes)
        )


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


def enclosing(node: Node) -> int:
    """
    Returns how many subshells a command sits inside, which is the depth of
    the directory scope a `cd` in it belongs to.
    """
    depth, parent = 0, node.parent
    while parent is not None:
        depth += parent.type == "subshell"
        parent = parent.parent

    return depth


def interpreter(head: str) -> str:
    """
    Returns `shell` for a POSIX shell, `python` for a Python interpreter,
    and otherwise the program's own name.
    """
    name = program(head)
    if name in {"bash", "dash", "sh", "zsh"}:
        return "shell"
    if not name.startswith("python"):
        return name

    release  = name.removeprefix("python")
    numbered = release.startswith("3.") and release[2:].isdigit()

    return "python" if release in {"", "3"} or numbered else name


def stripped(args: Sequence[str]) -> tuple[str, ...]:
    """
    Returns `args` with each leading wrapper such as `env`, `sudo`, or
    `timeout` removed along with its settings, and `mise exec` through its
    `--`, where a `uv run` and its options stay in place. A wrapper counts
    whether its word names it bare or by its path, such as `/usr/bin/env`.
    """
    match args:
        case (head, *rest) if program(head) in {
            "command", "env", "exec", "nice", "nohup",
            "sudo", "time", "timeout", "xargs"
        }:
            return stripped(tuple(dropwhile(setting, rest)))
        case (head, "x" | "exec", *rest) if program(head) == "mise" and "--" in rest:
            return stripped(tuple(rest[rest.index("--") + 1 :]))
    return tuple(args)


def unwrap(args: Sequence[str]) -> Sequence[str]:
    """
    Returns `args` with every wrapper `stripped` removes taken off, and a
    `uv run` with its options as well.
    """
    match stripped(args):
        case (head, "run", *rest) if program(head) == "uv":
            valued = {
                "--directory", "--env-file", "--extra", "--group", "--index",
                "--package", "--project", "--python", "--with",
                "--with-editable", "--with-requirements", "-p", "-w"
            }
            return unwrap(operands(rest, valued))
        case bare: return bare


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
