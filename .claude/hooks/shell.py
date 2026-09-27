"""
Parses a Bash tool command with tree-sitter's bash grammar into the simple
commands it runs and the files it writes, for the rules in `hooks.bash` and
for the `repo:audit` task, which reads a task's invocations the same way.

A script handed to `bash -c`, `sh -c`, or `eval` is parsed in turn, as is
a heredoc body or a here-string fed to a shell reading standard input, and
Python handed to `python -c` or fed to it on standard input is read with
`ast` for the paths it opens for writing. Each command is read past the
wrappers `Wrapper` declares, such as `env`, `sudo`, and `timeout`, the way
each one reads its own options.
"""

from collections.abc  import Sequence
from contextlib       import suppress
from dataclasses      import dataclass
from functools        import cache
from itertools        import chain, dropwhile
from operator         import attrgetter
from pathlib          import Path
from re               import sub
from shlex            import split
from tree_sitter      import Language, Node, Parser, Query, QueryCursor
from tree_sitter_bash import language
from typing           import Self

from hooks.options import operands, options, program, short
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

            match interpreter(args[0]):
                case "eval"   : scripts.append(" ".join(args[1:]))
                case "python" : sources = handed(args, bodies, "python")
                case "shell"  : scripts += handed(args, bodies, "shell")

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


@dataclass(frozen=True, kw_only=True)
class Wrapper:
    """
    A program that runs the command after its own arguments, read through
    these fields:

    - `valued`, the options its manual page lists as taking a value
    - `flags`, its long options that take no value, so a prefix of a long
      option reads as `getopt_long` reads it
    - `clusters`, whether it reads a word such as `-0I` as a cluster of short
      options as `getopt` does, whereas `arch` reads `-arm64e` whole as an
      architecture
    - `optional`, its short options taking a value only from the rest of
      their own word, such as the replace string `xargs -i` takes
    - `leading`, how many operands it reads before the command, such as the
      duration `timeout` takes
    - `splits`, the options among `valued` whose string `env` splits into
      further words standing where the option stood
    """

    clusters : bool           = True
    flags    : frozenset[str] = frozenset()
    leading  : int            = 0
    optional : frozenset[str] = frozenset()
    splits   : frozenset[str] = frozenset()
    valued   : frozenset[str] = frozenset()

    @property
    def longs(self) -> frozenset[str]:
        """
        Holds every long option the wrapper takes, its flags beside the long
        options in `valued`, so a unique prefix of one reads as that option.
        """
        return self.flags | {name for name in self.valued if name.startswith("--")}

    @staticmethod
    @cache
    def known() -> dict[str, Wrapper]:
        """
        Declares each wrapper by the name it runs under, beside the options
        taking a value that its manual page lists for GNU and for macOS.
        """
        return {
            "-": Wrapper(),

            "arch": Wrapper(
                clusters = False,
                valued   = frozenset({"-arch", "-d", "-e"})
            ),

            "caffeinate" : Wrapper(valued=frozenset({"-t", "-w"})),
            "command"    : Wrapper(),

            "env": Wrapper(
                flags = frozenset(
                    {
                        "--block-signal", "--debug", "--default-signal", "--help",
                        "--ignore-environment", "--ignore-signal",
                        "--list-signal-handling", "--null", "--version"
                    }
                ),
                splits = frozenset({"--split-string", "-S"}),
                valued = frozenset(
                    {
                        "--argv0", "--chdir", "--env0-from", "--quoting-style",
                        "--split-string", "--unset", "-C", "-P", "-S", "-a", "-u"
                    }
                )
            ),

            "exec": Wrapper(valued=frozenset({"-a"})),

            "nice": Wrapper(
                flags  = frozenset({"--help", "--version"}),
                valued = frozenset({"--adjustment", "-n"})
            ),

            "nocorrect" : Wrapper(),
            "noglob"    : Wrapper(),
            "nohup"     : Wrapper(),

            "stdbuf": Wrapper(
                flags  = frozenset({"--help", "--version"}),
                valued = frozenset({"--error", "--input", "--output", "-e", "-i", "-o"})
            ),

            "sudo": Wrapper(
                flags = frozenset(
                    {
                        "--askpass", "--background", "--bell", "--edit", "--help",
                        "--list", "--login", "--no-update", "--non-interactive",
                        "--preserve-env", "--preserve-groups", "--remove-timestamp",
                        "--reset-timestamp", "--set-home", "--shell", "--stdin",
                        "--validate", "--version"
                    }
                ),
                valued = frozenset(
                    {
                        "--auth-type", "--chdir", "--chroot", "--close-from",
                        "--command-timeout", "--group", "--host", "--login-class",
                        "--other-user", "--prompt", "--role", "--type", "--user",
                        "-C", "-D", "-R", "-T", "-U", "-a", "-c", "-g", "-h", "-p",
                        "-r", "-t", "-u"
                    }
                )
            ),

            "time": Wrapper(
                flags = frozenset(
                    {
                        "--append", "--help", "--portability", "--quiet", "--verbose",
                        "--version"
                    }
                ),
                valued = frozenset({"--format", "--output-file", "-f", "-o"})
            ),

            "timeout": Wrapper(
                flags = frozenset(
                    {
                        "--foreground", "--help", "--preserve-status", "--verbose",
                        "--version"
                    }
                ),
                leading = 1,
                valued  = frozenset({"--kill-after", "--signal", "-k", "-s"})
            ),

            "xargs": Wrapper(
                flags = frozenset(
                    {
                        "--eof", "--exit", "--help", "--interactive", "--max-lines",
                        "--no-run-if-empty", "--null", "--open-tty", "--replace",
                        "--show-limits", "--verbose", "--version"
                    }
                ),
                optional = frozenset({"-e", "-i", "-l"}),
                valued   = frozenset(
                    {
                        "--arg-file", "--delimiter", "--max-args", "--max-chars",
                        "--max-procs", "--process-slot-var", "-E", "-I", "-J",
                        "-L", "-P", "-R", "-S", "-a", "-d", "-n", "-s"
                    }
                )
            )
        }

    def runs(self, args: Sequence[str]) -> tuple[str, ...]:
        """
        Steps over the wrapper's options in `args` and the value each takes,
        then over the variables it sets and the operands it reads before the
        command. The string an option in `splits` names is read as the words
        it splits into, standing where the option stood, unless its quote
        never closes.

        Returns:
            The words the wrapper runs as a command.
        """
        rest = args
        for option in options(
            args,
            self.valued,
            clusters = self.clusters,
            longs    = self.longs,
            optional = self.optional
        ):
            rest = option.rest
            if option.name in self.splits:
                # `env` refuses a string whose quote never closes and runs nothing.
                with suppress(ValueError):
                    return self.runs((*split(option.value), *option.rest))
        return tuple(dropwhile(lambda word: "=" in word, rest))[self.leading :]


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


