"""
Pins that the parity and lockfile checks can still fail, running each
over a scratch copy of the files it reads with one file altered, that
a pattern matching nothing reads as the message it was given, that the
owner comparison reads the catch-all's owners alone, and that the runner
comparison leaves out a job calling a reusable workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.pins import LockCheck, ParityCheck


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"python\.svg",
                replacement = "python.png",
                subject     = "Python version"
            ),
            id = "parity-python-badge-missing"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"license         : \S+",
                replacement = "license         : Apache-2.0",
                subject     = "license"
            ),
            id = "parity-citation-license"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"given-names  : Emma",
                replacement = "given-names  : Em",
                subject     = "authors"
            ),
            id = "parity-citation-authors"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"(alias +: )\S+",
                replacement = r"\1someone",
                subject     = "author logins"
            ),
            id = "parity-citation-aliases"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"@\S+",
                replacement = "@someone",
                subject     = "author logins"
            ),
            id = "parity-codeowners"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"^\*",
                replacement = "/docs/",
                subject     = "author logins"
            ),
            id = "parity-codeowners-unassigned"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"\Z",
                replacement = "*   @someone\n",
                subject     = "author logins"
            ),
            id = "parity-codeowners-last-catch-all"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"\Z",
                replacement = "*\n",
                subject     = "author logins"
            ),
            id = "parity-codeowners-unowned"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "LICENSE.md",
                pattern     = r"Morse, and",
                replacement = "Morse and",
                subject     = "authors"
            ),
            id = "parity-license-holders"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "LICENSE.md",
                pattern     = r"MIT License",
                replacement = "ISC License",
                subject     = "license"
            ),
            id = "parity-license-title"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"badge/dynamic/json\?url=[^&]+",
                replacement = "badge/dynamic/json?url="
                "https://example.invalid/coverage.json",
                subject = "site address"
            ),
            id = "parity-coverage-badge"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"docs\.svg[^\n]*\]\(\S+?\)",
                replacement = "docs.svg)![Docs](https://example.invalid/)",
                subject     = "site address"
            ),
            id = "parity-docs-badge"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r'Documentation = "\S+"',
                replacement = 'Documentation = "https://example.invalid/"',
                subject     = "site address"
            ),
            id = "parity-documentation-url"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/tasks/gha/summarize.py",
                pattern     = r'minijinja==\S+?"',
                replacement = 'minijinja==3.0.0"',
                subject     = "minijinja version"
            ),
            id = "parity-minijinja-pin"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r'target-version = "3\.14"',
                replacement = 'target-version = "3.13"',
                subject     = "Python version"
            ),
            id = "parity-prose-target"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/tasks/gha/summarize.py",
                pattern     = r'requires-python = ">=3\.14"',
                replacement = 'requires-python = ">=3.13"',
                subject     = "Python version"
            ),
            id = "parity-script-python"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/config.toml",
                pattern     = r'python(\s+)= "3\.14',
                replacement = r'python\1= "3.15',
                subject     = "Python version"
            ),
            id = "parity-mise-python"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "docs/package.json",
                pattern     = r'"vitest"(\s+): "[^"]+"',
                replacement = r'"vitest"\1: "0.0.0"',
                subject     = "vitest version"
            ),
            id = "parity-coverage-provider"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/config.toml",
                pattern     = r'node(\s+)= "\d+',
                replacement = r'node\1= "1',
                subject     = "Node major version"
            ),
            id = "parity-node-types"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r'required-version(\s+)= "==[^"]+"',
                replacement = r'required-version\1= "==0.0.0"',
                subject     = "uv version"
            ),
            id = "parity-uv-version"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/config.toml",
                pattern     = r'python(\s+)= "[^"]+"',
                replacement = r'python\1= "latest"',
                subject     = "Python version"
            ),
            id = "parity-mise-python-unparsed"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/workflows/site.yml",
                pattern     = r"actions/checkout@\w+",
                replacement = "actions/checkout@"
                "0000000000000000000000000000000000000000",
                subject = "actions/checkout pin"
            ),
            id = "parity-action-pin"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "docs/package.json",
                pattern     = r'"@fontsource/young-serif"',
                replacement = '"@fontsource/young-serif-display"',
                subject     = "title face package"
            ),
            id = "parity-face-package"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "docs/.vitepress/lib/shared/drawing/paint.ts",
                pattern     = r"(trace\s+: outline\('trace', )2\.5",
                replacement = r"\g<1>3",
                subject     = "trace width"
            ),
            id = "parity-trace-width"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "docs/.vitepress/lib/shared/drawing/schemas.ts",
                pattern     = r"(\n  width\s+: )960",
                replacement = r"\g<1>720",
                subject     = "plate width"
            ),
            id = "parity-plate-width"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/workflows/site.yml",
                pattern     = r"ubuntu-26\.04",
                replacement = "ubuntu-24.04",
                subject     = "runner image"
            ),
            id = "parity-runner-image"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"color=5069ad",
                replacement = "color=7c91c4",
                subject     = "coverage badge color"
            ),
            id = "parity-badge-color-coverage"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"Docs-5069ad",
                replacement = "Docs-7c91c4",
                subject     = "docs badge color"
            ),
            id = "parity-badge-color-docs"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"3\.14\+-5069ad",
                replacement = "3.14+-7c91c4",
                subject     = "python badge color"
            ),
            id = "parity-badge-color-python"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"version         : \S+",
                replacement = "version         : 0.0.0",
                subject     = "version"
            ),
            id = "parity-citation-version"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"repository-code : \S+",
                replacement = "repository-code : https://example.invalid/",
                subject     = "repository address"
            ),
            id = "parity-citation-repository"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r'readme(\s+)= "[^"]+"',
                replacement = r'readme\1= "LICENSE.md"',
                subject     = "Python version"
            ),
            id = "parity-readme-named"
        )
    ]
)
def test_drift_makes_the_pair_it_names_differ(altered: Altered, audited: Copy):
    """
    Asserts that altering one file a pair reads makes the pair whose subject
    the case names differ.
    """
    assert altered.subject in altered.differing(audited)


@mark.parametrize(
    "altered",
    [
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
                message     = "docs/package.json pins no exact version for culori",
                path        = "docs/package.json",
                pattern     = r'"culori"(\s+): "',
                replacement = r'"culori"\1: "^'
            ),
            id = "parity-site-range"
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
        )
    ]
)
def test_drift_fails_its_check(altered: Altered, audited: Copy):
    """
    Asserts that each case's edit makes the check it names report the
    message it expects.
    """
    assert altered.message in altered.reported(audited)


def test_a_pattern_matching_nothing_reads_as_its_message():
    """
    Asserts that a pattern matching nothing reads back the message it was
    given, so the pair it fills reports what is missing.
    """
    assert ParityCheck.extract(
        message = "carries no badge line",
        pattern = r"(\d+)",
        text    = "no digits"
    ) == "carries no badge line"


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/README.md",
                pattern     = r"python\.svg",
                replacement = "python.svg"
            ),
            id = "written-back"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"(?m)^(\*.*)$",
                replacement = r"\1 # the team"
            ),
            id = "codeowners-trailing-comment"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"(?m)^(\*.*)$",
                replacement = r"\1   "
            ),
            id = "codeowners-trailing-blanks"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/CODEOWNERS",
                pattern     = r"\Z",
                replacement = "*.md @someone\n"
            ),
            id = "codeowners-narrower-pattern"
        )
    ]
)
def test_an_edit_every_pair_reads_past_makes_none_differ(
    altered : Altered,
    audited : Copy
):
    """
    Asserts that an edit no pair reads makes no pair differ, whether it
    writes back what it matched or adds a trailing comment, trailing blanks,
    or a later pattern only opening on `*` beside the CODEOWNERS catch-all,
    whose owners alone the owner comparison reads, so a parity case passes
    only on the pair its own edit reaches.
    """
    assert altered.differing(audited) == set()


def test_the_parity_check_leaves_out_a_job_calling_a_reusable_workflow(audited: Copy):
    """
    Asserts that the runner comparison leaves out a job calling a reusable
    workflow, which names no runner image of its own.
    """
    assert "runner image" not in Altered.reusing(ParityCheck).differing(audited)
