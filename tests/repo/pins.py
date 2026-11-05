"""
Pins that the parity check finds the pair each edit reaches differing,
running it over a scratch copy of the files it reads with one file altered,
that a pattern matching nothing reads as the message it was given, that the
owner comparison reads the catch-all's owners alone, and that the runner
comparison leaves out a job calling a reusable workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.pins import ParityCheck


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
                pattern     = r'target-version = "[^"]+"',
                replacement = 'target-version = "3.0"',
                subject     = "Python version"
            ),
            id = "parity-prose-target"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/tasks/gha/summarize.py",
                pattern     = r'requires-python = ">=[^"]+"',
                replacement = 'requires-python = ">=3.0"',
                subject     = "Python version"
            ),
            id = "parity-script-python"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".mise/config.toml",
                pattern     = r'python(\s+)= "[^"]+"',
                replacement = r'python\1= "3.0.0"',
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
                path        = ".github/workflows/pages.yml",
                pattern     = r"ubuntu-26\.04",
                replacement = "ubuntu-24.04",
                subject     = "runner image"
            ),
            id = "parity-runner-image-alone"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/workflows/ci.yml",
                pattern     = r"'shipyard'",
                replacement = "'self-hosted'",
                subject     = "runner expression"
            ),
            id = "parity-runner-expression-label"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/workflows/site.yml",
                pattern     = r"vars\.SHIPYARD",
                replacement = "vars.RUNNER",
                subject     = "runner expression"
            ),
            id = "parity-runner-expression-variable"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = ".github/workflows/pages.yml",
                pattern     = r"\$\{\{ vars\.SHIPYARD[^}]+\}\}",
                replacement = "ubuntu-26.04",
                subject     = "runner expression"
            ),
            id = "parity-runner-expression-missing"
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
                pattern     = r"(\d+\.\d+)\+-5069ad",
                replacement = r"\1+-7c91c4",
                subject     = "python badge color"
            ),
            id = "parity-badge-color-python"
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
                pattern     = r"swot/ODbL\.txt",
                replacement = "swot/LICENSE.txt",
                subject     = "license file"
            ),
            id = "parity-license-file-missing"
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
