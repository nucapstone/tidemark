"""
Pins the attributes git applies to every file the repository tracks, which
decide the line endings a clone checks each one out with.
"""

from common.hooks import ROOT
from pytest       import mark
from subprocess   import check_output

pytestmark = mark.reads("**")


def test_every_tracked_file_checks_out_with_lf_line_endings():
    """
    Pins that every tracked file carries `text=auto` and `eol=lf`, so
    a clone checks each text file out with LF line endings whatever the
    platform's own setting, since a task script checked out with CRLF stops
    at its first line under bash.
    """
    listed = check_output(
        ["git", "ls-files", "--eol"],
        cwd  = ROOT,
        text = True
    ).splitlines()

    assert [line for line in listed if "attr/text=auto eol=lf" not in line] == []
