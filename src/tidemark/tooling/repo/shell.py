"""
Parses a shell command line with the bash grammar `ast-grep-py`
ships into the simple commands it runs, for the repository
audit in `tidemark.tooling.repo.tree` and the task listing in
`tidemark.site.docs.repository`.

A script handed to `bash -c`, `sh -c`, or `eval` is parsed in turn, as is
a heredoc body or a here-string fed to a shell reading standard input. Each
command is read past the wrappers `Wrapper` declares, such as `env`, `sudo`,
and `timeout`, and past the launches `Launcher` declares, such as `mise
exec` and `uv run`, the way each one reads its own options.
"""

from ast_grep_py     import SgNode, SgRoot
from collections.abc import Iterator, Mapping, Sequence, Set
from contextlib      import suppress
from dataclasses     import dataclass
from functools       import cache
from itertools       import dropwhile
from pathlib         import PurePosixPath
from re              import sub
from shlex           import split
from typing          import Self


@dataclass(frozen=True, kw_only=True)
class Option:
    """
    One option at the front of an argument vector, as the option it names,
    the value it takes or an empty string, and the words after both.
    """

    name  : str
    rest  : Sequence[str]
    value : str


@dataclass(frozen=True, kw_only=True)
class Usage:
    """
    The options a program reads ahead of its operands, through these fields:

    - `valued`, the options taking a value
    - `optional`, its short options taking a value only from the rest of
      their own word, such as the replace string `xargs -i` takes
    - `flags`, its long options taking no value, which a program declares
      where it reads a unique prefix of a long option as that option, as
      `getopt_long` does, and leaves empty where it reads long options only
      by their exact names
    - `clusters`, whether it reads a word such as `-0I` as a cluster of short
      options as `getopt` does, whereas `arch` reads `-arm64e` whole as an
      architecture
    """

    clusters : bool     = True
    flags    : Set[str] = frozenset()
    optional : Set[str] = frozenset()
    valued   : Set[str] = frozenset()

    @property
    def longs(self) -> Set[str]:
        """
        Holds every long option a program declaring its flags takes, its
        flags beside the long options in `valued`, so a unique prefix of one
        reads as that option, and nothing for a program declaring none.
        """
        if not self.flags:
            return frozenset()

        return self.flags | {name for name in self.valued if name.startswith("--")}

    def operands(self, args: Sequence[str]) -> Sequence[str]:
        """
        Reads past each leading option in `args` beside the value it takes,
        read as `options` reads them, and past a `--` separator.

        Returns:
            The words of `args` from its first operand on.
        """
        return self.partition(args)[1]

    def options(self, args: Sequence[str]) -> Iterator[Option]:
        """
        Yields each option `args` opens with, reading each word as `sets`
        does, so a cluster yields every option it holds, and stops after a
        `--` or before the first operand.
        """
        rest = args
        while rest and rest[0].startswith("-"):
            word, rest = rest[0], rest[1:]
            if word == "--":
                yield Option(name=word, rest=rest, value="")
                return
            *ahead, (name, value) = self.sets(word)
            if value is None:
                value, rest = rest[0] if rest else "", rest[1:]
            for option, glued in [*ahead, (name, value)]:
                yield Option(name=option, rest=rest, value=glued)

    def partition(self, args: Sequence[str]) -> tuple[list[Option], Sequence[str]]:
        """
        Splits `args` into the options it opens with, read as `options`
        reads them, and the words from its first operand on.
        """
        read = list(self.options(args))

        return read, read[-1].rest if read else args

    def sets(self, arg: str) -> list[tuple[str, str | None]]:
        """
        Reads the option `arg` as each option it sets, beside the value
        glued to each.

        Returns:
            Each option's name beside its glued value, which is an empty
            string for an option taking none and `None` for one taking the
            next word, which only the last option can take.
        """
        if arg.startswith("--"):
            name, glued, value = arg.partition("=")
            known              = [full for full in self.longs if full.startswith(name)]
            name               = known[0] if len(known) == 1 else name
            return [(name, value if glued or name not in self.valued else None)]
        if arg in self.valued:
            return [(arg, None)]

        cluster = arg[1:] if self.clusters else ""
        for position, letter in enumerate(cluster):
            ahead = [(f"-{flag}", "") for flag in cluster[:position]]
            glued = cluster[position + 1 :]
            if f"-{letter}" in self.optional:
                return [*ahead, (f"-{letter}", glued)]
            if f"-{letter}" in self.valued:
                return [*ahead, (f"-{letter}", glued or None)]

        if not cluster.isalnum():
            return [(arg, "")]

        return [(f"-{letter}", "") for letter in cluster]


