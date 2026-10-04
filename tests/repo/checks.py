"""
Pins how a check joins the values it found into one message, which every
finding naming more than one value goes through. It pins as well that
every check passes over an unaltered copy of the checkout, so a test fails
wherever an exemption the repository needs is removed from a check.
"""

from common.audit import Copy
from pytest       import mark, param

from tidemark.repo.audit  import Audit
from tidemark.repo.checks import Check
from tidemark.repo.tasks  import RenderCheck


@mark.parametrize(
    "names, joined",
    [
        param(["a"], "a", id="one"),
        param(["a", "b"], "a and b", id="two"),
        param(["a", "b", "c"], "a, b, and c", id="three")
    ]
)
def test_serial_joins_names_the_way_english_writes_a_list(
    joined : str,
    names  : list[str]
):
    """
    Asserts that `serial` returns one name as it stands, joins two on `and`,
    and separates three or more with commas and an `and` before the last.
    """
    assert Check.serial(names) == joined


def test_listed_names_every_value_in_order_and_nothing_where_none():
    """
    Asserts one finding names every value found in sorted order after the
    message, and that an empty collection makes no finding.
    """
    assert [finding.message for finding in Check.listed(["b", "a"], "found")] == [
        "found: a and b"
    ]
    assert Check.listed(set(), "found") == []


@mark.parametrize(
    "check",
    # `RenderCheck` reads the pages `docs:render` writes, which the copy leaves out
    [check for check in Audit.checks if check is not RenderCheck]
)
def test_every_check_passes_the_repository_as_it_stands(
    audited : Copy,
    check   : type[Check]
):
    """
    Asserts that each check reports nothing over an unaltered copy of the
    checkout. Since the copy holds every file that needs an exemption,
    each exemption a check makes stays under test, such as the expression
    a workflow passes a tool subset through, the gate job's own summary,
    the wildcard release category, the hook task's `uv run`, and the badge
    glyphs beneath `docs/assets/` that the mark check leaves out.
    """
    assert audited.scanned(check) == ""
