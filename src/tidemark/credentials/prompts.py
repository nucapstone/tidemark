"""
Holds `Entered`, the prompt each login reads a username and a password
through.
"""

from rich.prompt import InvalidResponse, Prompt


class Entered(Prompt):
    """
    A prompt that asks again until something other than whitespace is typed,
    since `PromptBase.__call__` already loops on an `InvalidResponse` and
    writes the reason on each rejection.
    """

    def process_response(self, value: str) -> str:
        """
        Strips the whitespace around `value`.

        Raises:
            InvalidResponse: When nothing but whitespace was typed, which
                             sends the prompt round again.
        """
        if not (entered := super().process_response(value)):
            raise InvalidResponse(
                "Neither field may be empty, because each service rejects a login "
                "missing either one."
            )

        return entered
