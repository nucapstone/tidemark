"""
Pins how `hooks.shell` reads a command line, meaning the argument vectors it
finds, the wrappers it strips, the nested scripts it follows, and the files
it reports as written.
"""

from pytest  import mark, param

from hooks.shell import Script, Wrapper


def test_parse_reads_a_heredoc_body_fed_to_cat_as_data():
    """
    Pins that a heredoc body fed to `cat` yields no command.
    """
    script = Script.parsed("cat > notes.md <<'EOF'\ngit stash\nEOF")
    assert (script.commands, script.writes) == ((("cat",),), ("notes.md",))


@mark.parametrize(
    "command",
    [
        param('echo "$(git stash pop)"', id="command-substitution"),
        param("bash -lc 'git stash pop'", id="bash-string"),
        param("sh -c 'git stash pop'", id="sh-string"),
        param("eval git stash pop", id="eval")
    ]
)
def test_parse_follows_a_command_nested_in_another(command: str):
    """
    Pins that a command inside `$(...)`, and a script handed to a shell or
    to `eval`, is parsed in turn.
    """
    assert ("git", "stash", "pop") in Script.parsed(command).commands


@mark.parametrize(
    ("command", "commands"),
    [
        param('env -S "git \'x" ls', (("ls",),), id="alone"),
        param(
            "env -S \"git 'x\" -S 'git stash'",
            (("git", "stash"),),
            id = "before-a-second-string"
        )
    ]
)
def test_parse_reads_past_an_env_s_string_whose_quote_never_closes(
    command  : str,
    commands : tuple[tuple[str, ...], ...]
):
    """
    Pins that an `env -S` string holding an unclosed quote is read as one
    word rather than raising, and that a string after it is still split.
    """
    assert Script.parsed(command).commands == commands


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


@mark.parametrize(
    "command",
    [
        *(
            param(f"{name} git stash", id=name)
            for name, wrapper in Wrapper.known().items()
            if not wrapper.leading
        ),
        param("env -u HOME git stash", id="env-unset"),
        param("env -C /tmp git stash", id="env-chdir"),
        param("env --unset=HOME git stash", id="env-unset-with-an-equals-sign"),
        param("sudo -u root git stash", id="sudo-user"),
        param("sudo -Eu root git stash", id="sudo-user-in-a-cluster"),
        param("sudo -uroot git stash", id="sudo-user-glued"),
        param("sudo -h host git stash", id="sudo-host"),
        param("timeout -s KILL 30 git stash", id="timeout-signal"),
        param("timeout inf git stash", id="timeout-without-a-digit"),
        param("xargs -I {} git stash", id="xargs-replace"),
        param("stdbuf -oL git stash", id="stdbuf-output-glued"),
        param("caffeinate -t 60 git stash", id="caffeinate-timeout"),
        param("arch -arch arm64 git stash", id="arch-arch"),
        param("arch -arm64e git stash", id="arch-name-ending-on-a-valued-letter"),
        param("exec -a name git stash", id="exec-argv0"),
        param("nice -n 5 git stash", id="nice-adjustment"),
        param("time -o out.txt git stash", id="time-output"),
        param("env -S 'git stash'", id="env-split-string-after-the-option"),
        param("env -S'git stash'", id="env-split-string-glued"),
        param("env --split-string='git stash'", id="env-split-long-option"),
        param("env -iS 'git stash'", id="env-split-option-in-a-cluster"),
        param("env -S git stash", id="env-split-words-after-the-string"),
        param("env -S '-u HOME git stash'", id="env-split-options-inside-the-string"),
        param("env -S \"-S 'git stash'\"", id="env-split-string-inside-the-string")
    ]
)
def test_parse_reads_past_each_wrapper_to_the_command_it_runs(command: str):
    """
    Pins that a wrapper `Wrapper.known` declares is removed from in front
    of the command it runs, with the value each of its options takes and the
    words the string `env -S` names splits into, which `env` reads for its
    own options before the command.
    """
    assert Script.parsed(command).commands == (("git", "stash"),)


def test_the_wrappers_known_are_the_ones_a_command_runs_behind():
    """
    Asserts `Wrapper.known` declares every wrapper a command can sit behind,
    so a wrapper dropped from the table fails here rather than taking its
    own case with it.
    """
    assert sorted(Wrapper.known()) == [
        "-", "arch", "caffeinate", "command", "env", "exec", "nice", "nocorrect",
        "noglob", "nohup", "stdbuf", "sudo", "time", "timeout", "xargs"
    ]


@mark.parametrize(
    ("command", "commands"),
    [
        param("uv run -- pytest", (("pytest",),), id="uv-run-separator"),
        param(
            "FOO=1 sudo -E mise x -- uv run --with pytest prose check",
            (("prose", "check"),),
            id = "assignment-sudo-mise-and-uv"
        )
    ]
)
def test_parse_strips_mise_and_uv_from_the_front_of_a_command(
    command  : str,
    commands : tuple[tuple[str, ...], ...]
):
    """
    Pins that an assignment, `mise exec` through its `--`, and `uv run` with
    its options are removed from in front of the command, the `--` after `uv
    run` ending its own options.
    """
    assert Script.parsed(command).commands == commands


@mark.parametrize(
    ("command", "commands"),
    [
        param(r"\git stash", (("git", "stash"),), id="before-the-command"),
        param(r"g\it stash", (("git", "stash"),), id="inside-the-command"),
        param(
            r"git push \--force",
            (("git", "push", "--force"),),
            id = "before-an-option"
        ),
        param(r"ls a\ b", (("ls", "a b"),), id="before-a-space"),
        param(r'echo "a\b"', (("echo", "a\\b"),), id="inside-double-quotes")
    ]
)
def test_parse_removes_a_backslash_outside_quotes(
    command  : str,
    commands : tuple[tuple[str, ...], ...]
):
    """
    Pins that a backslash outside quotes is removed from before the
    character it escapes, as bash removes it, and one inside quotes stays.
    """
    assert Script.parsed(command).commands == commands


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
        param(
            "touch -cd 2026-01-01 out.txt",
            ("out.txt",),
            id = "touch-date-in-a-cluster"
        ),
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
