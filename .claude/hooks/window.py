"""
Adds `handoff-50` once the context fills half of the window and `handoff-60`
once it fills 60 percent, reading the input token counts of the last
assistant message from the tail of the session's transcript. Claude
Code sends `UserPromptSubmit` for a typed prompt, a scheduled wakeup, a
background subagent reporting back, and a message from another session
alike, so each of them reaches this check.

Claude Code documents no format for a transcript's lines, stating under
"Where transcripts are stored" at https://code.claude.com/docs/en/sessions
that the entry format changes between versions, so the hook stays silent
wherever the transcript, the last assistant message, or any of its three
input counts is missing, and wherever a compaction boundary follows that
message, since its counts describe the context before the compaction. It
passes over a subagent's line and an assistant message reporting zero in all
three counts, as a synthetic one does. The ledger shows each advisory once
per context, and a clear or a compaction resets it.
"""

from dataclasses import dataclass
from json        import loads
from os          import SEEK_END
from pathlib     import Path
from typing      import ClassVar, Self

from hooks.protocol import Request, Verdict


@dataclass(frozen=True)
class Fill:
    """
    The input tokens the last assistant message of the main conversation
    reports, meaning its fresh, cache-read, and cache-creation counts
    summed.

    `window` is the 1M-token context Opus 4.7 and later run with by default,
    per "Extended context" at https://code.claude.com/docs/en/model-config,
    and `tail` is how many bytes from the transcript's end a read covers.
    """

    tokens: int

    tail   : ClassVar[int] = 256 * 1024
    window : ClassVar[int] = 1_000_000

    @property
    def percent(self) -> int:
        """
        Works out the share of `window` the tokens fill, in whole percent
        rounded down.
        """
        return self.tokens * 100 // self.window

    @classmethod
    def read(cls, transcript: Path) -> Self | None:
        """
        Reads the input tokens the last assistant message in the main
        conversation reports, from the last `tail` bytes of `transcript`,
        dropping the first line where the read starts mid-file and passing
        over a line that is not JSON, a subagent's line, and a message
        reporting zero in all three counts.

        Returns:
            The fill, or `None` where the transcript cannot be read, where
            the tail holds no such message, where a compaction boundary
            follows the last one, and where the last one lacks any of the
            three counts.
        """
        try:
            with transcript.open("rb") as stream:
                start = max(stream.seek(0, SEEK_END) - cls.tail, 0)
                stream.seek(start)
                lines = stream.read().splitlines()[1 if start else 0 :]
        except OSError:
            return None

        for line in reversed(lines):
            try:
                entry = loads(line)
            except ValueError:
                continue

            match entry:
                case {"isSidechain": True}: continue
                case {"subtype": "compact_boundary", "type": "system"}: return None
                case {
                    "message": {
                        "usage": {
                            "cache_creation_input_tokens" : int(caching),
                            "cache_read_input_tokens"     : int(cached),
                            "input_tokens"                : int(fresh)
                        }
                    },
                    "type": "assistant"
                }:
                    if tokens := caching + cached + fresh:
                        return cls(tokens)
                case {"type": "assistant"}: return None

        return None


def run(request: Request) -> Verdict:
    """
    Adds `handoff-60` from 60 percent of the window and `handoff-50` from
    half of it, with the percentage as its details.

    Returns:
        The advisory for the highest band the context has reached, and an
        empty verdict below half or wherever the usage cannot be read.
    """
    fill = Fill.read(request.transcript) if request.transcript else None

    if fill is None or (percent := fill.percent) < 50:
        return Verdict()

    key = "handoff-60" if percent >= 60 else "handoff-50"

    return Verdict(advice=(key,), details={key: f"It stands at {percent}%."})
