"""
Pins that the checks on the workflows and the composite action read a file
ending in `.yaml` as they read one ending in `.yml`, that the gate check
holds each pull-request workflow to running nothing on a draft and running
once it is marked ready, that the kit check reads past a job calling a
reusable workflow, that the row check names each lockfile input CI skips,
and that the template check holds a summary template to the name of its
workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.tooling.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, RowCheck, TemplateCheck
)

pytestmark = mark.reads()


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
    "pattern, replacement, omitted",
    [
        param(
            r"      - tests/site/package\.json\n",
            "",
            "tests/site/package.json",
            id = "exception-removed"
        ),
        param(
            r"(      - '!tests/site/\*\*'\n(?:      - .*\n)*?)"
            r"(      - tests/site/package\.json\n)",
            r"\2\1",
            "tests/site/package.json",
            id = "exception-before-exclusion"
        ),
        param(
            r"      - tests/site/package\.json\n",
            r"\g<0>      - '!docs/bun.lock'\n",
            "docs/bun.lock",
            id = "site-lockfile"
        ),
        param(
            r"      - tests/site/package\.json\n",
            r"\g<0>      - '!.mise/tasks/gha/summarize.*'\n",
            ".mise/tasks/gha/summarize.py and .mise/tasks/gha/summarize.py.lock",
            id = "inline-dependencies"
        ),
        param(
            r"    paths:\n(?:      - .*\n)+",
            "    paths-ignore:\n      - docs/public/mise\n",
            "docs/public/mise",
            id = "installer-ignored"
        ),
        param(
            r"      - '\*\*'\n",
            "",
            ".mise/config.toml, .mise/mise.lock, .mise/tasks/gha/summarize.py, "
            ".mise/tasks/gha/summarize.py.lock, docs/bun.lock, "
            "docs/kit/package.json, docs/package.json, docs/public/mise, "
            "pyproject.toml, and uv.lock",
            id = "include-dropped"
        ),
        param(r"    paths:\n(?:      - .*\n)+", "", "", id="unfiltered"),
        param(
            r"  pull_request:\n(?:    .*\n)+",
            "  pull_request:\n",
            "",
            id = "trigger-bare"
        )
    ]
)
def test_the_row_check_names_each_lock_input_that_cannot_trigger_ci(
    audited     : Copy,
    omitted     : str,
    pattern     : str,
    replacement : str
):
    """
    Asserts that a missing or misplaced exception skips the site test
    manifest, that excluding a script also catches its lockfile when both
    match, that a filter without `**` skips each input no other pattern
    matches, and that a workflow without a path filter skips nothing.
    """
    audited.drift(".github/workflows/ci.yml", pattern, replacement)

    assert audited.scanned(RowCheck) == (
        f"the pull request filter omits lock:check inputs: {omitted}" if omitted else ""
    )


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
    (audited.root / ".mise/tasks/gha/notes.j2").write_text(
        "{{ workflow }}",
        encoding = "utf-8"
    )

    assert audited.scanned(TemplateCheck) == (
        "the template is named for no workflow under .github/workflows/, so no "
        "gate job fills it in"
    )