def handed(args: Sequence[str], bodies: Sequence[str], kind: str) -> Sequence[str]:
    """
    Reads the options of the shell or Python interpreter `args` names to
    find where the program it runs comes from.

    A shell's `-c` reads the script from the first operand, whereas Python's
    `-c` takes it as its value, and an interpreter reads standard input
    where no operand is left once its options and their values are read, or
    where a shell carries `-s`.

    Returns:
        The script `-c` hands it, the heredoc bodies and here-strings in
        `bodies` where it reads standard input, or nothing where it runs a
        file.
    """
    valued = {
        "python" : {"--check-hash-based-pycs", "-W", "-X", "-c"},
        "shell"  : {"--emulate", "--init-file", "--rcfile", "-O", "-o"}
    }
    read  = list(options(args[1:], valued[kind]))
    rest  = read[-1].rest if read else args[1:]
    names = [option.name for option in read]

    if kind == "python" and "-c" in names:
        return [read[names.index("-c")].value]
    if kind == "shell" and rest and any(short(name, "c") for name in names):
        return rest[:1]
    if not rest or kind == "shell" and any(short(name, "s") for name in names):
        return bodies
    return ()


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
    Removes each leading wrapper `Wrapper.known` declares from `args` as
    `Wrapper.runs` reads it, and `mise exec` through its `--`, leaving a `uv
    run` and its options in place. A wrapper counts whether its word names
    it bare or by its path, such as `/usr/bin/env`.

    Returns:
        The words the innermost wrapper runs, or `args` itself where no
        wrapper leads it.
    """
    match program(args[0]) if args else "", args[1:]:
        case "mise", ("x" | "exec", *rest) if "--" in rest:
            return stripped(tuple(rest[rest.index("--") + 1 :]))
        case name, rest if wrapper := Wrapper.known().get(name):
            return stripped(wrapper.runs(rest))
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
    Reads the text an argument node stands for, removing the quotes around
    a string and each backslash outside quotes from before the character it
    escapes, and joining the parts of a concatenation, the way bash removes
    quotes before running a command.

    Returns:
        The word as bash hands it to the command.
    """
    raw = node.text.decode()
    match node.type:
        case "string" | "raw_string" : return raw[1:-1]
        case "ansi_c_string"         : return raw[2:-1]
        case "word": return sub(r"\\(.)", r"\1", raw)
        case "command_name" | "concatenation":
            return "".join(word(part) for part in node.named_children)
    return raw
