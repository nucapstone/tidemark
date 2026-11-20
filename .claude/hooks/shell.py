"""
Parses a Bash tool command with the bash grammar `ast-grep-py` ships into
the simple commands it runs and the files it writes, for the rules in
`hooks.bash` and for the `repo:audit` task, which reads a task's invocations
the same way.

A script handed to `bash -c`, `sh -c`, or `eval` is parsed in turn, as is
a heredoc body or a here-string fed to a shell reading standard input, and
Python handed to `python -c` or fed to it on standard input is read with
`ast` for the paths it opens for writing. Each command is read past the
wrappers `Wrapper` declares, such as `env`, `sudo`, and `timeout`, and past
the launches `Launcher` declares, such as `mise exec` and `uv run`, the way
each one reads its own options.
"""

from ast_grep_py     import SgNode, SgRoot
from collections.abc import Mapping, Sequence, Set
from contextlib      import suppress
from dataclasses     import dataclass
from functools       import cache
from itertools       import chain, dropwhile
from re              import sub
from shlex           import split
from typing          import Self

from hooks.options import Usage, program
from hooks.writes  import edits, python_writes


@dataclass(frozen=True)
class Script:
    """
    What one command line runs and writes, where `commands` holds each
    simple command as its argument vector with wrappers such as `sudo` and
    `uv run` removed, in source order within each script and the commands
    of a nested script following every command of the line that runs it.
    `joins` holds the operator `joined` reads for each command, `scopes`
    holds where each scope `enclosing` lists around a command starts,
    a nested script's commands sitting in a scope of their own inside
    the scope of the command that hands it over, and `writes` holds the
    destination of each redirection and each file-writing command as written
    on the command line.
    """

    commands : tuple[tuple[str, ...], ...]
    joins    : tuple[str, ...]
    scopes   : tuple[tuple[int, ...], ...]
    writes   : tuple[str, ...]

    @classmethod
    def parsed(cls, command: str, nesting: int = 0) -> Self:
        """
        Reads the commands `command` runs and the files it writes, parsing
        any script it hands to a shell, to `eval`, or to Python, down to
        three levels of nesting.
        """
        nodes    = captures(command)
        commands = []
        joins    = []
        scopes   = []
        writes   = list(map(word, nodes["redirect"]))
        bodies   = list(map(word, nodes["body"]))
        scripts  = []

        for node in nodes["command"]:
            if not (args := unwrap(argv(node))):
                continue

            commands.append(args)
            joins.append(joined(node))
            scopes.append(scope := enclosing(node))
            writes += edits(args)

            match program(args[0]), Interpreter.from_head(args[0]):
                case "eval", _: scripts.append((scope, " ".join(args[1:])))
                case _, Interpreter(shell=True) as shell:
                    scripts += [(scope, script) for script in shell.handed(
                        args,
                        bodies
                    )]
                case _, Interpreter() as python:
                    writes += chain.from_iterable(
                        map(python_writes, python.handed(args, bodies))
                    )

        for scope, script in scripts if nesting < 3 else []:
            inner = cls.parsed(script, nesting + 1)
            # A negative count marks the nested script's shell apart from offsets.
            around    = (*scope, -len(scopes))
            commands += inner.commands
            joins    += inner.joins
            scopes   += [(*around, *nested) for nested in inner.scopes]
            writes   += inner.writes

        return cls(
            commands = tuple(commands),
            joins    = tuple(joins),
            scopes   = tuple(scopes),
            writes   = tuple(writes)
        )


