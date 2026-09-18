"""
Reads a POSIX argument vector, telling an option from an operand and a
short cluster from a long flag, for the git rules in `hooks.git`, the write
detection in `hooks.writes`, and the parser in `hooks.shell`.

Nothing here knows about git, about tree-sitter, or about this project, so
each function answers one question about an arbitrary command line.
"""

from collections.abc import Collection, Sequence


def flagged(args: Sequence[str], letter: str) -> int | None:
    """
    Returns the index of the first short option cluster in `args` holding
    `letter` and followed by a value, such as `-c` or `-lc`, or `None`.
    """
    return next(
        (index for index, arg in enumerate(args[:-1]) if short(arg, letter)),
        None
    )


def operands(args: Sequence[str], valued: Collection[str] = ()) -> Sequence[str]:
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


def spread(args: Sequence[str], valued: Collection[str] = frozenset()) -> list[str]:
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

