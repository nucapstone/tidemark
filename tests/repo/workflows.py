"""
Pins that each check on the workflows, the composite action, and the summary
templates can still fail, running it over a scratch copy of the files it
reads with one file altered, and that the checks read a file ending in
`.yaml` as they read one ending in `.yml`.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, ProvisionCheck, RowCheck, SummaryCheck,
    TemplateCheck
)


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check   = GateCheck,
                message = "gate job names that main.json does not require as checks: "
                "⚓ Nearly Clear",
                path        = ".github/workflows/ci.yml",
                pattern     = r"⚓ All Clear",
                replacement = "⚓ Nearly Clear"
            ),
            id = "gate-renamed"
        ),
        param(
            Altered(
                check   = GateCheck,
                message = "requires checks that match no gate job's name: "
                "⚓ Nearly Clear",
                path        = ".github/rulesets/main.json",
                pattern     = r"⚓ All Clear",
                replacement = "⚓ Nearly Clear"
            ),
            id = "gate-context-drift"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "ends on no gate job",
                path        = ".github/workflows/pages.yml",
                pattern     = r"\n  gate:\n",
                replacement = "\n  landing:\n"
            ),
            id = "gate-missing"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "the gate job does not wait for deploy",
                path        = ".github/workflows/pages.yml",
                pattern     = r"needs           : \[build, deploy\]",
                replacement = "needs           : build"
            ),
            id = "gate-unwatched"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "the gate job does not wait for build and deploy",
                path        = ".github/workflows/pages.yml",
                pattern     = r"    needs           : \[build, deploy\]\n",
                replacement = ""
            ),
            id = "gate-needs-absent"
        ),
        param(
            Altered(
                check       = GateCheck,
                message     = "the gate job sets no name",
                path        = ".github/workflows/ci.yml",
                pattern     = r"\n  gate:\n    name +: [^\n]*\n",
                replacement = "\n  gate:\n"
            ),
            id = "gate-unnamed"
        ),
        param(
            Altered(
                check       = SummaryCheck,
                message     = "writes to the workflow step summary",
                path        = ".github/workflows/pages.yml",
                pattern     = r"run  : mise run py:cover\n",
                replacement = "run  : mise run py:cover -- --cov-report "
                '"markdown-append:$GITHUB_STEP_SUMMARY"\n'
            ),
            id = "summaries-written"
        ),
        param(
            Altered(
                check       = SummaryCheck,
                message     = "the build job writes to the workflow step summary",
                path        = ".github/workflows/pages.yml",
                pattern     = r"run  : mise run py:cover\n",
                replacement = "run  : mise run gha:summarize\n"
            ),
            id = "summaries-task"
        ),
        param(
            Altered(
                check       = SummaryCheck,
                message     = "the action writes to the workflow step summary",
                path        = ".github/actions/provision/action.yml",
                pattern     = r"    - name : Install mise tools",
                replacement = "    - name  : Note the workflow run\n"
                "      shell : bash\n"
                '      run   : echo done >> "$GITHUB_STEP_SUMMARY"\n'
                "\n"
                "    - name : Install mise tools"
            ),
            id = "summaries-action"
        ),
        param(
            Altered(
                check       = KitCheck,
                message     = "jobs install tool subsets no 🌊 Warm job saves",
                path        = ".github/workflows/site.yml",
                pattern     = r"lychee bun node",
                replacement = "lychee bun"
            ),
            id = "kits-subset-unsaved"
        ),
        param(
            Altered(
                check       = KitCheck,
                message     = "jobs install tool subsets no 🌊 Warm job saves: python",
                path        = ".github/workflows/pages.yml",
                pattern     = r"with : \{ tools: python uv \}",
                replacement = "with : { tools: python }"
            ),
            id = "kits-workflow-step-input-unsaved"
        ),
        param(
            Altered(
                check       = KitCheck,
                message     = "🌊 Warm saves tool subsets no job installs",
                path        = ".github/workflows/warm.yml",
                pattern     = r"tools : python uv\n",
                replacement = "tools : python\n"
            ),
            id = "kits-subset-unread"
        ),
        param(
            Altered(
                check       = ManifestCheck,
                message     = "rejects a YAML anchor",
                path        = ".github/actions/provision/action.yml",
                pattern     = r"    - name : Install",
                replacement = "    - &install\n      name : Install"
            ),
            id = "manifests-anchor"
        ),
        param(
            Altered(
                check       = ProvisionCheck,
                message     = "passes the provisioning action undeclared inputs: cache",
                path        = ".github/workflows/pages.yml",
                pattern     = r"with : \{ caches: bun \}",
                replacement = "with : { cache: bun }"
            ),
            id = "provisions-input-undeclared"
        ),
        param(
            Altered(
                check   = ProvisionCheck,
                message = "the push filter omits files a cache key hashes: "
                "docs/bun.lock",
                path        = ".github/workflows/warm.yml",
                pattern     = r"      - docs/bun\.lock\n",
                replacement = ""
            ),
            id = "provisions-keyed-file-unwatched"
        ),
        param(
            Altered(
                check       = RowCheck,
                message     = "repo:verify depends on tasks no row runs: site:scour",
                path        = ".github/workflows/site.yml",
                pattern     = r" +- command : mise run site:scour\n +name +: \S+ \w+\n",
                replacement = ""
            ),
            id = "rows-dropped-from-the-matrix"
        ),
        param(
            Altered(
                check   = RowCheck,
                message = "a row runs tasks repo:verify does not depend on: site:lint",
                path    = ".mise/tasks/repo/verify",
                pattern = r'#MISE   "site:lint",\n',
                replacement = ""
            ),
            id = "rows-dropped-from-the-sweep"
        ),
        param(
            Altered(
                check   = TemplateCheck,
                message = "the template names words its closed sets do not declare: "
                "Cut.DENYED",
                path        = ".github/scripts/summaries/draft.md.j2",
                pattern     = r"Cut\.DENIED",
                replacement = "Cut.DENYED"
            ),
            id = "templates-cut-word-undeclared"
        ),
        param(
            Altered(
                check   = TemplateCheck,
                message = "the template names words its closed sets do not declare: "
                "Result.SUCESS",
                path        = ".github/scripts/summaries/pages.md.j2",
                pattern     = r"\{% if succeeded -%\}",
                replacement = "{% if needs.deploy.result == Result.SUCESS -%}"
            ),
            id = "templates-result-word-undeclared"
        )
    ]
)
def test_drift_fails_its_check(altered: Altered, audited: Copy):
    """
    Asserts that each case's edit makes the check it names report the
    message it expects.
    """
    assert altered.message in altered.reported(audited)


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