@dataclass(frozen=True, kw_only=True)
class Interpreter(Usage):
    """
    A shell or a Python interpreter, which runs the script its `-c` hands it
    or else the program it reads from standard input, reading its options as
    `Usage` declares them beside these fields:

    - `shell`, which holds for a shell, whose `-c` reads its script from the
      first operand and whose `-s` reads standard input, and not for Python,
      whose `-c` takes the script as its value
    - `glued`, whether a letter in `valued` takes the rest of its cluster as
      its value, as zsh reads `-o`, where bash and dash take the next word
      and read on through the cluster
    - `whole`, the long options a shell reads by their exact names with one
      dash or two, ahead of its first cluster, as bash reads `-posix`
    """

    glued : bool     = False
    shell : bool     = False
    whole : Set[str] = frozenset()

    @classmethod
    def from_head(cls, head: str) -> Self | None:
        """
        Finds the interpreter the command word `head` runs, meaning a POSIX
        shell or a Python interpreter named bare, by its path, or by its
        release, such as `python3.14`, or `None` for any other program.
        """
        name     = program(head)
        release  = name.removeprefix("python")
        numbered = release.startswith("3.") and release[2:].isdigit()

        if name.startswith("python") and (release in {"", "3"} or numbered):
            return cls.known()["python"]
        return cls.known().get(name)

    def handed(self, args: Sequence[str], bodies: Sequence[str]) -> Sequence[str]:
        """
        Reads the options in `args` to find where the program the
        interpreter runs comes from, where it reads standard input once no
        operand is left after its options and their values, or where a shell
        carries `-s`.

        Returns:
            The script `-c` hands it, the heredoc bodies and here-strings in
            `bodies` where it reads standard input, or nothing where it runs a
            file.
        """
        words      = self.unclustered(args[1:]) if self.shell else args[1:]
        read, rest = self.partition(words)
        names      = [option.name for option in read]

        if "-c" in names and not self.shell:
            return [read[names.index("-c")].value]
        if "-c" in names and rest:
            return rest[:1]
        if not rest or self.shell and "-s" in names:
            return bodies
        return ()

    @staticmethod
    @cache
    def known() -> dict[str, Interpreter]:
        """
        Declares each POSIX shell by the name it runs under and Python by
        its kind, beside the options each reads ahead of its program as its
        source lists them, where bash reads `-O` as taking a shell option's
        name and zsh reads it as a flag.
        """
        bash = Interpreter(
            shell  = True,
            valued = {"--init-file", "--rcfile", "-O", "-o"},
            whole  = {
                "--debug", "--debugger", "--dump-po-strings", "--dump-strings",
                "--help", "--init-file", "--login", "--noediting",
                "--noprofile", "--norc", "--posix", "--pretty-print",
                "--rcfile", "--restricted", "--verbose", "--version"
            }
        )

        return {
            "bash"   : bash,
            "dash"   : Interpreter(shell=True, valued={"-o"}),
            "python" : Interpreter(
                valued = {"--check-hash-based-pycs", "-W", "-X", "-c"}
            ),
            "sh"     : bash,
            "zsh"    : Interpreter(glued=True, shell=True, valued={"--emulate", "-o"})
        }

    def unclustered(self, args: Sequence[str]) -> list[str]:
        """
        Rewrites the options at the front of a shell's `args` as one word
        per option, each followed by the value it takes.

        The long options in `whole` are read first, spelled with one dash
        or two. Each short option cluster after them, whether it opens on
        `-` or on the `+` that turns an option off, is read one letter per
        word, where a letter in `valued` takes the rest of its cluster as
        its value when `glued` holds and anything is left, and the next word
        after the cluster otherwise.
        """
        words, rest = [], list(args)
        while rest and {f"-{rest[0]}", rest[0]} & self.whole:
            word = rest.pop(0)
            words.append(word if word in self.whole else f"-{word}")
            if words[-1] in self.valued and rest:
                words.append(rest.pop(0))
        while rest and rest[0][:1] in {"+", "-"} and rest[0] != "--":
            word    = rest.pop(0)
            cluster = word[1:].isalnum()
            options = [f"-{letter}" for letter in word[1:]] if cluster else [word]
            for position, option in enumerate(options, start=2):
                glued = word[position:] if cluster and self.glued else ""
                words.append(option)
                if option in self.valued and (glued or rest):
                    words.append(glued or rest.pop(0))
                    if glued:
                        break
        return [*words, *rest]


