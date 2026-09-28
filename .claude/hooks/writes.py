"""
Reports which files a command writes, covering the operands of a copying or
touching command, the files `sed` and `perl` rewrite in place, and the paths
Python code opens for writing, for the parser in `hooks.shell`.
"""

from ast       import Call, Constant, parse as parse_python, walk
from itertools import pairwise, takewhile
from pathlib   import PurePosixPath

from hooks.options import Usage, program, short

TIMES = frozenset({"-A", "-d", "-r", "-t"})


def destinations(names: list[str], values: dict[str, str]) -> list[str]:
    """
    Lists the paths a `cp`, `mv`, `install`, or `ln` writes, meaning each
    source's name inside the destination folder when `-t` names one, the
    destination is `.` or `..` or ends in `/`, or several sources share it,
    and otherwise the destination itself.
    """
    folder      = values.get("-t") or values.get("--target-directory")
    sources     = [name for name in names if name != folder] if folder else names[:-1]
    destination = folder or (names[-1] if names else "")
    if folder or destination.rpartition("/")[2] in {"", ".", ".."} or len(sources) > 1:
        return [
            str(PurePosixPath(destination, PurePosixPath(source).name))
            for source in sources
        ]
    return [destination]


def edits(args: tuple[str, ...]) -> list[str]:
    """
    Lists the files a file-writing command writes, meaning the operands of
    `tee` and `touch` past any option that takes a value, what `cp`, `mv`,
    `install`, and `ln` write, and the files `sed -i` and `perl -i` rewrite
    in place.
    """
    name, rest = program(args[0]), args[1:]
    named      = [arg for arg in rest if arg and not arg.startswith("-")]
    values     = dict(pairwise(rest))
    match name:
        case "tee"   : return list(Usage().operands(rest))
        case "touch" : return list(Usage(valued=TIMES).operands(rest))
        case "cp" | "install" | "ln" | "mv": return destinations(named, values)
        case "sed" if any(map(in_place, rest)):
            flags   = ("-e", "--expression", "-f", "--file")
            scripts = {value for flag, value in pairwise(rest) if flag in flags}
            kept    = [arg for arg in named if arg not in scripts]
            return kept if scripts else kept[1:]
        case "perl" if any(map(in_place, rest)):
            code = {
                value for flag, value in pairwise(rest)
                if short(flag, "e") and flag.endswith("e")
            }
            return [arg for arg in named if arg not in code]
    return []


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
    # The letter test separates the mode from the file name in both call shapes.
    values = [*call.args, *(keyword.value for keyword in call.keywords)]
    modes  = [str(value.value) for value in values if isinstance(value, Constant)]
    return any(
        set(mode) <= set("rwxabt+") and any(char in mode for char in "wax")
        for mode in modes
    )


def python_writes(code: str) -> list[str]:
    """
    Finds the path-like string constants in Python `code` that writes a
    file, returning an empty list for code that writes nothing or does not
    parse.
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
