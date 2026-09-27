"""
Pins that each repository audit check can still fail, running it over a
scratch copy of the files it reads with one of them drifted.
"""

from collections.abc import Callable
from pathlib         import Path
from pytest          import Config, MonkeyPatch, fixture, mark, param
from re              import subn
from types           import ModuleType


@fixture
def audit(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the audit task script.
    """
    return load_task(".mise/tasks/repo/audit.py")


@fixture
def tree(monkeypatch: MonkeyPatch, pytestconfig: Config, tmp_path: Path) -> Path:
    """
    Copies every file the audit reads into a scratch directory, marks the
    directory trusted for mise, and enters it.
    """
    for name in (
        ".github", ".mise/config.toml", ".mise/mise.lock",
        ".mise/tasks", "CITATION.cff", "LICENSE.md",
        "docs/.vitepress/lib/shared/paint.ts", "docs/.vitepress/lib/shared/schemas.ts",
        "docs/assets", "docs/package.json",
        "docs/public/favicon.svg", "pyproject.toml"
    ):
        (tmp_path / name).parent.mkdir(exist_ok=True, parents=True)
        (pytestconfig.rootpath / name).copy(tmp_path / name, preserve_metadata=True)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))
    return tmp_path


@mark.parametrize(
    "check, path, pattern, replacement, message",
    [
        param(
            "labels",
            ".github/release.yml",
            r"        - \S+ \w+\n",
            "        - 🦈 shark\n",
            "release.yml names labels the registry lacks",
            id = "labels-undeclared"
        ),
        param(
            "labels",
            ".github/release.yml",
            r"        - 🌗 analysis\n",
            "",
            "registry labels in no release.yml category: 🌗 analysis",
            id = "labels-uncategorized"
        ),
        param(
            "labels",
            ".github/release.yml",
            r"        - ⛵ tooling\n",
            "        - ⛵ tooling\n        - 🌗 analysis\n",
            "labels in more than one release.yml category: 🌗 analysis",
            id = "labels-two-categories"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "orange"',
            "color: String should match pattern",
            id = "labels-color-malformed"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "E8C840"',
            "color: String should match pattern",
            id = "labels-color-uppercase"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            '[[labels]]\nemoji       = "wrong"\n',
            "emoji: Extra inputs are not permitted",
            id = "labels-row-extra"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'description = "Matchup[^\n]*\n',
            "",
            "description: Field required",
            id = "labels-row-incomplete"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            'stray       = "x"\n[[labels]]\n',
            "stray: Extra inputs are not permitted",
            id = "labels-file-extra"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'name        = "🦞 bug"',
            'name        = "🌗 analysis"',
            "labels the registry declares more than once",
            id = "labels-name-shared"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8876f"',
            'color       = "e8c840"',
            "label colors shared by more than one label",
            id = "labels-color-shared"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "c08597"',
            'color       = "c08598"',
            "label colors the palette lacks: #c08598",
            id = "labels-color-off-palette"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e6e6ff"',
            'color       = "535353"',
            "hues the palette keeps for a label that no label wears: titan-white",
            id = "labels-hue-unworn"
        ),
        param(
            "emblems",
            "docs/assets/title.svg",
            r"#8792ac",
            "#7c91c4",
            "set #5069ad and #7c91c4 where the palette names #5069ad and #8792ac",
            id = "emblems-fill-drifted"
        ),
        param(
            "emblems",
            "docs/assets/title.svg",
            r"\.w\{fill:#8792ac\}",
            ".w{fill:#5069ad}",
            "the mark's fills set #5069ad where the palette names #5069ad and #8792ac",
            id = "emblems-fill-missing"
        ),
        param(
            "emblems",
            "docs/public/favicon.svg",
            r"#5069ad",
            "#5069adcc",
            "the mark's fills set #5069adcc",
            id = "emblems-fill-with-alpha"
        ),
        param(
            "emblems",
            "docs/public/favicon.svg",
            r"#5069ad",
            "#5069AD",
            "the mark's fills set #5069AD",
            id = "emblems-fill-in-capitals"
        ),
        param(
            "emblems",
            "docs/public/favicon.svg",
            r"#5069ad",
            "#56a",
            "the mark's fills set #56a",
            id = "emblems-fill-shorthand"
        ),
        param(
            "parity",
            ".github/README.md",
            r"color=5069ad",
            "color=7c91c4",
            "coverage badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-coverage"
        ),
        param(
            "parity",
            ".github/README.md",
            r"Docs-5069ad",
            "Docs-7c91c4",
            "docs badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-docs"
        ),
        param(
            "parity",
            ".github/README.md",
            r"3\.14\+-5069ad",
            "3.14+-7c91c4",
            "python badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-python"
        ),
        param(
            "parity",
            "CITATION.cff",
            r"license         : \S+",
            "license         : Apache-2.0",
            "CITATION.cff license",
            id = "parity-citation-license"
        ),
        param(
            "parity",
            ".github/README.md",
            r"badge/dynamic/json\?url=[^&]+",
            "badge/dynamic/json?url=https://example.invalid/coverage.json",
            "Coverage badge",
            id = "parity-coverage-badge"
        ),
        param(
            "parity",
            ".github/README.md",
            r"docs\.svg[^\n]*\]\(\S+?\)",
            "docs.svg)![Docs](https://example.invalid/)",
            "Docs badge",
            id = "parity-docs-badge"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'Documentation = "\S+"',
            'Documentation = "https://example.invalid/"',
            "Documentation",
            id = "parity-documentation-url"
        ),
        param(
            "parity",
            ".mise/tasks/gha/summarize.py",
            r'minijinja==\S+?"',
            'minijinja==3.0.0"',
            "minijinja pin",
            id = "parity-minijinja-pin"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'target-version = "3\.14"',
            'target-version = "3.13"',
            "target-version ↔ pyproject.toml requires-python",
            id = "parity-prose-target"
        ),
        param(
            "parity",
            ".mise/tasks/gha/summarize.py",
            r'requires-python = ">=3\.14"',
            'requires-python = ">=3.13"',
            "gha/summarize.py requires-python",
            id = "parity-script-python"
        ),
        param(
            "parity",
            ".mise/config.toml",
            r'python(\s+)= "3\.14',
            r'python\1= "3.15',
            ".mise/config.toml python ↔ pyproject.toml requires-python",
            id = "parity-mise-python"
        ),
        param(
            "gate",
            ".github/workflows/ci.yml",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "gate job names that main.json does not require as checks",
            id = "gate-renamed"
        ),
        param(
            "gate",
            ".github/rulesets/main.json",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "requires checks that match no gate job's name",
            id = "gate-context-drift"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"\n  gate:\n",
            "\n  landing:\n",
            "ends on no gate job",
            id = "gate-missing"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"needs           : \[build, deploy\]",
            "needs           : build",
            "the gate job does not wait for deploy",
            id = "gate-unwatched"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"    needs           : \[build, deploy\]\n",
            "",
            "the gate job does not wait for build and deploy",
            id = "gate-needs-absent"
        ),
        param(
            "gate",
            ".github/workflows/ci.yml",
            r"\n  gate:\n    name +: [^\n]*\n",
            "\n  gate:\n",
            "the gate job sets no name",
            id = "gate-unnamed"
        ),
        param(
            "summaries",
            ".github/workflows/pages.yml",
            r"run  : mise run py:coverage\n",
            "run  : mise run py:coverage -- --cov-report "
            '"markdown-append:$GITHUB_STEP_SUMMARY"\n',
            "writes to the step summary",
            id = "summaries-written"
        ),
        param(
            "summaries",
            ".github/actions/provision/action.yml",
            r"    - name : Install mise tools",
            "    - name  : Note the run\n"
            "      shell : bash\n"
            '      run   : echo done >> "$GITHUB_STEP_SUMMARY"\n'
            "\n"
            "    - name : Install mise tools",
            "the action writes to the step summary",
            id = "summaries-action"
        ),
        param(
            "kits",
            ".github/workflows/site.yml",
            r"lychee bun node",
            "lychee bun",
            "jobs install tool subsets no 🌊 Warm job saves",
            id = "kits-subset-unsaved"
        ),
        param(
            "kits",
            ".github/workflows/warm.yml",
            r"tools : python uv\n",
            "tools : python\n",
            "🌊 Warm saves tool subsets no job installs",
            id = "kits-subset-unread"
        ),
        param(
            "locked",
            ".mise/mise.lock",
            r'\[tools\.uv\."platforms\.linux-x64"\]\n(?:.+\n)+',
            "",
            ".mise/mise.lock locks no checksum and url for uv on linux-x64",
            id = "locked-platform-dropped"
        ),
        param(
            "locked",
            ".mise/config.toml",
            r'\nuv(\s+)= "[^"]+"',
            r'\nuv\1= "0.0.0"',
            ".mise/mise.lock locks no uv at 0.0.0",
            id = "locked-version-unlocked"
        ),
        param(
            "manifests",
            ".github/actions/provision/action.yml",
            r"    - name : Install",
            "    - &install\n      name : Install",
            "rejects a YAML anchor",
            id = "manifests-anchor"
        ),
        param(
            "parity",
            "docs/package.json",
            r'"vitest"(\s+): "[^"]+"',
            r'"vitest"\1: "0.0.0"',
            "@vitest/coverage-v8 ↔ vitest",
            id = "parity-coverage-provider"
        ),
        param(
            "parity",
            "docs/package.json",
            r'"culori"(\s+): "',
            r'"culori"\1: "^',
            "docs/package.json pins no exact version for culori",
            id = "parity-site-range"
        ),
        param(
            "parity",
            ".mise/config.toml",
            r'node(\s+)= "\d+',
            r'node\1= "1',
            "@types/node ↔ .mise/config.toml node",
            id = "parity-node-types"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'required-version(\s+)= "==[^"]+"',
            r'required-version\1= "==0.0.0"',
            "required-version ↔ .mise/config.toml uv",
            id = "parity-uv-version"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'"pluggy==',
            '"pluggy>=',
            "pyproject.toml constrains no exact version of pluggy",
            id = "parity-build-constraint-range"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'"hatchling==',
            '"hatchling>=',
            "no build-system requirement pins hatchling exactly",
            id = "parity-hatchling-range"
        ),
        param(
            "parity",
            ".github/workflows/site.yml",
            r"actions/checkout@\w+",
            "actions/checkout@0000000000000000000000000000000000000000",
            "actions/checkout in .github/workflows/ci.yml",
            id = "parity-action-pin"
        ),
        param(
            "parity",
            "docs/.vitepress/lib/shared/paint.ts",
            r"(trace\s+: outline\('trace', )2\.5",
            r"\g<1>3",
            "Chrome trace ↔ paint.ts trace",
            id = "parity-trace-width"
        ),
        param(
            "parity",
            "docs/.vitepress/lib/shared/schemas.ts",
            r"(\n  width\s+: )960",
            r"\g<1>720",
            "plate width ↔ schemas.ts PLATE width",
            id = "parity-plate-width"
        ),
        param(
            "parity",
            ".github/workflows/site.yml",
            r"ubuntu-26\.04",
            "ubuntu-24.04",
            "runs-on in .github/workflows/ci.yml",
            id = "parity-runner-image"
        ),
        param(
            "provisions",
            ".github/workflows/pages.yml",
            r"with : \{ caches: bun \}",
            "with : { cache: bun }",
            "passes the provisioning action undeclared inputs: ['cache']",
            id = "provisions-input-undeclared"
        ),
        param(
            "provisions",
            ".github/workflows/warm.yml",
            r"      - docs/bun\.lock\n",
            "",
            "the push filter omits files a cache key hashes: ['docs/bun.lock']",
            id = "provisions-keyed-file-unwatched"
        ),
        param(
            "rows",
            ".github/workflows/site.yml",
            r" +- command : mise run site:cruft\n +name +: \S+ \w+\n",
            "",
            "repo:ci depends on tasks no row runs: site:cruft",
            id = "rows-dropped-from-the-matrix"
        ),
        param(
            "rows",
            ".mise/tasks/repo/ci",
            r'#MISE   "site:lint",\n',
            "",
            "a row runs tasks repo:ci does not depend on: site:lint",
            id = "rows-dropped-from-the-sweep"
        ),
        param(
            "syncs",
            ".mise/tasks/py/test",
            r"uv run --exact --locked",
            "uv run --locked",
            "runs uv without --exact --locked as its first arguments",
            id = "syncs-inexact"
        ),
        param(
            "syncs",
            ".mise/tasks/gha/summarize.py",
            r"uv run --exact --locked --script",
            "uv run --exact --script",
            "runs uv without --exact --locked as its first arguments",
            id = "syncs-script-unlocked"
        ),
        param(
            "syncs",
            ".mise/config.toml",
            r"uv run --exact --locked python -m drafts\.lint",
            "uv run python -m drafts.lint",
            "the drafts:lint task runs uv without --exact --locked",
            id = "syncs-inline-task-inexact"
        ),
        param(
            "syncs",
            ".mise/tasks/site/install",
            r"bun install --frozen-lockfile",
            "bun install",
            "installs through bun without --frozen-lockfile or --lockfile-only",
            id = "syncs-bun-unfrozen"
        ),
        param(
            "syncs",
            ".mise/tasks/site/build",
            r"node_modules/\.bin/vitepress",
            "bunx --no-install vitepress",
            "runs a tool through bunx rather than from node_modules/.bin",
            id = "syncs-bunx"
        ),
        param(
            "syncs",
            ".mise/tasks/lock/check",
            r" --frozen-lockfile",
            "",
            "installs through bun without --frozen-lockfile or --lockfile-only",
            id = "syncs-bun-unfrozen-inside-a-substitution"
        ),
        param(
            "syncs",
            ".mise/tasks/site/test",
            r"node_modules/\.bin/vitest",
            "  exec bunx vitest",
            "runs a tool through bunx rather than from node_modules/.bin",
            id = "syncs-bunx-indented-behind-exec"
        ),
        param(
            "syncs",
            ".mise/tasks/site/install",
            r"bun install --frozen-lockfile --ignore-scripts",
            "cd docs && bun install",
            "installs through bun without --frozen-lockfile or --lockfile-only",
            id = "syncs-bun-chained-after-a-cd"
        ),
        param(
            "syncs",
            ".mise/tasks/py/test",
            r"uv run --exact --locked",
            "  uv run",
            "runs uv without --exact --locked as its first arguments",
            id = "syncs-indented"
        ),
        param(
            "syncs",
            ".mise/config.toml",
            r"mkdir -p \"\$entry\"",
            "uv run pip install anything",
            "the workspace:link task runs uv without --exact --locked",
            id = "syncs-inline-task-body-inexact"
        ),
        param(
            "tasks",
            ".mise/tasks/py/check",
            r'alias       = "check"',
            'alias       = "test"',
            "is used by multiple tasks",
            id = "tasks-alias-shared"
        )
    ]
)
def test_drift_fails_its_check(
    audit       : ModuleType,
    check       : str,
    message     : str,
    path        : str,
    pattern     : str,
    replacement : str,
    tree        : Path
):
    """
    Asserts that drifting one file the `check` reads makes it yield an
    annotation naming the drift.
    """
    target    = tree / path
    edited, n = subn(pattern, replacement, target.read_text(encoding="utf-8"), count=1)
    assert n == 1
    target.write_text(edited, encoding="utf-8")

    assert message in "\n".join(getattr(audit, check)())


def test_emblems_names_a_drawing_the_palette_declares_no_mark_for(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that a drawing at the top of `docs/public/` no mark describes is
    reported, since its fills would otherwise go unread.
    """
    (tree / "docs/public/wordmark.svg").write_text("<svg/>", encoding="utf-8")

    assert "declares no mark for: docs/public/wordmark.svg" in "\n".join(
        audit.emblems()
    )


def test_emblems_names_a_mark_no_file_holds(audit: ModuleType, tree: Path):
    """
    Asserts that a mark the palette declares whose file is gone is reported
    rather than passed over.
    """
    (tree / "docs/public/favicon.svg").unlink()

    assert "declares a mark no file holds" in "\n".join(audit.emblems())


@mark.parametrize(
    "page, reported",
    [
        param(
            "<!-- tidemark-stations -->\n\nstale\n\n<!-- /tidemark-stations -->\n",
            "::error file={page}::the stations region has drifted",
            id = "a-drifted-region"
        ),
        param(
            "<!-- tidemark-stations -->\n\nfresh\n\n<!-- /tidemark-stations -->\n",
            "",
            id = "a-region-in-step"
        ),
        param(
            "a page that lost its markers\n",
            "::error file={page}::{page} carries no single ordered pair",
            id = "a-page-without-its-markers"
        )
    ]
)
def test_drifted_reports_a_broken_page_apart_from_a_stale_one(
    audit     : ModuleType,
    load_task : Callable[[str], ModuleType],
    page      : str,
    reported  : str,
    tmp_path  : Path
):
    """
    Asserts a region that has drifted reaches the audit as the annotation
    the render task prints for it, a region in step as nothing, and a page
    the task cannot read as the error it raised, so a broken page is never
    reported as drift.
    """
    render  = load_task(".mise/tasks/docs/render.py")
    written = tmp_path / "stations.md"
    written.write_text(page, encoding="utf-8")
    region = render.Region(name="stations", page=written, rendered=lambda: "fresh")

    assert "\n".join(audit.drifted([region])).startswith(reported.format(page=written))


def test_emblems_passes_the_repository_marks(audit: ModuleType, tree: Path):
    """
    Asserts that the marks the repository carries set exactly the colors the
    palette names for each, the badge glyphs beneath `docs/assets/` aside.
    """
    assert list(audit.emblems()) == []


def test_gate_audits_a_yaml_workflow(audit: ModuleType, tree: Path):
    """
    Asserts that the audit reads a workflow whose file ends in `.yaml`,
    since GitHub runs a workflow file with either extension.
    """
    source = tree / ".github/workflows/pages.yml"
    source.with_suffix(".yaml").write_text(
        source.read_text(encoding="utf-8").replace("\n  gate:\n", "\n  landing:\n"),
        encoding = "utf-8"
    )
    source.unlink()

    assert "ends on no gate job" in "\n".join(audit.gate())


def test_labels_reports_every_malformed_row(audit: ModuleType, tree: Path):
    """
    Asserts that one run of the label check names every row that fails the
    parse, so a second malformed color is not hidden behind the first.
    """
    catalog = tree / ".github/labels.toml"
    catalog.write_text(
        (
            catalog.read_text(encoding="utf-8")
                   .replace('"e8c840"', '"orange"')
                   .replace('"e8876f"', '"E8876F"')
        ),
        encoding = "utf-8"
    )
    assert "\n".join(audit.labels()).count(
        "color: String should match pattern"
    ) == 2


def test_locked_passes_the_repository_lockfile(audit: ModuleType, tree: Path):
    """
    Asserts that the lockfile check passes the repository's own lockfile,
    which locks every tool on each platform any tool records.
    """
    assert list(audit.locked()) == []


def test_manifests_reads_an_action_under_either_suffix(audit: ModuleType, tree: Path):
    """
    Asserts that the anchor check reads a composite action named with the
    longer suffix, which the runner accepts as readily as the shorter one.
    """
    manifest = tree / ".github/actions/provision/action.yml"
    anchored = manifest.read_text(encoding="utf-8").replace(
        "    - name",
        "    - &install\n      name",
        1
    )

    manifest.unlink()
    manifest.with_suffix(".yaml").write_text(anchored, encoding="utf-8")

    assert "rejects a YAML anchor" in "\n".join(audit.manifests())


def test_parity_leaves_out_a_job_calling_a_reusable_workflow(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that the runner comparison leaves out a job calling a reusable
    workflow, which names no runner image of its own.
    """
    source = tree / ".github/workflows/pages.yml"
    source.write_text(
        source.read_text(encoding="utf-8").replace(
            "\n  gate:\n",
            "\n  reused:\n    uses: ./.github/workflows/site.yml\n\n  gate:\n"
        ),
        encoding = "utf-8"
    )

    assert "runs-on" not in "\n".join(audit.parity())


def test_parity_reads_a_license_expression_by_its_first_term(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that the manifest's license expression, the MIT license ahead
    of the SIL Open Font License the shipped faces are under, matches the
    citation file and the title of `LICENSE.md` on its first term.
    """
    assert [line for line in audit.parity() if "license" in line] == []


def test_renders_reads_every_region_the_render_task_writes(
    audit        : ModuleType,
    load_task    : Callable[[str], ModuleType],
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
):
    """
    Asserts the audit hands `drifted` every region the render task itself
    declares, so a region added to the task is audited with no second edit.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    monkeypatch.setattr(audit, "drifted", lambda regions: [one.name for one in regions])
    declared = load_task(".mise/tasks/docs/render.py").regions()

    assert audit.renders() == [region.name for region in declared]


def test_syncs_passes_an_inline_task_that_invokes_no_uv(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that an inline task whose body reaches uv nowhere clears the
    check, since the rule holds every `uv run` to the arguments it opens on
    rather than holding every task to being one.
    """
    assert [line for line in audit.syncs() if "workspace:link" in line] == []
