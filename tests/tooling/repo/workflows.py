"""
Pins that the checks on the workflows and the composite action read a file
ending in `.yaml` as they read one ending in `.yml`, that the gate check
holds each pull-request workflow to running nothing on a draft and running
once it is marked ready, that the kit check reads past a job calling a
reusable workflow, and that the template check holds a summary template to
the name of its workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.tooling.repo.workflows import (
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


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check   = GateCheck,
                message = "the pull_request trigger leaves out ready_for_review, so "
                "marking a draft ready runs nothing",
                path        = ".github/workflows/ci.yml",
                pattern     = r"    types : \[[^\]]*\]\n",
                replacement = ""
            ),
            id = "types-absent"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the pull_request trigger leaves out ready_for_review, so "
                "marking a draft ready runs nothing",
                path        = ".github/workflows/site.yml",
                pattern     = r"  pull_request:\n(?: {4}.*\n)+",
                replacement = "  pull_request:\n"
            ),
            id = "trigger-bare"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "jobs set an if other than the draft guard: clone",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  clone:\n.*\n)    if +: [^\n]*\n",
                replacement = r"\1"
            ),
            id = "job-unguarded"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "jobs set an if other than the draft guard: clone",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  clone:\n.*\n    if +: )\*draft",
                replacement = r"\1${{ !github.event.pull_request.draft || true }}"
            ),
            id = "job-guard-joined"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "jobs set an if other than the draft guard: clone",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  clone:\n.*\n    if +: )\*draft",
                replacement = r"\1false"
            ),
            id = "job-guard-boolean"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "jobs set an if other than the draft guard: clone",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  clone:\n.*\n    if +: )\*draft",
                replacement = r"\1true"
            ),
            id = "job-guard-true"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "jobs set an if other than the draft guard: gate",
                path        = ".github/workflows/site.yml",
                pattern     = r"always\(\) && (!github\.event\.pull_request\.draft)",
                replacement = r"${{ \1 }}"
            ),
            id = "gate-without-always"
        ),
        param(
            Altered(
                check       = GateCheck,
                path        = ".github/workflows/site.yml",
                pattern     = r"always\(\) && !github\.event\.pull_request\.draft",
                replacement = "${{ always() && !github.event.pull_request.draft }}"
            ),
            id = "gate-wrapped"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the concurrency group leaves out the draft state, so a "
                "draft run can cancel the run on a ready pull request",
                path    = ".github/workflows/ci.yml",
                pattern = r"(  group +: .*)-\$\{\{ "
                r"github\.event\.pull_request\.draft \}\}",
                replacement = r"\1"
            ),
            id = "group-undrafted"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the concurrency group leaves out the draft state, so a "
                "draft run can cancel the run on a ready pull request",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  group +: ).*",
                replacement = r"\1${{ github.workflow }}-"
                "${{ github.event.pull_request.draft }}-${{ github.ref }}"
            ),
            id = "group-draft-inside"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the concurrency group leaves out the draft state, so a "
                "draft run can cancel the run on a ready pull request",
                path        = ".github/workflows/ci.yml",
                pattern     = r"(  group +: ).*",
                replacement = r"\1${{ github.workflow }}"
                "${{ github.event.pull_request.draft }}"
            ),
            id = "group-draft-undashed"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the concurrency group leaves out the draft state, so a "
                "draft run can cancel the run on a ready pull request",
                path        = ".github/workflows/site.yml",
                pattern     = r"concurrency:\n(?:  .*\n)+",
                replacement = "concurrency:\n"
                "  cancel-in-progress : ${{ !github.event.pull_request.draft }}\n"
                "  group              : ${{ github.workflow }}-${{ github.ref }}\n"
            ),
            id = "cancel-drafted"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "the concurrency group leaves out the draft state, so a "
                "draft run can cancel the run on a ready pull request",
                path        = ".github/workflows/site.yml",
                pattern     = r"concurrency:\n(?:  .*\n)+",
                replacement = "concurrency: ${{ github.workflow }}-${{ github.ref }}\n"
            ),
            id = "string-undrafted"
        ),
        param(
            Altered(
                check       = GateCheck,
                path        = ".github/workflows/site.yml",
                pattern     = r"concurrency:\n(?:  .*\n)+",
                replacement = "concurrency: ${{ github.workflow }}-"
                "${{ github.event.pull_request.draft }}\n"
            ),
            id = "string-drafted"
        ),
        param(
            Altered(
                check       = GateCheck,
                path        = ".github/workflows/ci.yml",
                pattern     = r"concurrency:\n(?:  .*\n)+",
                replacement = ""
            ),
            id = "concurrency-absent"
        )
    ]
)
def test_the_gate_check_holds_a_pull_request_workflow_off_drafts(
    altered : Altered,
    audited : Copy
):
    """
    Asserts that the check names a pull-request workflow whose trigger
    leaves out `ready_for_review`, a bare trigger among them, a job that
    runs on a draft, a job joining the guard to another condition, a job
    whose `if` YAML reads as a boolean, and a gate that a failed job would
    skip, while reading a guard inside the `${{ }}` wrapper as it reads one
    outside it. It names a concurrency group, in mapping or string form,
    that a draft run shares with a ready one, even where the draft run
    cancels nothing in progress, and a group naming the draft state anywhere
    but as its dashed last part, and passes a workflow setting none.
    """
    assert altered.reported(audited) == (altered.message or "")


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
