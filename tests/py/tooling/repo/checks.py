"""
Pins how a check joins the values it found into one message, which every
finding naming more than one value goes through. It pins as well that
every check passes over an unaltered copy of the checkout, so a test fails
wherever an exemption the repository needs is removed from a check, and that
every check but `RenderCheck`, whose pages the copy leaves out, can still
fail, reporting its message over a copy with one file altered.
"""

from common.audit import Altered, Copy
from pathlib      import Path
from pytest       import mark, param

from tidemark.tooling.repo.audit      import Audit
from tidemark.tooling.repo.checks     import Check
from tidemark.tooling.repo.docstrings import DocstringCheck
from tidemark.tooling.repo.emblems    import EmblemCheck
from tidemark.tooling.repo.labels     import LabelCheck
from tidemark.tooling.repo.operators  import OperatorCheck
from tidemark.tooling.repo.pins       import LockCheck, ParityCheck
from tidemark.tooling.repo.tasks      import RenderCheck, SyncCheck, TaskCheck
from tidemark.tooling.repo.tree       import Tree
from tidemark.tooling.repo.workflows import (
    GateCheck, KitCheck, ManifestCheck, ProvisionCheck, RowCheck, SummaryCheck,
    TemplateCheck
)

pytestmark = mark.reads()

DRIFTS = [
    param(
        Altered(
            check   = EmblemCheck,
            message = "set #5069ad, #7c91c4, and #9babd3 where the palette names "
            "#5069ad, #8792ac, and #9babd3",
            path        = "docs/assets/identity/title.svg",
            pattern     = r"#8792ac",
            replacement = "#7c91c4"
        ),
        id = "emblems-fill-drifted"
    ),
    param(
        Altered(
            check   = EmblemCheck,
            message = "the mark's fills set #5069ad and #9babd3 where the palette "
            "names #5069ad, #8792ac, and #9babd3",
            path        = "docs/assets/identity/title.svg",
            pattern     = r"\.w\{fill:#8792ac\}",
            replacement = ".w{fill:#5069ad}"
        ),
        id = "emblems-fill-missing"
    ),
    param(
        Altered(
            check       = EmblemCheck,
            message     = "the mark's fills set #5069adcc",
            path        = "docs/public/favicon.svg",
            pattern     = r"#5069ad",
            replacement = "#5069adcc"
        ),
        id = "emblems-fill-with-alpha"
    ),
    param(
        Altered(
            check       = EmblemCheck,
            message     = "the mark's fills set #5069AD",
            path        = "docs/public/favicon.svg",
            pattern     = r"#5069ad",
            replacement = "#5069AD"
        ),
        id = "emblems-fill-in-capitals"
    ),
    param(
        Altered(
            check       = EmblemCheck,
            message     = "the mark's fills set #56a",
            path        = "docs/public/favicon.svg",
            pattern     = r"#5069ad",
            replacement = "#56a"
        ),
        id = "emblems-fill-shorthand"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "release.yml names labels the registry lacks: 🦈 shark",
            path        = ".github/release.yml",
            pattern     = r"        - \S+ \w+\n",
            replacement = "        - 🦈 shark\n"
        ),
        id = "labels-undeclared"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "registry labels in no release.yml category: 🌗 analysis",
            path        = ".github/release.yml",
            pattern     = r"        - 🌗 analysis\n",
            replacement = ""
        ),
        id = "labels-uncategorized"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "labels in more than one release.yml category: 🌗 analysis",
            path        = ".github/release.yml",
            pattern     = r"        - ⛵ tooling\n",
            replacement = "        - ⛵ tooling\n        - 🌗 analysis\n"
        ),
        id = "labels-two-categories"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "emoji: Extra inputs are not permitted",
            path        = ".github/settings.toml",
            pattern     = r"\[\[labels\]\]\n",
            replacement = '[[labels]]\nemoji       = "wrong"\n'
        ),
        id = "labels-row-extra"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "description: Field required",
            path        = ".github/settings.toml",
            pattern     = r'description = "Matchup[^\n]*\n',
            replacement = ""
        ),
        id = "labels-row-incomplete"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "labels the registry declares more than once: 🌗 analysis",
            path        = ".github/settings.toml",
            pattern     = r'name        = "🦞 bug"',
            replacement = 'name        = "🌗 analysis"'
        ),
        id = "labels-name-shared"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "label colors shared by more than one label: e8c840",
            path        = ".github/settings.toml",
            pattern     = r'color       = "e8876f"',
            replacement = 'color       = "e8c840"'
        ),
        id = "labels-color-shared"
    ),
    param(
        Altered(
            check       = LabelCheck,
            message     = "label colors the palette lacks: #c08598",
            path        = ".github/settings.toml",
            pattern     = r'color       = "c08597"',
            replacement = 'color       = "c08598"'
        ),
        id = "labels-color-off-palette"
    ),
    param(
        Altered(
            check   = LabelCheck,
            message = "hues the palette keeps for a label that no label wears: "
            "titan-white",
            path        = ".github/settings.toml",
            pattern     = r'color       = "e6e6ff"',
            replacement = 'color       = "535353"'
        ),
        id = "labels-hue-unworn"
    ),
    param(
        Altered(
            check   = LockCheck,
            message = ".mise/mise.lock locks no checksum and url for uv on "
            "linux-x64",
            path        = ".mise/mise.lock",
            pattern     = r'\[tools\.uv\."platforms\.linux-x64"\]\n(?:.+\n)+',
            replacement = ""
        ),
        id = "locked-platform-dropped"
    ),
    param(
        Altered(
            check   = LockCheck,
            message = ".mise/mise.lock locks no checksum and url for hk on "
            "macos-x64",
            path        = ".mise/config.toml",
            pattern     = r'"macos/arm64"',
            replacement = '"macos/arm64", "macos/x64"'
        ),
        id = "locked-platform-added-to-os"
    ),
    param(
        Altered(
            check   = LockCheck,
            message = ".mise/mise.lock locks no checksum and url for hk on "
            "linux-x64-musl",
            path        = ".mise/mise.lock",
            pattern     = r'\[tools\.hk\."platforms\.linux-x64-musl"\]\n(?:.+\n)+',
            replacement = ""
        ),
        id = "locked-linux-variant-dropped"
    ),
    param(
        Altered(
            check   = LockCheck,
            message = ".mise/mise.lock locks no checksum and url for uv on "
            "macos-x64",
            path    = ".mise/mise.lock",
            pattern = r"(\[\[tools\.uv\]\]\n)([\s\S]*?)"
            r'\[tools\.uv\."platforms\.macos-x64"\]\n(?:.+\n)+',
            replacement = r'\1unsupported_platforms = ["macos-x64"]\n\2'
        ),
        id = "locked-intel-mac-required"
    ),
    param(
        Altered(
            check       = LockCheck,
            message     = ".mise/mise.lock locks no uv at 0.0.0",
            path        = ".mise/config.toml",
            pattern     = r'\nuv(\s+)= "[^"]+"',
            replacement = r'\nuv\1= "0.0.0"'
        ),
        id = "locked-version-unlocked"
    ),
    param(
        Altered(
            check       = LockCheck,
            message     = ".mise/mise.lock locks no zig at 0.0.0",
            path        = ".mise/config.toml",
            pattern     = r'\nuv(\s+)= "',
            replacement = r'\nzig\1= "0.0.0"\nuv\1= "'
        ),
        id = "locked-tool-absent"
    ),
    param(
        Altered(
            check       = ParityCheck,
            message     = "pyproject.toml constrains no exact version of pluggy",
            path        = "pyproject.toml",
            pattern     = r'"pluggy==',
            replacement = '"pluggy>='
        ),
        id = "parity-build-constraint-range"
    ),
    param(
        Altered(
            check       = ParityCheck,
            message     = "no build-system requirement pins hatchling exactly",
            path        = "pyproject.toml",
            pattern     = r'"hatchling==',
            replacement = '"hatchling>='
        ),
        id = "parity-hatchling-range"
    ),
    param(
        Altered(
            check       = ParityCheck,
            message     = "no build-system requirement pins hatchling exactly",
            path        = "pyproject.toml",
            pattern     = r'"hatchling==(\d+\.\d+)\.\d+"',
            replacement = r'"hatchling==\1.*"'
        ),
        id = "parity-hatchling-wildcard"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/tasks/data/browse",
            pattern     = r"uv run --exact --locked",
            replacement = "uv run --locked"
        ),
        id = "syncs-inexact"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/bin/tidemark",
            pattern     = r"uv run --exact --locked",
            replacement = "uv run --locked"
        ),
        id = "syncs-script-on-the-path-inexact"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/tasks/gha/summarize.py",
            pattern     = r"uv run --exact --locked --script",
            replacement = "uv run --exact --script"
        ),
        id = "syncs-script-unlocked"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/tasks/gha/summarize.py",
            pattern     = r"-S uv run --exact --locked --script",
            replacement = "-S -u HOME uv run --script"
        ),
        id = "syncs-script-behind-an-env-option"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "the drafts:lint task runs uv without --exact --locked",
            path        = ".mise/config.toml",
            pattern     = r"--exact --locked python -m tidemark",
            replacement = "python -m tidemark"
        ),
        id = "syncs-inline-task-inexact"
    ),
    param(
        Altered(
            check   = SyncCheck,
            message = "installs through bun without --frozen-lockfile or "
            "--lockfile-only",
            path        = ".mise/tasks/site/install",
            pattern     = r" --frozen-lockfile",
            replacement = ""
        ),
        id = "syncs-bun-unfrozen"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "resolves through bun without --minimum-release-age",
            path        = ".mise/tasks/lock/sync",
            pattern     = r' --minimum-release-age="\$BUN_RELEASE_AGE"',
            replacement = ""
        ),
        id = "syncs-bun-unaged"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs a tool through bunx rather than from node_modules/.bin",
            path        = ".mise/tasks/site/build",
            pattern     = r"node_modules/\.bin/vitepress",
            replacement = "bunx --no-install vitepress"
        ),
        id = "syncs-bunx"
    ),
    param(
        Altered(
            check   = SyncCheck,
            message = "installs through bun without --frozen-lockfile or "
            "--lockfile-only",
            path        = ".mise/tasks/lock/check",
            pattern     = r" --frozen-lockfile",
            replacement = ""
        ),
        id = "syncs-bun-unfrozen-inside-a-substitution"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs a tool through bunx rather than from node_modules/.bin",
            path        = ".mise/tasks/site/test",
            pattern     = r"docs/node_modules/\.bin/vitest",
            replacement = "  exec bunx vitest"
        ),
        id = "syncs-bunx-indented-behind-exec"
    ),
    param(
        Altered(
            check   = SyncCheck,
            message = "installs through bun without --frozen-lockfile or "
            "--lockfile-only",
            path    = ".mise/tasks/site/install",
            pattern = (
                r'bun install --cwd docs --minimum-release-age="\$BUN_RELEASE_AGE" '
                r"--frozen-lockfile --ignore-scripts"
            ),
            replacement = "cd docs && bun install"
        ),
        id = "syncs-bun-chained-after-a-cd"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/tasks/data/browse",
            pattern     = r"uv run --exact --locked",
            replacement = "  uv run"
        ),
        id = "syncs-indented"
    ),
    param(
        Altered(
            check       = SyncCheck,
            message     = "runs uv without --exact --locked as its first arguments",
            path        = ".mise/tasks/data/browse",
            pattern     = r"uv run --exact --locked",
            replacement = "mise -C . x -- uv run --locked"
        ),
        id = "syncs-inexact-behind-mise-exec"
    ),
    param(
        Altered(
            check   = SyncCheck,
            message = "the drafts:lint task runs uv without --exact --locked",
            path    = ".mise/config.toml",
            pattern = (
                r'"uv run --exact --locked python -m '
                r'tidemark\.tooling\.repo\.drafts"'
            ),
            replacement = (
                '"""\nuv run --exact --locked python -m '
                'tidemark.tooling.repo.drafts\nuv run pip install x\n"""'
            )
        ),
        id = "syncs-inline-task-body-inexact"
    ),
    param(
        Altered(
            check       = TaskCheck,
            message     = "is used by multiple tasks",
            path        = ".mise/tasks/py/lint",
            pattern     = r'alias       = "lint"',
            replacement = 'alias       = "test"'
        ),
        id = "tasks-alias-shared"
    ),
    param(
        Altered(
            check   = GateCheck,
            message = "gate job names that the main ruleset does not require as "
            "checks: ⚓ Nearly Clear",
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
            path        = ".github/settings.toml",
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
            pattern     = r"needs           : \[build, deploy, recording\]",
            replacement = "needs           : [build, recording]"
        ),
        id = "gate-unwatched"
    ),
    param(
        Altered(
            check       = GateCheck,
            message     = "the gate job does not wait for build, deploy, and recording",
            path        = ".github/workflows/pages.yml",
            pattern     = r"    needs           : \[build, deploy, recording\]\n",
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
            pattern     = r"lychee bun gh node",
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
            pattern     = r"with : \{ caches: bun previews uv \}",
            replacement = "with : { cache: bun previews uv }"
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
            check       = RowCheck,
            message     = "a row runs tasks repo:verify does not depend on: site:lint",
            path        = ".mise/tasks/repo/verify",
            pattern     = r'#MISE   "site:lint",\n',
            replacement = ""
        ),
        id = "rows-dropped-from-the-sweep"
    ),
    param(
        Altered(
            check   = TemplateCheck,
            message = "the template names words its closed sets do not declare: "
            "Cut.DENYED",
            path        = ".mise/tasks/gha/draft.md.j2",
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
            path        = ".mise/tasks/gha/pages.md.j2",
            pattern     = r"\{% if succeeded -%\}",
            replacement = "{% if needs.deploy.result == Result.SUCESS -%}"
        ),
        id = "templates-result-word-undeclared"
    ),
    param(
        Altered(
            check   = OperatorCheck,
            message = "operators the station catalog names that no entry credits: USGS",
            path    = "src/tidemark/site/citations/tables/references.bib",
            pattern = r"shorthand = \{USGS\}",
            replacement = "shorthand = {U.S. Geological Survey}"
        ),
        id = "operators-uncredited"
    ),
    param(
        Altered(
            check       = DocstringCheck,
            message     = "`Args` lists `checked`, which `main` does not take",
            path        = ".mise/tasks/docs/render.py",
            pattern     = r"check: Write nothing",
            replacement = "checked: Write nothing"
        ),
        id = "docstrings-stale-name"
    )
]


