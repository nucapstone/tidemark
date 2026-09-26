"""
Reads a POSIX argument vector, telling the program a command runs from the
path naming it, an option from an operand and from the value it takes, and a
short cluster from a long flag, for the git rules in `hooks.git`, the write
detection in `hooks.writes`, and the parser in `hooks.shell`.

Nothing here depends on git, on tree-sitter, or on this project, so each
function reads an arbitrary command line and nothing more.
"""

from collections.abc import Collection, Iterator, Sequence
from dataclasses     import dataclass
from itertools       import takewhile
from pathlib         import PurePosixPath


def flagged(args: Sequence[str], letter: str) -> int | None:
    """
    Returns the index of the first short option cluster in `args` holding
    `letter` and followed by a value, such as `-c` or `-lc`, or `None`.
    """
    return next(
        (index for index, arg in enumerate(args[:-1]) if short(arg, letter)),
        None
    )


@dataclass(frozen=True, kw_only=True)
class Option:
    """
    One option at the front of an argument vector, as the option it names,
    the value it takes or an empty string, and the words after both.
    """

    name  : str
    rest  : Sequence[str]
    value : str


def named(
    arg    : str,
    valued : Collection[str],
    *,
    longs  : Collection[str] = ()
) -> tuple[str, str | None]:
    """
    Splits the option `arg` into the option it names and the value glued
    to it.

    A long option is read by its exact name, or, where `longs` holds every
    long option the program takes, by a prefix of exactly one of them,
    as `getopt_long` reads it, and takes a value where `valued` names the
    option. A short option cluster such as `-Eu` takes one at its first
    letter whose option `valued` names, reading the rest of the word as
    that value.

    Returns:
        The option's name beside its glued value, which is an empty string
        for an option taking none and `None` for one taking the next word.
    """
    if arg.startswith("--"):
        name, glued, value = arg.partition("=")
        known              = [full for full in longs if full.startswith(name)]
        name               = known[0] if name not in longs and len(known) == 1 else name
        return name, value if glued or name not in valued else None
    if arg in valued:
        return arg, None
    for position, letter in enumerate(takewhile(str.isalpha, arg[1:]), start=2):
        if f"-{letter}" in valued:
            return f"-{letter}", arg[position:] or None
    return arg, ""


def operands(
    args   : Sequence[str],
    valued : Collection[str] = (),
    *,
    longs  : Collection[str] = ()
) -> Sequence[str]:
    """
    Steps over each leading option in `args` beside the value it takes, read
    as `options` reads them, and over a `--` separator.

    Returns:
        The words of `args` from its first operand on.
    """
    read = [option.rest for option in options(args, valued, longs=longs)]
    return read[-1] if read else args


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
    as `-f`, `-fu`, or `-xdf` for `f`.
    """
    cluster = arg.removeprefix("-")

    return arg.startswith("-") and cluster.isalpha() and letter in cluster


def options(
    args   : Sequence[str],
    valued : Collection[str] = (),
    *,
    longs  : Collection[str] = ()
) -> Iterator[Option]:
    """
    Yields each option `args` opens with, reading each word as `named` does,
    and stops after a `--` or before the first operand.
    """
    # `getopt` needs every option a program takes and raises on one left out of it.
    rest = args
    while rest and rest[0].startswith("-"):
        word, rest = rest[0], rest[1:]
        if word == "--":
            yield Option(name=word, rest=rest, value="")
            return
        name, value = named(word, valued, longs=longs)
        if value is None:
            value, rest = rest[0] if rest else "", rest[1:]
        yield Option(name=name, rest=rest, value=value)
