"""
Pins how `tidemark.tooling.repo.shell` reads a shell command line, covering
option parsing, interpreter detection, wrapper and launcher unwrapping, and
nested script extraction.
"""

from pytest import mark, param

from tidemark.tooling.repo.shell import (
    Interpreter, Script, Usage, Wrapper, program, stripped
)


@mark.parametrize(
    ("text", "expected"),
    [
        param("/usr/bin/git", "git", id="unix-path"),
        param("git.exe", "git", id="windows-suffix"),
        param("uv", "uv", id="bare")
    ]
)
def test_program_names_the_command_without_its_path_or_windows_suffix(
    expected : str,
    text     : str
):
    """
    Asserts that `program` drops leading path segments and a trailing
    `.exe`.
    """
    assert program(text) == expected


def test_interpreter_extracts_scripts_from_flags_and_stdin():
    """
    Asserts that `Interpreter.handed` reads `-c` scripts for shells and
    Python, heredoc bodies for stdin or `-s`, and nothing for a script file.
    """
    bash   = Interpreter.known()["bash"]
    python = Interpreter.known()["python"]
    zsh    = Interpreter.known()["zsh"]

    assert list(
        bash.handed(
            ["bash", "-posix", "-O", "extglob", "-euo", "pipefail", "-c", "echo hi"],
            []
        )
    ) == ["echo hi"]
    assert list(
        zsh.handed(["zsh", "-oerrexit", "-s", "arg"], ["echo stdin"])
    ) == ["echo stdin"]
    assert list(bash.handed(["bash", "script.sh"], ["echo ignored"])) == []
    assert list(python.handed(["python", "-c", "print(1)"], [])) == ["print(1)"]


@mark.parametrize(
    ("head", "expected"),
    [
        param("bash", True, id="bash"),
        param("/bin/sh", True, id="sh"),
        param("zsh", True, id="zsh"),
        param("dash", True, id="dash"),
        param("python3.15", False, id="python-release"),
        param("fish", None, id="unknown")
    ]
)
def test_interpreter_recognizes_shells_and_python_by_head(
    expected : bool | None,
    head     : str
):
    """
    Asserts that `Interpreter.from_head` finds POSIX shells and Python
    interpreters and returns `None` for other programs.
    """
    found = Interpreter.from_head(head)

    assert (found.shell if found else None) is expected


def test_stripped_removes_wrappers_and_mise_exec_while_keeping_uv_run():
    """
    Asserts that `stripped` strips leading wrappers and `mise exec` while
    leaving `uv run` and its flags intact for lockfile checks.
    """
    assert stripped(
        ["/usr/bin/env", "mise", "x", "--", "uv", "run", "--locked", "pytest"]
    ) == ("uv", "run", "--locked", "pytest")
    assert stripped([]) == ()
    assert Wrapper(separated=True).runs(["python", "--", "pytest"]) == ("pytest",)


@mark.parametrize(
    ("command", "expected"),
    [
        param(
            "env -S 'bash -euo pipefail' script.sh",
            [("bash", "-euo", "pipefail", "script.sh")],
            id = "env-split-string"
        ),
        param(
            "env -S 'echo\\_hi\\cignored' ok",
            [("echo", "hi", "ok")],
            id = "env-escaped-blank-and-stop"
        ),
        param(
            (
                "env FOO=1 timeout 30 sudo -u root mise x -- uv run --locked tidemark "
                "catalog"
            ),
            [("tidemark", "catalog")],
            id = "stacked-wrappers-and-launchers"
        ),
        param(
            "eval 'tidemark run'",
            [("eval", "tidemark run"), ("tidemark", "run")],
            id = "eval-nested"
        ),
        param(
            "sh -c 'echo \"a\" \\x' > out.txt extra",
            [("sh", "-c", 'echo "a" \\x', "extra"), ("echo", "a", "x")],
            id = "redirect-and-quoting"
        ),
        param(
            "echo $'\\n' a'b'",
            [("echo", "\\n", "ab")],
            id = "ansi-c-and-concatenation"
        ),
        param(
            "bash <<< 'tidemark catalog'",
            [("bash",), ("tidemark", "catalog")],
            id = "herestring"
        ),
        param(
            "uv tool run ruff check",
            [("ruff", "check")],
            id = "uv-tool-run"
        ),
        param(
            'env -S "git \'x" ls',
            [("ls",)],
            id = "unclosed-env-split"
        )
    ]
)
def test_script_parsed_unwraps_and_recurses(
    command  : str,
    expected : list[tuple[str, ...]]
):
    """
    Asserts that `Script.parsed` unwraps wrappers and launchers, reads
    redirection trailing arguments, and parses nested shell and eval
    scripts.
    """
    assert list(Script.parsed(command).commands) == expected


def test_usage_partitions_long_short_optional_and_separated_options():
    """
    Asserts that `Usage` reads unique long option prefixes, glued and
    separate values, optional short values, non-alphanumeric flags, and
    options ended by `--`.
    """
    usage = Usage(
        flags    = {"--verbose"},
        optional = {"-i"},
        valued   = {"--output", "-o"}
    )

    read, rest = usage.partition(
        ["--verb", "--out=a.txt", "-iTAG", "-o", "b.txt", "-+", "--", "cmd"]
    )

    assert [(opt.name, opt.value) for opt in read] == [
        ("--verbose", ""),
        ("--output", "a.txt"),
        ("-i", "TAG"),
        ("-o", "b.txt"),
        ("-+", ""),
        ("--", "")
    ]
    assert list(rest) == ["cmd"]
    assert list(
        Usage(clusters=False, valued={"-arch"}).operands(["-arch", "arm64", "sh"])
    ) == ["sh"]
    assert Usage().sets("-v") == [("-v", "")]
