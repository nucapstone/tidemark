"""
Pins that the parity and lockfile checks can still fail, running each
over a scratch copy of the files it reads with one file altered, that the
owner comparison reads the catch-all's owners alone, and that the runner
comparison leaves out a job calling a reusable workflow.
"""

from common.audit import Copy
from pytest       import mark, param

from tidemark.repo.checks import Check
from tidemark.repo.pins   import LockCheck, ParityCheck


@mark.parametrize(
    "check, path, pattern, replacement, message",
    [
        param(
            ParityCheck,
            ".github/README.md",
            r"python\.svg",
            "python.png",
            "carries no Python badge line",
            id = "parity-python-badge-missing"
        ),
        param(
            ParityCheck,
            "CITATION.cff",
            r"license         : \S+",
            "license         : Apache-2.0",
            "CITATION.cff license",
            id = "parity-citation-license"
        ),
        param(
            ParityCheck,
            "CITATION.cff",
            r"given-names  : Emma",
            "given-names  : Em",
            "CITATION.cff authors ↔ pyproject.toml authors",
            id = "parity-citation-authors"
        ),
        param(
            ParityCheck,
            "CITATION.cff",
            r"(alias +: )\S+",
            r"\1someone",
            "CITATION.cff aliases ↔ .github/CODEOWNERS owners",
            id = "parity-citation-aliases"
        ),
        param(
            ParityCheck,
            ".github/CODEOWNERS",
            r"@\S+",
            "@someone",
            "CITATION.cff aliases ↔ .github/CODEOWNERS owners",
            id = "parity-codeowners"
        ),
        param(
            ParityCheck,
            ".github/CODEOWNERS",
            r"^\*",
            "/docs/",
            ".github/CODEOWNERS assigns no owner to every path",
            id = "parity-codeowners-unassigned"
        ),
        param(
            ParityCheck,
            ".github/CODEOWNERS",
            r"\Z",
            "*   @someone\n",
            "CITATION.cff aliases ↔ .github/CODEOWNERS owners",
            id = "parity-codeowners-last-catch-all"
        ),
        param(
            ParityCheck,
            ".github/CODEOWNERS",
            r"\Z",
            "*\n",
            "CITATION.cff aliases ↔ .github/CODEOWNERS owners",
            id = "parity-codeowners-unowned"
        ),
        param(
            ParityCheck,
            "LICENSE.md",
            r"Morse, and",
            "Morse and",
            "LICENSE.md copyright holders ↔ pyproject.toml authors",
            id = "parity-license-holders"
        ),
        param(
            ParityCheck,
            "LICENSE.md",
            r"MIT License",
            "ISC License",
            "LICENSE.md title ↔ pyproject.toml license",
            id = "parity-license-title"
        ),
        param(
            ParityCheck,
            ".github/README.md",
            r"badge/dynamic/json\?url=[^&]+",
            "badge/dynamic/json?url=https://example.invalid/coverage.json",
            "Coverage badge",
            id = "parity-coverage-badge"
        ),
        param(
            ParityCheck,
            ".github/README.md",
            r"docs\.svg[^\n]*\]\(\S+?\)",
            "docs.svg)![Docs](https://example.invalid/)",
            "Docs badge",
            id = "parity-docs-badge"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'Documentation = "\S+"',
            'Documentation = "https://example.invalid/"',
            "Documentation",
            id = "parity-documentation-url"
        ),
        param(
            ParityCheck,
            ".mise/tasks/gha/summarize.py",
            r'minijinja==\S+?"',
            'minijinja==3.0.0"',
            "minijinja pin",
            id = "parity-minijinja-pin"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'target-version = "3\.14"',
            'target-version = "3.13"',
            "target-version ↔ pyproject.toml requires-python",
            id = "parity-prose-target"
        ),
        param(
            ParityCheck,
            ".mise/tasks/gha/summarize.py",
            r'requires-python = ">=3\.14"',
            'requires-python = ">=3.13"',
            "gha/summarize.py requires-python",
            id = "parity-script-python"
        ),
        param(
            ParityCheck,
            ".mise/config.toml",
            r'python(\s+)= "3\.14',
            r'python\1= "3.15',
            ".mise/config.toml python ↔ pyproject.toml requires-python",
            id = "parity-mise-python"
        ),
        param(
            LockCheck,
            ".mise/mise.lock",
            r'\[tools\.uv\."platforms\.linux-x64"\]\n(?:.+\n)+',
            "",
            ".mise/mise.lock locks no checksum and url for uv on linux-x64",
            id = "locked-platform-dropped"
        ),
        param(
            LockCheck,
            ".mise/config.toml",
            r'\nuv(\s+)= "[^"]+"',
            r'\nuv\1= "0.0.0"',
            ".mise/mise.lock locks no uv at 0.0.0",
            id = "locked-version-unlocked"
        ),
        param(
            LockCheck,
            ".mise/config.toml",
            r'\nuv(\s+)= "',
            r'\nzig\1= "0.0.0"\nuv\1= "',
            ".mise/mise.lock locks no zig at 0.0.0",
            id = "locked-tool-absent"
        ),
        param(
            ParityCheck,
            "docs/package.json",
            r'"vitest"(\s+): "[^"]+"',
            r'"vitest"\1: "0.0.0"',
            "@vitest/coverage-v8 ↔ vitest",
            id = "parity-coverage-provider"
        ),
        param(
            ParityCheck,
            "docs/package.json",
            r'"culori"(\s+): "',
            r'"culori"\1: "^',
            "docs/package.json pins no exact version for culori",
            id = "parity-site-range"
        ),
        param(
            ParityCheck,
            ".mise/config.toml",
            r'node(\s+)= "\d+',
            r'node\1= "1',
            "@types/node ↔ .mise/config.toml node",
            id = "parity-node-types"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'required-version(\s+)= "==[^"]+"',
            r'required-version\1= "==0.0.0"',
            "required-version ↔ .mise/config.toml uv",
            id = "parity-uv-version"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'"pluggy==',
            '"pluggy>=',
            "pyproject.toml constrains no exact version of pluggy",
            id = "parity-build-constraint-range"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'"hatchling==',
            '"hatchling>=',
            "no build-system requirement pins hatchling exactly",
            id = "parity-hatchling-range"
        ),
        param(
            ParityCheck,
            "pyproject.toml",
            r'"hatchling==(\d+\.\d+)\.\d+"',
            r'"hatchling==\1.*"',
            "no build-system requirement pins hatchling exactly",
            id = "parity-hatchling-wildcard"
        ),
        param(
            ParityCheck,
            ".mise/config.toml",
            r'python(\s+)= "[^"]+"',
            r'python\1= "latest"',
            "cannot parse major.minor from 'latest'",
            id = "parity-mise-python-unparsed"
        ),
        param(
            ParityCheck,
            ".github/workflows/site.yml",
            r"actions/checkout@\w+",
            "actions/checkout@0000000000000000000000000000000000000000",
            "actions/checkout in .github/workflows/ci.yml",
            id = "parity-action-pin"
        ),
        param(
            ParityCheck,
            "docs/package.json",
            r'"@fontsource/young-serif"',
            '"@fontsource/young-serif-display"',
            "Faces title package ↔ docs/package.json",
            id = "parity-face-package"
        ),
        param(
            ParityCheck,
            "docs/.vitepress/lib/shared/drawing/paint.ts",
            r"(trace\s+: outline\('trace', )2\.5",
            r"\g<1>3",
            "Chrome trace ↔ paint.ts trace",
            id = "parity-trace-width"
        ),
        param(
            ParityCheck,
            "docs/.vitepress/lib/shared/drawing/schemas.ts",
            r"(\n  width\s+: )960",
            r"\g<1>720",
            "plate width ↔ schemas.ts PLATE width",
            id = "parity-plate-width"
        ),
        param(
            ParityCheck,
            ".github/workflows/site.yml",
            r"ubuntu-26\.04",
            "ubuntu-24.04",
            "runs-on in .github/workflows/ci.yml",
            id = "parity-runner-image"
        ),
        param(
            ParityCheck,
            ".github/README.md",
            r"color=5069ad",
            "color=7c91c4",
            "coverage badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-coverage"
        ),
        param(
            ParityCheck,
            ".github/README.md",
            r"Docs-5069ad",
            "Docs-7c91c4",
            "docs badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-docs"
        ),
        param(
            ParityCheck,
            ".github/README.md",
            r"3\.14\+-5069ad",
            "3.14+-7c91c4",
            "python badge color ↔ Palette toronto: '7c91c4' vs '5069ad'",
            id = "parity-badge-color-python"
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


@mark.parametrize(
    "pattern, replacement",
    [
        param(r"(?m)^(\*.*)$", r"\1 # the team", id="trailing-comment"),
        param(r"(?m)^(\*.*)$", r"\1   ", id="trailing-blanks"),
        param(r"\Z", "*.md @someone\n", id="narrower-pattern")
    ]
)
def test_the_owner_check_reads_the_catch_all_owners_alone(
    audited     : Copy,
    pattern     : str,
    replacement : str
):
    """
    Asserts the CODEOWNERS parity reads the owners of the last catch-all
    line and nothing else, past a trailing comment, trailing blanks, and a
    later line whose pattern only opens on `*`.
    """
    audited.drift(".github/CODEOWNERS", pattern, replacement)

    assert "CITATION.cff aliases" not in audited.scanned(ParityCheck)


def test_the_parity_check_leaves_out_a_job_calling_a_reusable_workflow(audited: Copy):
    """
    Asserts that the runner comparison leaves out a job calling a reusable
    workflow, which names no runner image of its own.
    """
    audited.drift(
        ".github/workflows/pages.yml",
        r"\n  gate:\n",
        "\n  reused:\n    uses: ./.github/workflows/site.yml\n\n  gate:\n"
    )

    assert "runs-on" not in audited.scanned(ParityCheck)
