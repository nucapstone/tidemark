"""
Holds `Check`, the class every check the repository audit runs extends, each
check being one invariant the audit holds the checkout to. `listed` builds
one finding naming every value a check found, and `serial` joins those
values into an English list.
"""

from abc             import abstractmethod
from collections.abc import Collection, Iterator, Sequence
from pathlib         import Path
from pydantic        import BaseModel, Field

from tidemark.tooling.repo.schemas import Finding
from tidemark.tooling.repo.tree    import Tree


class Check(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One invariant the audit holds the checkout to, read through `tree`.
    """

    tree: Tree = Field(default_factory=Tree)

    @staticmethod
    def listed(
        found   : Collection[str],
        message : str,
        file    : Path | None = None
    ) -> list[Finding]:
        """
        Builds one finding whose message is `message` followed by every
        value in `found`, sorted and joined as an English list, placed at
        `file` where one is given, or no finding where `found` is empty.
        """
        return [
            Finding(file=file, message=f"{message}: {Check.serial(sorted(found))}")
        ] if found else []

    @abstractmethod
    def scan(self) -> Iterator[Finding]:
        """
        Reads the checkout for every place it breaks this invariant.
        """

    @staticmethod
    def serial(names: Sequence[str]) -> str:
        """
        Joins `names` the way English writes a list, two of them by `and`
        and three or more by commas with `and` before the last, which is the
        form the copyright line of `LICENSE.md` takes.
        """
        if len(names) < 3:
            return " and ".join(names)

        return f"{', '.join(names[:-1])}, and {names[-1]}"
