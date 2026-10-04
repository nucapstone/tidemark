#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the registries, the gates, and the task tree"
"""
Audits the repository invariants no other gate covers, as the `repo:audit`
task the `🦈 Audit` row runs, through the checks `tidemark.repo` holds. Each
finding prints as an annotation, and the task exits nonzero where any is
an error.
"""

from tidemark.repo.emblems import EmblemCheck
from tidemark.repo.labels  import LabelCheck
from tidemark.repo.pins    import LockCheck, ParityCheck
from tidemark.repo.tasks   import RenderCheck, SyncCheck, TaskCheck
from tidemark.repo.tree    import Tree
from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, ProvisionCheck, RowCheck, SummaryCheck,
    TemplateCheck
)

if __name__ == "__main__":

    tree     = Tree()
    findings = [
        finding
        for check in (
            ParityCheck, LabelCheck, EmblemCheck, GateCheck, KitCheck,
            LockCheck, ManifestCheck, ProvisionCheck, RenderCheck, RowCheck,
            SummaryCheck, SyncCheck, TaskCheck, TemplateCheck
        )
        for finding in check(tree=tree).scan()
    ]
    for finding in findings:
        print(finding.annotation)
    raise SystemExit(any(finding.level == "error" for finding in findings))
