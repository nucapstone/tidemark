"""
Pins `NetrcFile`, covering the one entry a save writes and every other line
of `~/.netrc` it leaves as it was, the username an entry offers the prompt,
and the file it puts back where an entry does not read back.
"""

from common.credentials import held
from earthaccess.auth   import netrc_path
from netrc              import NetrcParseError
from pytest             import mark, param, raises

from tidemark.sources.credentials.entries    import NetrcFile
from tidemark.sources.credentials.exceptions import Unsaved


@mark.parametrize(
    "before",
    [None, b"machine github.com login someone password elsewhere\n"],
    ids = ["absent", "held"]
)
def test_a_block_raising_unsaved_puts_the_file_back(before: bytes | None):
    """
    Asserts that a block raising `Unsaved` leaves the file holding the bytes
    it held before the block wrote to it, or leaves no file where none was
    there.
    """
    if before is not None:
        netrc_path().write_bytes(before)

    with raises(Unsaved), NetrcFile().updating(
        "example.org",
        "login",
        "secret"
    ) as candidate:
        assert candidate.stat().st_mode & 0o777 == 0o600
        assert held() == before

        raise Unsaved

    assert held() == before


@mark.parametrize(
    "before, offered",
    [
        param(None, "", id="absent"),
        param("machine github.com login someone password elsewhere\n", "", id="other"),
        param("default login anonymous password me\n", "", id="default"),
        param("machine example.org login jybbs password secret\n", "jybbs", id="held")
    ]
)
def test_an_entry_offers_the_username_it_holds(before: str | None, offered: str):
    """
    Asserts that the username an entry for the machine holds is the one the
    prompt offers, and that no file, an entry for another machine, and a
    `default` entry each offer none.
    """
    if before is not None:
        netrc_path().write_text(before, encoding="utf-8")

    assert NetrcFile().remembered("example.org") == offered