@mark.parametrize(
    "names, joined",
    [
        param(["a"], "a", id="one"),
        param(["a", "b"], "a and b", id="two"),
        param(["a", "b", "c"], "a, b, and c", id="three")
    ]
)
def test_serial_joins_names_the_way_english_writes_a_list(
    joined : str,
    names  : list[str]
):
    """
    Asserts that `serial` returns one name as it stands, joins two on `and`,
    and separates three or more with commas and an `and` before the last.
    """
    assert Check.serial(names) == joined


def test_every_check_but_render_has_a_drift():
    """
    Asserts that the drifts name every check `repo:audit` runs but
    `RenderCheck`, so a check added without a failing case fails here.
    """
    assert {drift.values[0].check for drift in DRIFTS} == set(
        Audit.checks
    ) - {RenderCheck}


def test_listed_names_every_value_in_order_and_nothing_where_none():
    """
    Asserts one finding names every value found in sorted order after the
    message, and that an empty collection makes no finding.
    """
    assert [finding.message for finding in Check.listed(["b", "a"], "found")] == [
        "found: a and b"
    ]
    assert Check.listed(set(), "found") == []


@mark.parametrize(
    "check",
    # `RenderCheck` reads the pages `docs:render` writes, which the copy leaves out
    [check for check in Audit.checks if check is not RenderCheck]
)
def test_every_check_passes_the_repository_as_it_stands(
    audited : Copy,
    check   : type[Check]
):
    """
    Asserts that each check reports nothing over an unaltered copy of the
    checkout. Since the copy holds every file that needs an exemption,
    each exemption a check makes stays under test, such as the expression
    a workflow passes a tool subset through, the gate job's own summary,
    the wildcard release category, the hook task's `uv run`, and the badge
    glyphs beneath `docs/assets/` that the mark check leaves out.
    """
    assert audited.scanned(check) == ""


