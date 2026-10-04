"""
Pins that the checks on the workflows and the composite action read a file
ending in `.yaml` as they read one ending in `.yml`, and that the kit check
reads past a job calling a reusable workflow.
"""

from common.audit import Altered, Copy

from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck
)


def test_the_gate_check_reads_a_yaml_workflow(audited: Copy):
    """
    Asserts that the check reads a workflow whose file ends in `.yaml`,
    since GitHub runs a workflow file with either extension.
    """
    source = audited.root / ".github/workflows/pages.yml"
    audited.drift(".github/workflows/pages.yml", r"\n  gate:\n", "\n  landing:\n")
    source.rename(source.with_suffix(".yaml"))

    assert "ends on no gate job" in audited.scanned(GateCheck)


def test_the_kit_check_reads_past_a_job_calling_a_reusable_workflow(audited: Copy):
    """
    Asserts that the kit check reads a job calling a reusable workflow,
    which has no workflow steps of its own, as installing and saving no tool
    subset, and reports nothing for it.
    """
    assert Altered.reusing(KitCheck).reported(audited) == ""


def test_the_manifest_check_reads_an_action_under_either_suffix(audited: Copy):
    """
    Asserts that the anchor check reads a composite action named with the
    longer suffix, which the runner accepts as readily as the shorter one.
    """
    manifest = audited.root / ".github/actions/provision/action.yml"
    audited.drift(
        ".github/actions/provision/action.yml",
        r"    - name",
        "    - &install\n      name"
    )
    manifest.rename(manifest.with_suffix(".yaml"))

    assert "rejects a YAML anchor" in audited.scanned(ManifestCheck)
