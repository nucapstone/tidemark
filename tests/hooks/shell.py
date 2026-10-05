"""
Pins how `hooks.shell` reads a command line, meaning the argument vectors
it finds, the wrappers and launchers it strips, the operator joining each
command to the ones before it, the nested scripts it follows, and the files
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
    "wrapper",
    [
        "-", "arch", "caffeinate", "command", "exec", "nice",
        "nocorrect", "noglob", "nohup", "stdbuf", "time", "xargs"
    ]
)
def test_parse_strips_each_wrapper(wrapper: str):
    """
    Pins that each wrapper in front of a command is removed.
    """
    assert Script.parsed(f"{wrapper} git stash").commands == (("git", "stash"),)


@mark.parametrize(
    "command",
    [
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
        param("mise -C .claude x -- git stash", id="mise-cd"),
        param("mise --cd=.claude exec -- git stash", id="mise-cd-joined"),
        param("mise -qj 2 x -- git stash", id="mise-jobs-in-a-cluster"),
        param("mise --no-config x node@26 -- git stash", id="mise-flag-and-a-tool"),
        param("uv --directory x run git stash", id="uv-directory"),
        param("uv --color never -q run git stash", id="uv-color-and-a-flag"),
        param("uv run --color never git stash", id="uv-run-color"),
        param("uv run --no-group dev git stash", id="uv-run-no-group"),
        param("uv tool run --from x git stash", id="uv-tool-run"),
        param("uv tool --color never run git stash", id="uv-tool-color-before-run"),
        param("uvx --from x git stash", id="uvx"),
        param("/usr/local/bin/uvx -p 3.14 git stash", id="uvx-by-its-path")
    ]
)
def test_parse_strips_the_value_a_wrapper_option_takes(command: str):
    """
    Pins that the value an option of a wrapper or a launcher takes is
    removed with it, rather than read as the command the wrapper runs, and
    that a launcher such as `uv run` or `mise exec` is removed past its own
    options before and after its subcommand.
    """
    assert Script.parsed(command).commands == (("git", "stash"),)


@mark.parametrize(
    "command",
    [
        param("env -S 'git stash'", id="string-after-the-option"),
        param("env -S'git stash'", id="string-glued"),
        param("env --split-string='git stash'", id="long-option"),
        param("env -iS 'git stash'", id="option-in-a-cluster"),
        param("env -S git stash", id="words-after-the-string"),
        param("env -S '-u HOME git stash'", id="options-inside-the-string"),
        param("env -S \"-S 'git stash'\"", id="string-inside-the-string")
    ]
)
def test_parse_splits_the_string_env_s_names(command: str):
    """
    Pins that the string `env -S` names is split into words that `env` reads
    for its own options before the command.
    """
    assert Script.parsed(command).commands == (("git", "stash"),)


@mark.parametrize(
    "command",
    [
        param("mise -C x run drafts:lint body.md", id="mise-task"),
        param("uv --directory x sync", id="uv-sync"),
        param("uv tool list", id="uv-tool-list"),
        param("uv --color never", id="options-alone")
    ]
)
def test_parse_keeps_a_launcher_running_another_subcommand(command: str):
    """
    Pins that a launcher stays whole under a subcommand that runs no
    command, or under no subcommand at all.
    """
    assert Script.parsed(command).commands == (tuple(command.split()),)


@mark.parametrize(
    ("command", "joins"),
    [
        param("cd /x && git stash; ls", ("", "&&", ""), id="and-then-a-semicolon"),
        param("a || b | c && d", ("", "||", "||", "&&"), id="or-then-a-pipe"),
        param("a 2>/dev/null && b > log", ("", "&&"), id="redirected-sides"),
        param("a && (b; c)", ("", "&&", ""), id="subshell-opening-a-side"),
        param("a\nb", ("", ""), id="newline"),
        param("bash -c 'a && b'", ("", "", "&&"), id="nested-script"),
        param("cat <<EOF && b\nx\nEOF", ("", "&&"), id="heredoc-opening-a-side"),
        param("cat <<EOF || b\nx\nEOF", ("", "||"), id="heredoc-opening-an-or-side"),
        param("cat <<EOF | b\nx\nEOF", ("", ""), id="heredoc-opening-a-pipe")
    ]
)
def test_parse_reads_the_operator_joining_each_command(
    command : str,
    joins   : tuple[str, ...]
):
    """
    Pins the `&&` or `||` joining each command to the list before it, read
    through a redirection, a subshell, or a pipeline holding the command on
    that side of the list, and the empty string a `;` or a newline leaves.
    """
    assert Script.parsed(command).joins == joins


def test_parse_strips_wrappers_from_the_front_of_a_command():
    """
    Pins that assignments, `sudo`, `mise exec`, and `uv run` are removed.
    """
    assert Script.parsed(
        "FOO=1 sudo -E mise x -- uv run --with pytest prose check"
    ).commands == (("prose", "check"),)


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


@mark.parametrize(
    "command",
    [
        param("env", id="env"),
        param("/usr/bin/env FOO=1", id="env-by-its-path"),
        param("sudo", id="sudo"),
        param("mise x node@26", id="mise-exec-without-a-separator")
    ]
)
def test_parse_records_nothing_for_a_wrapper_running_no_command(command: str):
    """
    Pins that a wrapper running no command, named bare or by its path,
    records no command, as `mise x node@26` runs none without a `--`.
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