@dataclass(frozen=True, kw_only=True)
class Wrapper(Usage):
    """
    A program that runs the command after its own arguments, reading its
    options as `Usage` declares them beside these fields:

    - `leading`, how many operands it reads before the command, such as the
      duration `timeout` takes
    - `separated`, whether the command follows its first `--`, as `mise
      exec` reads the tools it loads from the operands ahead of that `--`
    - `splits`, the options among `valued` whose string `env` splits into
      further words standing where the option stood
    """

    leading   : int      = 0
    separated : bool     = False
    splits    : Set[str] = frozenset()

    @staticmethod
    @cache
    def known() -> dict[str, Wrapper]:
        """
        Declares each wrapper by the name it runs under, beside the options
        taking a value that its manual page or its source lists for GNU and
        for macOS.
        """
        return {
            "-": Wrapper(),

            "arch": Wrapper(
                clusters = False,
                valued   = {"--arch", "--d", "--e", "-arch", "-d", "-e"}
            ),

            "caffeinate" : Wrapper(valued={"-t", "-w"}),
            "command"    : Wrapper(),

            "env": Wrapper(
                flags = {
                    "--block-signal", "--debug", "--default-signal",
                    "--help", "--ignore-environment", "--ignore-signal",
                    "--list-signal-handling", "--null", "--version"
                },
                splits = {"--split-string", "-S"},
                valued = {
                    "--argv0", "--chdir", "--env0-from", "--quoting-style",
                    "--split-string", "--unset", "-C", "-P",
                    "-S", "-a", "-u"
                }
            ),

            "exec": Wrapper(valued={"-a"}),

            "nice": Wrapper(
                flags  = {"--help", "--version"},
                valued = {"--adjustment", "-n"}
            ),

            "nocorrect" : Wrapper(),
            "noglob"    : Wrapper(),
            "nohup"     : Wrapper(),

            "stdbuf": Wrapper(
                flags  = {"--help", "--version"},
                valued = {"--error", "--input", "--output", "-e", "-i", "-o"}
            ),

            "sudo": Wrapper(
                flags = {
                    "--askpass", "--background", "--bell",
                    "--edit", "--help", "--list",
                    "--login", "--no-update", "--non-interactive",
                    "--preserve-env", "--preserve-groups", "--remove-timestamp",
                    "--reset-timestamp", "--set-home", "--shell",
                    "--stdin", "--validate", "--version"
                },
                valued = {
                    "--auth-type", "--chdir", "--chroot", "--close-from",
                    "--command-timeout", "--group", "--host", "--login-class",
                    "--other-user", "--prompt", "--role", "--type",
                    "--user", "-C", "-D", "-R",
                    "-T", "-U", "-a", "-c",
                    "-g", "-h", "-p",
                    "-r", "-t", "-u"
                }
            ),

            "time": Wrapper(
                flags = {
                    "--append", "--help", "--portability",
                    "--quiet", "--verbose", "--version"
                },
                valued = {"--format", "--output-file", "-f", "-o"}
            ),

            "timeout": Wrapper(
                flags = {
                    "--foreground", "--help", "--preserve-status",
                    "--verbose", "--version"
                },
                leading = 1,
                valued  = {"--kill-after", "--signal", "-k", "-s"}
            ),

            "xargs": Wrapper(
                flags = {
                    "--eof", "--exit", "--help", "--interactive",
                    "--max-lines", "--no-run-if-empty", "--null", "--open-tty",
                    "--replace", "--show-limits", "--verbose", "--version"
                },
                optional = {"-e", "-i", "-l"},
                valued   = {
                    "--arg-file", "--delimiter", "--max-args", "--max-chars",
                    "--max-procs", "--process-slot-var", "-E", "-I",
                    "-J", "-L", "-P",
                    "-R", "-S", "-a",
                    "-d", "-n", "-s"
                }
            )
        }

    def runs(self, args: Sequence[str]) -> tuple[str, ...]:
        """
        Reads past the wrapper's options in `args` and the value each takes,
        then past the variables it sets and the operands it reads before the
        command. The string an option in `splits` names is read as the words
        it splits into, standing where the option stood, unless its quote
        never closes. A `separated` wrapper reads past every word up to its
        first `--` instead.

        Returns:
            The words the wrapper runs as a command.
        """
        if self.separated:
            return tuple(dropwhile(lambda word: word != "--", args))[1:]

        read, rest = self.partition(args)
        for option in read:
            if option.name in self.splits:
                # `env -S` reads `\_` as a blank between words or inside double quotes.
                spaced = option.value.replace("\\_", " ")
                # `env` ends the string at a `\c` outside quotes and keeps one inside.
                for words in (spaced.partition("\\c")[0], spaced):
                    # `env` refuses a string whose quote never closes and runs nothing.
                    with suppress(ValueError):
                        return self.runs((*split(words), *option.rest))
        return tuple(dropwhile(lambda word: "=" in word, rest))[self.leading :]


