"""
Reads a POSIX argument vector, telling the program a command runs from the
path naming it, an option from an operand and from the value it takes, and a
short cluster from a long flag, for the git rules in `hooks.git`, the write
detection in `hooks.writes`, and the parser in `hooks.shell`.

Nothing here depends on git, on tree-sitter, or on this project, so each
record and function reads an arbitrary command line and nothing more.
"""

from collections.abc import Iterator, Sequence, Set
from dataclasses     import dataclass
from pathlib         import PurePosixPath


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

    def named(self, arg: str) -> tuple[str, str | None]:
        """
        Splits the option `arg` into the option it names and the value glued
        to it.

        A long option is read by its exact name or by a prefix of exactly
        one of `longs`, and takes a value where `valued` names the option.
        A program reading its options through `getopt` reads a short
        option cluster such as `-0u` up to its first character whose option
        `valued` or `optional` names, taking the rest of the word as that
        option's value, where an option in `optional` never takes the next
        word. Where `clusters` is off, only a word `valued` names exactly
        takes a value.

        Returns:
            The option's name beside its glued value, which is an empty string
            for an option taking none and `None` for one taking the next word.
        """
        if arg.startswith("--"):
            name, glued, value = arg.partition("=")
            known              = [full for full in self.longs if full.startswith(name)]
            name               = known[0] if len(known) == 1 else name
            return name, value if glued or name not in self.valued else None
        if arg in self.valued:
            return arg, None
        if self.clusters:
            for position, letter in enumerate(arg[1:], start=2):
                if f"-{letter}" in self.optional:
                    return f"-{letter}", arg[position:]
                if f"-{letter}" in self.valued:
                    return f"-{letter}", arg[position:] or None
        return arg, ""

    def operands(self, args: Sequence[str]) -> Sequence[str]:
        """
        Steps over each leading option in `args` beside the value it takes,
        read as `options` reads them, and over a `--` separator.

        Returns:
            The words of `args` from its first operand on.
        """
        return self.partition(args)[1]

    def options(self, args: Sequence[str]) -> Iterator[Option]:
        """
        Yields each option `args` opens with, reading each word as `named`
        does, and stops after a `--` or before the first operand.
        """
        # `getopt` needs every option a program takes and raises on one left out of it.
        rest = args
        while rest and rest[0].startswith("-"):
            word, rest = rest[0], rest[1:]
            if word == "--":
                yield Option(name=word, rest=rest, value="")
                return
            name, value = self.named(word)
            if value is None:
                value, rest = rest[0] if rest else "", rest[1:]
            yield Option(name=name, rest=rest, value=value)

    def partition(self, args: Sequence[str]) -> tuple[list[Option], Sequence[str]]:
        """
        Splits `args` into the options it opens with, read as `options`
        reads them, and the words from its first operand on.
        """
        read = list(self.options(args))

        return read, read[-1].rest if read else args


def program(word: str) -> str:
    """
    Names the program `word` runs as a command by its last path component,
    dropping the `.exe` suffix WSL requires on a Windows program, so
    `/usr/bin/git` and `git.exe` both name `git`.
    """
    return PurePosixPath(word).name.removesuffix(".exe")


def short(arg: str, letter: str) -> bool:
    """
    Reports whether `arg` is a short option cluster holding `letter`, such
    as `-f`, `-fu`, `-4f`, or `-xdf` for `f`.
    """
    cluster = arg.removeprefix("-")

    return arg.startswith("-") and cluster.isalnum() and letter in cluster
