"""
Pins how `hooks.options` reads the options at the front of an argument
vector, meaning the value each one takes, a short option cluster, a long
option, and where the operands begin.
"""

from pytest import mark, param

from hooks.options import Option, named, operands, options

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
        param("-arm64e", ("-arm64e", ""), id="word-whose-letters-stop-at-a-digit")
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
    assert named(arg, VALUED) == parts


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
    longs = {"--list", "--login", "--login-class", "--user"}

    assert named(arg, VALUED | {"--login-class"}, longs=longs) == parts


def test_options_reads_an_empty_value_for_an_option_ending_the_vector():
    """
    Pins that an option taking a value at the end of the vector reads an
    empty one rather than failing.
    """
    assert list(options(("-u",), VALUED)) == [Option(name="-u", rest=(), value="")]


def test_options_yields_each_option_beside_its_value_and_what_follows():
    """
    Pins that each option comes back with the value it takes and the words
    after both, and that the walk stops after a `--`.
    """
    assert list(options(("-u", "root", "-E", "--", "git"), VALUED)) == [
        Option(name="-u", rest=("-E", "--", "git"), value="root"),
        Option(name="-E", rest=("--", "git"), value=""),
        Option(name="--", rest=("git",), value="")
    ]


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
    assert operands(args, VALUED) == rest