@dataclass(frozen=True, kw_only=True)
class Launcher(Usage):
    """
    A tool that runs a command under one of its subcommands, as `mise exec`
    and `uv run` do, reading the options ahead of that subcommand as `Usage`
    declares them beside `verbs`, which holds the wrapper or launcher
    reading the words after each subcommand that runs a command, under the
    word naming that subcommand.
    """

    verbs: Mapping[str, Launcher | Wrapper]

    @staticmethod
    @cache
    def known() -> dict[str, Launcher | Wrapper]:
        """
        Declares each launcher by the name it runs under, beside the options
        taking a value that `mise --help`, `uv --help`, `uv run --help`, and
        `uv tool run --help` list, where uv reads its global options after a
        subcommand as readily as before it and `uvx` reads its words as `uv
        tool run` does.
        """
        uv = {
            "--allow-insecure-host", "--cache-dir", "--color",
            "--config-file", "--directory", "--project"
        }
        resolving = uv | {
            "--config-setting", "--config-settings-package", "--default-index",
            "--env-file", "--exclude-newer", "--exclude-newer-package",
            "--extra-index-url", "--find-links", "--fork-strategy",
            "--index", "--index-strategy", "--index-url",
            "--keyring-provider", "--link-mode",
            "--no-binary-package", "--no-build-isolation-package",
            "--no-build-package", "--no-sources-package",
            "--prerelease", "--prerelease-package",
            "--python", "--python-platform",
            "--refresh-package", "--reinstall-package",
            "--resolution", "--upgrade-group",
            "--upgrade-package", "--with",
            "--with-editable", "--with-requirements",
            "-C", "-P",
            "-f", "-i",
            "-p", "-w"
        }
        execute = Wrapper(separated=True)
        tool    = Wrapper(
            valued = resolving | {
                "--build-constraints", "--constraints", "--from", "--overrides",
                "--torch-backend", "-b", "-c"
            }
        )
        project = Wrapper(
            valued = resolving | {
                "--extra", "--group", "--no-editable-package", "--no-extra",
                "--no-group", "--only-group", "--package"
            }
        )

        return {
            "mise": Launcher(
                valued = {"--cd", "--env", "--jobs", "-C", "-E", "-j"},
                verbs  = {"exec": execute, "x": execute}
            ),

            "uv": Launcher(
                valued = uv,
                verbs  = {
                    "run"  : project,
                    "tool" : Launcher(valued=uv, verbs={"run": tool})
                }
            ),

            "uvx": tool
        }

    def runs(self, args: Sequence[str]) -> tuple[str, ...] | None:
        """
        Reads past the tool's own options in `args` to the subcommand after
        them, and past the words that subcommand reads as `verbs` declares.

        Returns:
            The words the subcommand runs as a command, or `None` where
            `verbs` holds no such subcommand.
        """
        rest = self.operands(args)
        verb = self.verbs.get(rest[0]) if rest else None

        return verb.runs(rest[1:]) if verb else None


def argv(node: SgNode) -> tuple[str, ...]:
    """
    Reads the argument vector of a `command` node, its name first.

    The bash grammar reads every word after a redirection in the middle of a
    command as a further destination of that redirection, so those words are
    taken back into the vector after the command's own arguments.
    """
    parts = [node.field("name"), *node.field_children("argument")]
    if (parent := node.parent()) and parent.kind() == "redirected_statement":
        for trailing in parent.field_children("redirect"):
            parts += trailing.field_children("destination")[1:]
    return tuple(word(part) for part in parts if part is not None)


