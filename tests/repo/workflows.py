"""
Pins that the checks on the workflows and the composite action read a file
ending in `.yaml` as they read one ending in `.yml`, that the kit check
reads past a job calling a reusable workflow and counts no subset a job
restoring no cache installs, and that the template check holds a summary
template to the name of its workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, TemplateCheck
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


@mark.parametrize(
    "restore, reported",
    [
        param("'false'", "", id="restoring none"),
        param(
            "'true'",
            "jobs install tool subsets no 🌊 Warm job saves: gh python uv",
            id = "restoring"
        )
    ]
)
def test_the_kit_check_counts_no_subset_a_job_restoring_no_cache_installs(
    audited  : Copy,
    reported : str,
    restore  : str
):
    """
    Asserts that the kit check leaves out the subset a job installs where
    the job passes the provisioning action `restore: 'false'`, since it
    reads no saved archive, and counts it once the job restores one.
    """
    assert Altered(
        check       = KitCheck,
        path        = ".github/workflows/data.yml",
        pattern     = r"restore: 'false'",
        replacement = f"restore: {restore}"
    ).reported(audited) == reported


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


@mark.parametrize(
    "named, report",
    [
        param(
            "release.yml",
            "the template is named for no workflow under .github/workflows/, so no "
            "gate job fills it in",
            id = "its-workflow-renamed"
        ),
        param("draft.yaml", "", id="its-workflow-under-the-longer-suffix")
    ]
)
def test_the_template_check_holds_a_template_to_its_workflow_s_name(
    audited : Copy,
    named   : str,
    report  : str
):
    """
    Asserts that the draft workflow's template stops matching any workflow
    once that workflow's file is renamed, so the gate no longer reads it,
    and that it still matches the workflow under the longer suffix, which
    GitHub runs as readily.
    """
    workflow = audited.root / ".github/workflows/draft.yml"
    workflow.rename(workflow.with_name(named))

    assert audited.scanned(TemplateCheck) == report


def test_the_template_check_names_a_template_no_workflow_s_name_produces(audited: Copy):
    """
    Asserts that a template whose own name no workflow's file could take,
    one lacking the `.md.j2` suffix, is reported as unread beside the
    templates every workflow takes.
    """
    (audited.root / ".github/scripts/summaries/notes.j2").write_text(
        "{{ workflow }}",
        encoding = "utf-8"
    )

    assert audited.scanned(TemplateCheck) == (
        "the template is named for no workflow under .github/workflows/, so no "
        "gate job fills it in"
    )