@mark.parametrize("altered", DRIFTS)
def test_drift_fails_its_check(altered: Altered, audited: Copy):
    """
    Asserts that each case's edit makes the check it names report the
    message it expects.
    """
    assert altered.message in altered.reported(audited)


def test_site_changes_run_repository_checks_once_and_skip_package_ci():
    """
    Every pull request runs formatting and audit once. The package suite and
    fresh clone run for site inputs only where the package reads them.
    """
    tree = Tree()
    ci   = Path(".github/workflows/ci.yml")
    repo = ci.with_name("repo.yml")
    assert tree.triggers(ci)["pull_request"]["paths"] == [
        "**", "!docs/.vitepress/**", "!docs/pages/**",
        "!tests/site/**", "docs/.vitepress/lib/rendered/**", "docs/pages/figures/**",
        "docs/pages/identity/index.md", "tests/site/package.json"
    ]
    request = tree.triggers(repo)["pull_request"]
    assert not {"paths", "paths-ignore"}.intersection(request)
    pulls = {
        path: jobs
        for path, jobs in tree.jobs.items()
        if "pull_request" in tree.triggers(path)
    }
    assert [path for path, jobs in pulls.items() if "clone" in jobs] == [ci]
    assert sorted(
        (row["command"], path, row.get("tools"))
        for path, jobs in pulls.items()
        for job in jobs.values()
        for row in job.matrix
        if row["command"] in {
            "mise run py:cover", "mise run repo:audit", "mise run repo:style"
        }
    ) == [
        ("mise run py:cover", ci, "aqua:jqlang/jq bun node python ripgrep uv"),
        ("mise run repo:audit", repo, "python uv"),
        ("mise run repo:style", repo, None)
    ]