def captures(command: str) -> dict[str, list[SgNode]]:
    """
    Collects from `command` every `command` node, the destination following
    the operator of each redirection writing a file, and each heredoc body
    and the word of each here-string, under `command`, `redirect`, and
    `body`, each list in source order.
    """
    root   = SgRoot(command, "bash").root()
    bodies = [
        *root.find_all(kind="heredoc_body"),
        *(named(node)[-1] for node in root.find_all(kind="herestring_redirect"))
    ]
    return {
        "body"     : sorted(bodies, key=lambda node: node.range().start.index),
        "command"  : root.find_all(kind="command"),
        "redirect" : [
            destination
            for node in root.find_all(kind="file_redirect")
            if (destination := node.field("destination"))
            and (operator := destination.prev())
            and operator.kind() in {"&>", "&>>", ">", ">>", ">|"}
        ]
    }


def enclosing(node: SgNode) -> tuple[int, ...]:
    """
    Lists where each subshell, command substitution, and process
    substitution around a command starts, outermost first, each running in
    a shell of its own, so two commands share the directory scope a `cd`
    belongs to only as far as the two lists agree.
    """
    return tuple(
        around.range().start.index
        for around in reversed(node.ancestors())
        if around.kind() in {"command_substitution", "process_substitution", "subshell"}
    )


def joined(node: SgNode) -> str:
    """
    Names the operator joining the command `node` to the commands before it
    in an `&&` or `||` list, which is the operator ahead of the side of that
    list the command opens, or an empty string where anything else comes
    before it, such as a `;`, a newline, or the start of a script. A command
    anywhere in a pipeline takes the operator ahead of that pipeline, since
    an `&&` or `||` list joins whole pipelines.

    The bash grammar holds an operator that follows a heredoc's opening
    line, and the commands after it, inside that heredoc's redirection, so
    the operator is read there as well.
    """
    while (parent := node.parent()) is not None and (
        not any(sibling.is_named() for sibling in node.prev_all())
        or parent.kind() == "pipeline"
    ):
        node = parent

    if parent is None or parent.kind() not in {"heredoc_redirect", "list"}:
        return ""

    operator = (parent.children()[1] if parent.kind() == "list" else node.prev()).kind()

    return operator if operator in {"&&", "||"} else ""


def named(node: SgNode) -> list[SgNode]:
    """
    Lists the children of `node` the grammar names, leaving out each
    operator and punctuation mark.
    """
    return [child for child in node.children() if child.is_named()]


def stripped(args: Sequence[str]) -> tuple[str, ...]:
    """
    Removes each leading wrapper `Wrapper.known` declares from `args` as
    `Wrapper.runs` reads it, and a `mise exec` as `Launcher.runs` reads
    it, leaving uv's launches and their options in place. A wrapper counts
    whether its word names it bare or by its path, such as `/usr/bin/env`.

    Returns:
        The words the innermost wrapper or `mise exec` runs, or `args`
        itself where neither leads it.
    """
    match program(args[0]) if args else "", args[1:]:
        case "mise", rest if (ran := Launcher.known()["mise"].runs(rest)) is not None:
            return stripped(ran)
        case name, rest if wrapper := Wrapper.known().get(name):
            return stripped(wrapper.runs(rest))
    return tuple(args)


def unwrap(args: Sequence[str]) -> Sequence[str]:
    """
    Takes every wrapper `stripped` removes off `args`, and each launch
    `Launcher.known` declares, such as a `uv run` or a `uvx`, with its
    options as well.
    """
    match stripped(args):
        case (head, *rest) if (launcher := Launcher.known().get(program(head))) and (
            ran := launcher.runs(rest)
        ) is not None:
            return unwrap(ran)
        case bare: return bare


def word(node: SgNode) -> str:
    """
    Reads the text an argument node stands for, removing the quotes around
    a string and each backslash outside quotes from before the character it
    escapes, and joining the parts of a concatenation, the way bash removes
    quotes before running a command.

    Returns:
        The word as bash hands it to the command.
    """
    raw = node.text()
    match node.kind():
        case "string" | "raw_string" : return raw[1:-1]
        case "ansi_c_string"         : return raw[2:-1]
        case "word": return sub(r"\\(.)", r"\1", raw)
        case "command_name" | "concatenation": return "".join(map(word, named(node)))
    return raw