@dataclass(frozen=True)
class Script:
    """
    What one command line runs, where `commands` holds each simple command
    as its argument vector with wrappers such as `sudo` and `uv run`
    removed, in source order within each script and the commands of a nested
    script following every command of the line that runs it.
    """

    commands: tuple[tuple[str, ...], ...]

    @classmethod
    def parsed(cls, command: str, nesting: int = 0) -> Self:
        """
        Reads the commands `command` runs, parsing any script it hands to a
        shell or to `eval`, down to three levels of nesting.
        """
        nodes    = captures(command)
        commands = []
        bodies   = list(map(word, nodes["body"]))
        scripts  = []

        for node in nodes["command"]:
            if not (args := unwrap(argv(node))):
                continue

            commands.append(args)

            match program(args[0]), Interpreter.from_head(args[0]):
                case "eval", _: scripts.append(" ".join(args[1:]))
                case _, Interpreter(shell=True) as shell:
                    scripts += list(shell.handed(args, bodies))

        for script in scripts if nesting < 3 else []:
            commands += cls.parsed(script, nesting + 1).commands

        return cls(commands=tuple(commands))


@dataclass(frozen=True, kw_only=True)
class Interpreter(Usage):
    """
    A shell or a Python interpreter, which runs the script its `-c` hands it
    or else the program it reads from standard input, reading its options as
    `Usage` declares them beside `shell`, `glued`, and `whole`.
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
        source lists them.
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
    options as `Usage` declares them beside `leading`, `separated`, and
    `splits`.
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
        then past the variables it sets and the operands it reads before
        the command.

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
    declares them beside `verbs`.
    """

    verbs: Mapping[str, Launcher | Wrapper]

    @staticmethod
    @cache
    def known() -> dict[str, Launcher | Wrapper]:
        """
        Declares each launcher by the name it runs under, beside the options
        taking a value that `mise --help`, `uv --help`, `uv run --help`, and
        `uv tool run --help` list.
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
    """
    parts = [node.field("name"), *node.field_children("argument")]
    if (parent := node.parent()) and parent.kind() == "redirected_statement":
        for trailing in parent.field_children("redirect"):
            parts += trailing.field_children("destination")[1:]
    return tuple(word(part) for part in parts if part is not None)


def captures(command: str) -> dict[str, list[SgNode]]:
    """
    Collects from `command` every `command` node and each heredoc body and
    here-string word, under `command` and `body`, each list in source order.
    """
    root   = SgRoot(command, "bash").root()
    bodies = [
        *root.find_all(kind="heredoc_body"),
        *(named(node)[-1] for node in root.find_all(kind="herestring_redirect"))
    ]
    return {
        "body"    : sorted(bodies, key=lambda node: node.range().start.index),
        "command" : root.find_all(kind="command")
    }


def named(node: SgNode) -> list[SgNode]:
    """
    Lists the children of `node` the grammar names, leaving out each
    operator and punctuation mark.
    """
    return [child for child in node.children() if child.is_named()]


def program(text: str) -> str:
    """
    Names the program `text` runs as a command by its last path component,
    dropping the `.exe` suffix WSL requires on a Windows program.
    """
    return PurePosixPath(text).name.removesuffix(".exe")


def stripped(args: Sequence[str]) -> tuple[str, ...]:
    """
    Removes each leading wrapper `Wrapper.known` declares from `args` as
    `Wrapper.runs` reads it, and a `mise exec` as `Launcher.runs` reads it,
    leaving uv's launches and their options in place.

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
    escapes, and joining the parts of a concatenation.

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
