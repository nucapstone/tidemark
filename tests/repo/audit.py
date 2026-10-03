"""
Pins that the audit lists every check the package declares, runs each over
its one tree, and gathers every finding in the order the checks run.
"""

from collections.abc import Iterator
from common.audit    import Copy
from importlib       import import_module
from inspect         import isabstract
from pkgutil         import iter_modules
from pytest          import MonkeyPatch

from tidemark              import repo
from tidemark.repo.audit   import Audit
from tidemark.repo.checks  import Check
from tidemark.repo.emblems import EmblemCheck
from tidemark.repo.labels  import LabelCheck


def descendants(kind: type) -> Iterator[type]:
    """
    Walks every class extending `kind`, at any depth beneath it.
    """
    for child in kind.__subclasses__():
        yield child
        yield from descendants(child)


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


def test_the_audit_hands_each_check_its_one_tree(monkeypatch: MonkeyPatch):
    """
    Asserts that each check the audit runs reads the checkout through the
    audit's own `tree`.
    """
    monkeypatch.setattr(Audit, "checks", (LabelCheck, EmblemCheck))
    for check in Audit.checks:
        monkeypatch.setattr(check, "scan", lambda self: iter([self.tree]))
    audit = Audit()

    assert [tree is audit.tree for tree in audit.findings] == [True, True]


def test_the_audit_runs_every_check_the_package_declares():
    """
    Asserts that the audit lists every concrete check a module under
    `tidemark.repo` declares at any depth beneath `Check`, with each of
    those modules imported first.
    """
    for module in iter_modules(repo.__path__, "tidemark.repo."):
        import_module(module.name)

    assert set(Audit.checks) == {
        check for check in descendants(Check)
        if not isabstract(check) and check.__module__.startswith("tidemark.repo.")
    }
