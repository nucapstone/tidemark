"""
Pins that the audit runs each check it lists over one tree and gathers every
finding in the order the checks run.
"""

from common.audit import Copy
from pytest       import MonkeyPatch

from tidemark.repo.audit   import Audit
from tidemark.repo.emblems import EmblemCheck
from tidemark.repo.labels  import LabelCheck


def test_the_audit_gathers_each_finding_in_the_order_its_checks_run(
    audited     : Copy,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the audit reports a finding from each check it runs, the
    label check's ahead of the mark check's, as the two are listed.
    """
    monkeypatch.setattr(Audit, "checks", (LabelCheck, EmblemCheck))
    audited.drift(".github/release.yml", r"        - 🌗 analysis\n", "")
    audited.drift("docs/public/favicon.svg", r"#5069ad", "#5069AD")

    labels, emblems = [finding.message for finding in Audit().findings]

    assert "🌗 analysis" in labels
    assert "#5069AD" in emblems
