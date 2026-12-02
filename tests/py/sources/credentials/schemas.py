"""
Pins the records `tidemark.sources.credentials.schemas` declares, covering
the pair a typed credential sends, what a NASA Earthdata login reads off
the object `earthaccess.login` returns, and the phrase naming how much of a
token's life is left.
"""

from datetime    import date, timedelta
from earthaccess import Auth
from pytest      import mark
from types       import SimpleNamespace

from tidemark.sources.credentials.schemas import Credential, EarthdataAuth, EarthdataExpiry


def test_a_credential_pairs_its_username_with_the_password_it_hides():
    """
    Asserts that a credential sends its username beside the password while
    its `repr` leaves the password out.
    """
    credential = Credential(password="secret", username="jybbs")

    assert credential.pair == ("jybbs", "secret")
    assert "secret" not in repr(credential)


@mark.parametrize(
    "carried, satisfies",
    [
        (Auth(), True),
        (SimpleNamespace(username="jybbs"), False),
        (SimpleNamespace(token={}), False)
    ],
    ids = ["earthaccess", "no-token", "no-username"]
)
def test_the_login_contract_names_what_a_login_reads(carried: object, satisfies: bool):
    """
    Asserts that the object `earthaccess.login` returns satisfies
    `EarthdataAuth`, and that an object carrying only one of the two
    attributes does not. The check reads whether each attribute is present
    and never what it holds.
    """
    assert isinstance(carried, EarthdataAuth) is satisfies


@mark.parametrize(
    "days, closing",
    [
        (60, "in 60 days"),
        (8,  "in 8 days"),
        (7,  "in 7 days, so do something about it"),
        (1,  "in 1 day, so do something about it"),
        (0,  "in 0 days, so do something about it")
    ],
    ids = ["fresh", "outside", "inside", "last", "today"]
)
def test_the_expiry_phrase_names_the_day_and_what_is_left(closing: str, days: int):
    """
    Asserts that the phrase names the day a token stops working beside the
    whole days left, reads one day as a day rather than as days, and closes
    on the task that saves a new login once a week or less remains.

    Poses the day it measures against rather than reading the clock, so a
    run straddling UTC midnight reads the same as any other.
    """
    anchor = date(2026, 9, 20)
    ending = anchor + timedelta(days=days)

    assert EarthdataExpiry(
        day     = ending,
        renewal = "so do something about it",
        today   = anchor
    ).stated == f"expires on {ending:%Y-%m-%d}, {closing}"
