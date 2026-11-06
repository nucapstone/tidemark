"""
Holds `Audit`, the checks the `repo:audit` task runs, in the order it runs
them, and the findings they make over one `Tree`.
"""

from pydantic import BaseModel, Field
from typing   import ClassVar

from tidemark.repo.checks     import Check
from tidemark.repo.docstrings import DocstringCheck
from tidemark.repo.emblems    import EmblemCheck
from tidemark.repo.labels     import LabelCheck
from tidemark.repo.operators  import OperatorCheck
from tidemark.repo.pins       import LockCheck, ParityCheck
from tidemark.repo.schemas    import Finding
from tidemark.repo.tasks      import RenderCheck, SyncCheck, TaskCheck
from tidemark.repo.tree       import Tree
from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, ProvisionCheck, RowCheck, SummaryCheck,
    TemplateCheck
)


class Audit(BaseModel, extra="forbid", frozen=True):
    """
    The checks `repo:audit` runs, each reading the checkout through one
    `tree`, so a file two checks read is parsed once.
    """

    checks: ClassVar[tuple[type[Check], ...]] = (
        ParityCheck, LabelCheck, EmblemCheck, DocstringCheck, GateCheck, KitCheck,
        LockCheck, ManifestCheck, OperatorCheck, ProvisionCheck, RenderCheck,
        RowCheck, SummaryCheck, SyncCheck, TaskCheck, TemplateCheck
    )
    """
    Every check the audit runs, in the order it runs them.
    """

    tree: Tree = Field(default_factory=Tree)

    @property
    def findings(self) -> list[Finding]:
        """
        Runs each of `checks` over `tree` and gathers every finding each
        makes, in the order the checks run.
        """
        return [*check(tree=self.tree).scan() for check in self.checks]
