"""
Pins `Entered`, the prompt each login reads a username and a password
through, covering what it keeps of an entry and the entries it refuses.
"""

from pytest      import mark, raises
from rich.prompt import InvalidResponse

from tidemark.sources.credentials.prompts import Entered


@mark.parametrize("entry", ["", "   "], ids=["empty", "spaces"])
def test_the_prompt_refuses_an_entry_holding_only_whitespace(entry: str):
    """
    Asserts that the prompt raises the response `PromptBase.__call__`
    catches to ask again, rather than accepting a field the service would
    reject.
    """
    with raises(InvalidResponse):
        Entered("Username").process_response(entry)


def test_the_prompt_keeps_an_entry_typed_with_spaces_around_it():
    """
    Asserts that the prompt returns what was typed without the whitespace
    around it, so a username pasted with a space after it still reaches the
    service as the account name.
    """
    assert Entered("Username").process_response("  jybbs  ") == "jybbs"
