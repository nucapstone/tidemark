"""
Pins that each check on the workflows, the composite action, and the summary
templates can still fail, running it over a scratch copy of the files it
reads with one file altered, and that the checks read a file ending in
`.yaml` as they read one ending in `.yml`.
"""

from common.audit import Copy
from pytest       import mark, param

from tidemark.repo.checks    import Check
from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, ProvisionCheck, RowCheck, SummaryCheck,
    TemplateCheck
)


@mark.parametrize(
    "check, path, pattern, replacement, message",
    [
        param(
            GateCheck,
            ".github/workflows/ci.yml",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "gate job names that main.json does not require as checks: ⚓ Nearly Clear",
            id = "gate-renamed"
        ),
        param(
            GateCheck,
            ".github/rulesets/main.json",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "requires checks that match no gate job's name: ⚓ Nearly Clear",
            id = "gate-context-drift"
        ),
        param(
            GateCheck,
            ".github/workflows/pages.yml",
            r"\n  gate:\n",
            "\n  landing:\n",
            "ends on no gate job",
            id = "gate-missing"
        ),
        param(
            GateCheck,
            ".github/workflows/pages.yml",
            r"needs           : \[build, deploy\]",
            "needs           : build",
            "the gate job does not wait for deploy",
            id = "gate-unwatched"
        ),
        param(
            GateCheck,
            ".github/workflows/pages.yml",
            r"    needs           : \[build, deploy\]\n",
            "",
            "the gate job does not wait for build and deploy",
            id = "gate-needs-absent"
        ),
        param(
            GateCheck,
            ".github/workflows/ci.yml",
            r"\n  gate:\n    name +: [^\n]*\n",
            "\n  gate:\n",
            "the gate job sets no name",
            id = "gate-unnamed"
        ),
        param(
            SummaryCheck,
            ".github/workflows/pages.yml",
            r"run  : mise run py:cover\n",
            "run  : mise run py:cover -- --cov-report "
            '"markdown-append:$GITHUB_STEP_SUMMARY"\n',
            "writes to the workflow step summary",
            id = "summaries-written"
        ),
        param(
            SummaryCheck,
            ".github/workflows/pages.yml",
            r"run  : mise run py:cover\n",
            "run  : mise run gha:summarize\n",
            "the build job writes to the workflow step summary",
            id = "summaries-task"
        ),
        param(
            SummaryCheck,
            ".github/actions/provision/action.yml",
            r"    - name : Install mise tools",
            "    - name  : Note the workflow run\n"
            "      shell : bash\n"
            '      run   : echo done >> "$GITHUB_STEP_SUMMARY"\n'
            "\n"
            "    - name : Install mise tools",
            "the action writes to the workflow step summary",
            id = "summaries-action"
        ),
        param(
            KitCheck,
            ".github/workflows/site.yml",
            r"lychee bun node",
            "lychee bun",
            "jobs install tool subsets no 🌊 Warm job saves",
            id = "kits-subset-unsaved"
        ),
        param(
            KitCheck,
            ".github/workflows/pages.yml",
            r"with : \{ tools: python uv \}",
            "with : { tools: python }",
            "jobs install tool subsets no 🌊 Warm job saves: python",
            id = "kits-workflow-step-input-unsaved"
        ),
        param(
            KitCheck,
            ".github/workflows/warm.yml",
            r"tools : python uv\n",
            "tools : python\n",
            "🌊 Warm saves tool subsets no job installs",
            id = "kits-subset-unread"
        ),
        param(
            ManifestCheck,
            ".github/actions/provision/action.yml",
            r"    - name : Install",
            "    - &install\n      name : Install",
            "rejects a YAML anchor",
            id = "manifests-anchor"
        ),
        param(
            ProvisionCheck,
            ".github/workflows/pages.yml",
            r"with : \{ caches: bun \}",
            "with : { cache: bun }",
            "passes the provisioning action undeclared inputs: cache",
            id = "provisions-input-undeclared"
        ),
        param(
            ProvisionCheck,
            ".github/workflows/warm.yml",
            r"      - docs/bun\.lock\n",
            "",
            "the push filter omits files a cache key hashes: docs/bun.lock",
            id = "provisions-keyed-file-unwatched"
        ),
        param(
            RowCheck,
            ".github/workflows/site.yml",
            r" +- command : mise run site:scour\n +name +: \S+ \w+\n",
            "",
            "repo:verify depends on tasks no row runs: site:scour",
            id = "rows-dropped-from-the-matrix"
        ),
        param(
            RowCheck,
            ".mise/tasks/repo/verify",
            r'#MISE   "site:lint",\n',
            "",
            "a row runs tasks repo:verify does not depend on: site:lint",
            id = "rows-dropped-from-the-sweep"
        ),
        param(
            TemplateCheck,
            ".github/scripts/summaries/draft.md.j2",
            r"Cut\.DENIED",
            "Cut.DENYED",
            "the template names words its closed sets do not declare: Cut.DENYED",
            id = "templates-cut-word-undeclared"
        ),
        param(
            TemplateCheck,
            ".github/scripts/summaries/pages.md.j2",
            r"\{% if succeeded -%\}",
            "{% if needs.deploy.result == Result.SUCESS -%}",
            "the template names words its closed sets do not declare: Result.SUCESS",
            id = "templates-result-word-undeclared"
        )
    ]
)
def test_drift_fails_its_check(
    audited     : Copy,
    check       : type[Check],
    message     : str,
    path        : str,
    pattern     : str,
    replacement : str
):
    """
    Asserts that altering one file the `check` reads makes the check report
    the message the case names.
    """
    audited.drift(path, pattern, replacement)

    assert message in audited.scanned(check)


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
    audited.drift(
        ".github/workflows/pages.yml",
        r"\n  gate:\n",
        "\n  reused:\n    uses: ./.github/workflows/site.yml\n\n  gate:\n"
    )

    assert audited.scanned(KitCheck) == ""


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