@mark.parametrize(
    "before, after",
    [
        param(None, "{entry}\n", id="absent"),
        param("", "{entry}\n", id="empty"),
        param(
            "machine github.com login someone password elsewhere",
            "machine github.com login someone password elsewhere\n{entry}\n",
            id = "unterminated"
        ),
        param(
            '# Logins\nmachine github.com login someone password "two words"\n\n'
            "macdef init\ncd /pub\nuser anonymous\n\n",
            '# Logins\nmachine github.com login someone password "two words"\n\n'
            "macdef init\ncd /pub\nuser anonymous\n\n{entry}\n",
            id = "appended"
        ),
        param(
            "machine github.com login someone password #hash\n"
            "default login anonymous password me\n",
            "machine github.com login someone password #hash\n{entry}\n"
            "default login anonymous password me\n",
            id = "default"
        ),
        param(
            "# Logins\nmachine example.org\n  login old\n  account held\n"
            '  password stale\n# GitHub\nmachine github.com password "a b"\n',
            '# Logins\n{entry}\n# GitHub\nmachine github.com password "a b"\n',
            id = "replaced"
        ),
        param(
            "machine a.org login x password y machine example.org login old password "
            "stale machine b.org login z password w",
            "machine a.org login x password y {entry} machine b.org login z password w",
            id = "one-line"
        ),
        param(
            "machine example.org user old password stale\n# kept\n",
            "{entry}\n# kept\n",
            id = "user"
        ),
        param(
            "machine example.org\n# keep my note\nlogin old password one\n",
            "machine example.org\n# keep my note\n\tlogin jybbs\n\tpassword secret\n",
            id = "between-fields"
        ),
        param(
            "machine example.org\n  # keep  \r\n\t#note\r\nlogin old password one\n",
            "machine example.org\n  # keep  \r\n\t#note\r\n"
            "\tlogin jybbs\n\tpassword secret\n",
            id = "indented-comments"
        ),
        param(
            "machine example.org login first password one\n"
            "machine example.org login second password two\n",
            "machine example.org login first password one\n{entry}\n",
            id = "twice"
        ),
        param(
            "machine example.org login old password #stale\n# machine example.org was "
            'moved above\nmachine github.com password "two words"\n',
            "{entry}\n# machine example.org was moved above\n"
            'machine github.com password "two words"\n',
            id = "keywords-kept"
        ),
        param(
            'machine example.org login old password "two words"\n'
            "default login anonymous password me\n",
            "{entry}\ndefault login anonymous password me\n",
            id = "replaced-before-default"
        ),
        param(
            "machine example.org login old password stale \n#note password other\n"
            "machine github.com login someone password elsewhere\n",
            "{entry}\nmachine github.com login someone password elsewhere\n",
            id = "spaced"
        ),
        param(
            "machine example.org login first password one\n"
            'machine "example.org" login second password two\n',
            "machine example.org login first password one\n{entry}\n",
            id = "quoted"
        ),
        param(
            "# Logins\r\nmacdef init\r\ncd /pub\r\n\r\n"
            "machine example.org login old password stale\r\n"
            "default login anonymous password me\r\n",
            "# Logins\r\nmacdef init\r\ncd /pub\r\n\r\n{entry}\r\n"
            "default login anonymous password me\r\n",
            id = "crlf"
        ),
        param(
            "machine example.org login old password #stale\r\n#note password other\r\n"
            "machine github.com login someone password elsewhere\r\n",
            "{entry}\r\n#note password other\r\n"
            "machine github.com login someone password elsewhere\r\n",
            id = "crlf-comment"
        ),
        param(
            "# machine example.org login old password stale\n",
            "# machine example.org login old password stale\n{entry}\n",
            id = "commented"
        ),
        param(
            "#note machine example.org login old password stale\n",
            "#note {entry}\n",
            id = "hash-word"
        ),
        param(
            "machine example\\.org login old password stale\n",
            "{entry}\n",
            id = "escaped"
        ),
        param(
            'machine example.org login old password "q"\n#note login other\n',
            "{entry}\n",
            id = "quoted-then-comment"
        ),
        param(
            "macdef init\nmachine example.org login old password stale\n\n",
            "macdef init\nmachine example.org login old password stale\n\n{entry}\n",
            id = "macro-body"
        ),
        param(
            'machine github.com login a password ""\n'
            "#note machine example.org login old password stale\n",
            'machine github.com login a password ""\n#note {entry}\n',
            id = "empty-quoted"
        )
    ]
)
def test_saving_an_entry_leaves_every_other_line_as_it_was(
    after  : str,
    before : str | None
):
    """
    Asserts that a save replaces the last entry naming the machine, which
    is the one `netrc` reads, or writes one ahead of the `default` entry or
    after the last line where none names it, keeping every comment, quoted
    value, macro, `default` entry, and CRLF line ending byte for byte, in a
    file readable by its owner alone.
    """
    if before is not None:
        netrc_path().write_bytes(before.encode())

    NetrcFile().save("example.org", "jybbs", "secret")

    assert held() == after.format(
        entry = "machine example.org\n\tlogin jybbs\n\tpassword secret"
    ).encode()
    assert netrc_path().stat().st_mode & 0o777 == 0o600


def test_saving_into_a_file_netrc_cannot_read_leaves_what_it_holds():
    """
    Asserts that a file the standard library cannot read stops the save
    before anything is written to it.
    """
    netrc_path().write_text("machine\n", encoding="utf-8")

    with raises(NetrcParseError):
        NetrcFile().save("example.org", "jybbs", "secret")

    assert netrc_path().read_text(encoding="utf-8") == "machine\n"


@mark.parametrize(
    "before",
    [
        param(
            b'machine example.org login old password "q"\n'
            b"#w machine github.com login a password b\n",
            id = "rereads-another"
        ),
        param(b"machine github.com login", id="valueless")
    ]
)
def test_saving_over_a_line_another_entry_reads_puts_the_file_back(before: bytes):
    """
    Asserts that a save raises `Unsaved` and leaves the file holding the
    bytes it held where the written entry changes how `netrc` reads another
    one, as a comment whose words read as an entry do after a quoted value,
    or leaves the file unreadable, as an entry after a `login` holding no
    value does.
    """
    netrc_path().write_bytes(before)

    with raises(Unsaved):
        NetrcFile().save("example.org", "jybbs", "secret")

    assert held() == before
