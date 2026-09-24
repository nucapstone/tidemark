"""
Pins how `hooks.shell` reads a command line, meaning the argument vectors it
finds, the wrappers it strips, the nested scripts it follows, and the files
it reports as written.
"""

from pytest  import mark, param

from hooks.shell import Script


def test_parse_finds_a_command_substitution():
    """
    Pins that a command inside `$(...)` is found.
    """
    assert ("git", "stash") in Script.parsed('echo "$(git stash)"').commands


def test_parse_reads_a_heredoc_body_fed_to_cat_as_data():
    """
    Pins that a heredoc body fed to `cat` yields no command.
    """
    script = Script.parsed("cat > notes.md <<'EOF'\ngit stash\nEOF")
    assert (script.commands, script.writes) == ((("cat",),), ("notes.md",))


def test_parse_reads_a_separator_before_the_command():
    """
    Pins that `uv run -- pytest` runs `pytest`, since `--` ends the
    wrapper's own options and everything after it is the command.
    """
    assert Script.parsed("uv run -- pytest").commands == (("pytest",),)


@mark.parametrize(
    "command",
    ["bash -lc 'git stash pop'", "sh -c 'git stash pop'", "eval git stash pop"]
)
def test_parse_follows_a_script_handed_to_a_shell(command: str):
    """
    Pins that a script handed to a shell or to `eval` is parsed in turn.
    """
    assert ("git", "stash", "pop") in Script.parsed(command).commands


def test_parse_splits_a_command_line_into_argument_vectors():
    """
    Pins one argument vector per simple command, in source order.
    """
    assert Script.parsed("git -C /x push --force && ls -la").commands == (
        ("git", "-C", "/x", "push", "--force"),
        ("ls", "-la")
    )


def test_parse_stops_following_nested_scripts_past_three_levels():
    """
    Pins the nesting limit, so a fourth `eval` is not followed.
    """
    assert ("git", "stash") in Script.parsed("eval eval eval git stash").commands
    assert ("git", "stash") not in Script.parsed(
        "eval eval eval eval git stash"
    ).commands


def test_parse_strips_wrappers_from_the_front_of_a_command():
    """
    Pins that assignments, `sudo`, `mise exec`, and `uv run` are removed.
    """
    assert Script.parsed(
        "FOO=1 sudo -E mise x -- uv run --with pytest prose check"
    ).commands == (("prose", "check"),)


@mark.parametrize("wrapper", ["command", "exec", "nice", "nohup", "time", "xargs"])
def test_parse_strips_each_wrapper(wrapper: str):
    """
    Pins that each wrapper in front of a command is removed.
    """
    assert Script.parsed(f"{wrapper} git stash").commands == (("git", "stash"),)


@mark.parametrize("command", ["env", "/usr/bin/env FOO=1", "sudo"])
def test_parse_records_nothing_for_a_wrapper_running_no_command(command: str):
    """
    Pins that a wrapper running no command, named bare or by its path,
    records no command.
    """
    assert Script.parsed(command).commands == ()


@mark.parametrize(
    ("command", "writes"),
    [
        param(
            "make 2>&1 >> build.log",
            ("build.log",),
            id = "append-after-descriptor-copy"
        ),
        param("make 2>/dev/null", ("/dev/null",), id="stderr-to-file"),
        param("sort < in.txt", (), id="input-redirect"),
        param("tee -a a.md b.md", ("a.md", "b.md"), id="tee"),
        param("cp a.md b.md", ("b.md",), id="cp-to-a-file"),
        param("cp a.md docs/", ("docs/a.md",), id="cp-into-a-folder"),
        param(
            "cp a.md b.md docs",
            ("docs/a.md", "docs/b.md"),
            id = "cp-several-into-a-folder"
        ),
        param(
            "cp -t docs a.md b.md",
            ("docs/a.md", "docs/b.md"),
            id = "cp-target-directory"
        ),
        param("sed -i '' 's/a/b/' f.txt", ("f.txt",), id="sed-in-place-bsd"),
        param(
            "sed -i -e 's/a/b/' f.txt g.txt",
            ("f.txt", "g.txt"),
            id = "sed-in-place-with-expression"
        ),
        param("perl -pi -e 's/a/b/' f.txt", ("f.txt",), id="perl-in-place"),
        param(
            "perl -pi.bak -e 's/a/b/' f.txt",
            ("f.txt",),
            id = "perl-in-place-with-suffix"
        ),
        param(
            "sed --in-place=.bak 's/a/b/' f.txt",
            ("f.txt",),
            id = "sed-in-place-long-suffix"
        ),
        param("sed -Ei 's/a/b/' f.txt", ("f.txt",), id="sed-in-place-in-cluster"),
        param(
            "python3 -c \"open('x.md', 'w').write('y')\"",
            ("x.md",),
            id = "python-open-for-writing"
        ),
        param(
            "python3 -c \"print(open('x.md').read())\"",
            (),
            id = "python-open-for-reading"
        ),
        param("python3 -c 'print('", (), id="python-that-does-not-parse"),
        param(
            "python3 <<'EOF'\nPath('x.md').write_text('y')\nEOF",
            ("x.md",),
            id = "python-on-standard-input"
        )
    ]
)
def test_parse_reports_the_files_a_command_writes(
    command : str,
    writes  : tuple[str, ...]
):
    """
    Pins the written files each file-writing shape reports.
    """
    assert Script.parsed(command).writes == writes
