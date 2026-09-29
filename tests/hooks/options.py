"""
Pins how `hooks.options` reads the options at the front of an argument
vector, meaning the value each one takes, a short option cluster, a long
option, and where the operands begin.
"""

from pytest import mark, param

from hooks.options import Option, Usage, short

VALUED = frozenset({"--user", "-e", "-u"})


@mark.parametrize(
    ("arg", "parts"),
    [
        param("-u", ("-u", None), id="short-taking-the-next-word"),
        param("-uroot", ("-u", "root"), id="short-with-a-glued-value"),
        param("-Eu", ("-u", None), id="cluster-ending-on-a-valued-letter"),
        param("-Euroot", ("-u", "root"), id="cluster-with-a-glued-value"),
        param("-E", ("-E", ""), id="short-taking-no-value"),
        param("--user", ("--user", None), id="long-taking-the-next-word"),
        param("--user=root", ("--user", "root"), id="long-with-an-equals-value"),
        param("--use", ("--use", ""), id="long-prefixing-a-valued-one"),
        param("--login", ("--login", ""), id="long-taking-no-value"),
        param("-0u", ("-u", None), id="cluster-opening-on-a-digit")
    ]
)
def test_named_splits_a_word_into_its_option_and_value(
    arg   : str,
    parts : tuple[str, str | None]
):
    """
    Pins the option each word names and the value glued to it, where `None`
    means the next word is the value.
    """
    assert Usage(valued=VALUED).named(arg) == parts


@mark.parametrize(
    ("arg", "read"),
    [
        param("-Eu", [("-E", ""), ("-u", None)], id="letter-ahead-of-a-valued-one"),
        param(
            "-0Euroot",
            [("-0", ""), ("-E", ""), ("-u", "root")],
            id = "letters-ahead-of-a-glued-value"
        ),
        param("-EF", [("-E", ""), ("-F", "")], id="cluster-taking-no-value"),
        param("-W.x", [("-W.x", "")], id="word-holding-punctuation"),
        param("--user=root", [("--user", "root")], id="long-option")
    ]
)
def test_sets_reads_every_option_a_cluster_holds(
    arg  : str,
    read : list[tuple[str, str | None]]
):
    """
    Pins that a short option cluster sets each option it holds, where every
    letter ahead of the one taking a value takes none, and that a word
    holding punctuation reads whole.
    """
    assert Usage(valued=VALUED).sets(arg) == read


@mark.parametrize(
    ("arg", "parts"),
    [
        param("--us", ("--user", None), id="unique-prefix-of-a-valued-option"),
        param("--us=root", ("--user", "root"), id="unique-prefix-with-an-equals-value"),
        param("--login-c", ("--login-class", None), id="prefix-past-a-shorter-flag"),
        param("--login", ("--login", ""), id="exact-flag-prefixing-a-valued-option"),
        param("--l", ("--l", ""), id="prefix-of-several-options")
    ]
)
def test_named_reads_a_long_prefix_among_every_long_option(
    arg   : str,
    parts : tuple[str, str | None]
):
    """
    Pins that a prefix of exactly one long option the program takes reads as
    that option, while an exact name wins and a prefix of several reads as
    naming none of them, as `getopt_long` reads a command line.
    """
    usage = Usage(flags={"--list", "--login"}, valued=VALUED | {"--login-class"})

    assert usage.named(arg) == parts


@mark.parametrize(
    ("arg", "parts"),
    [
        param("-arm64e", ("-arm64e", ""), id="word-ending-on-a-valued-letter"),
        param("-e", ("-e", None), id="valued-word")
    ]
)
def test_named_reads_each_word_whole_without_clusters(
    arg   : str,
    parts : tuple[str, str | None]
):
    """
    Pins that a program reading each option as a whole word takes a value
    only for a word `valued` names exactly, which is how `arch` reads its
    options.
    """
    assert Usage(clusters=False, valued=VALUED).named(arg) == parts


@mark.parametrize(
    ("args", "rest"),
    [
        param(("-Eu", "root", "git"), ("git",), id="value-of-a-cluster"),
        param(("--user", "root", "git"), ("git",), id="value-of-a-long-option"),
        param(("--user=root", "git"), ("git",), id="value-after-an-equals-sign"),
        param(("-E", "--", "-u", "git"), ("-u", "git"), id="words-after-a-separator"),
        param(("git", "-u", "root"), ("git", "-u", "root"), id="no-leading-option")
    ]
)
def test_operands_starts_at_the_first_operand(
    args : tuple[str, ...],
    rest : tuple[str, ...]
):
    """
    Pins the operands left once each leading option and its value are read.
    """
    assert Usage(valued=VALUED).operands(args) == rest


@mark.parametrize(
    ("arg", "parts"),
    [
        param("-i", ("-i", ""), id="optional-alone"),
        param("-iu", ("-i", "u"), id="optional-before-a-valued-letter"),
        param("-Ei", ("-i", ""), id="optional-after-a-flag")
    ]
)
def test_named_reads_an_optional_value_only_from_its_own_word(
    arg   : str,
    parts : tuple[str, str | None]
):
    """
    Pins that `xargs -i`, or any option taking an optional value, takes only
    what its own word carries after it and never the next word.
    """
    assert Usage(optional={"-i"}, valued=VALUED).named(arg) == parts


def test_options_reads_an_empty_value_for_an_option_ending_the_vector():
    """
    Pins that an option taking a value at the end of the vector reads an
    empty one rather than failing.
    """
    assert list(Usage(valued=VALUED).options(("-u",))) == [
        Option(name="-u", rest=(), value="")
    ]


@mark.parametrize(
    ("arg", "held"),
    [
        param("-f", True, id="lone-letter"),
        param("-fu", True, id="cluster"),
        param("-4f", True, id="cluster-opening-on-a-digit"),
        param("--force", False, id="long-option"),
        param("-", False, id="lone-dash"),
        param("-Wdefault::FutureWarning", False, id="glued-value-holding-punctuation"),
        param("f", False, id="operand")
    ]
)
def test_short_finds_a_letter_in_a_short_option_cluster(arg: str, held: bool):
    """
    Pins which words count as a short option cluster holding `f`, counting a
    digit among its characters as `getopt` does.
    """
    assert short(arg, "f") is held


def test_options_yields_each_option_beside_its_value_and_what_follows():
    """
    Pins that each option comes back with the value it takes and the words
    after both, and that the walk stops after a `--`.
    """
    assert list(Usage(valued=VALUED).options(("-u", "root", "-E", "--", "git"))) == [
        Option(name="-u", rest=("-E", "--", "git"), value="root"),
        Option(name="-E", rest=("--", "git"), value=""),
        Option(name="--", rest=("git",), value="")
    ]
