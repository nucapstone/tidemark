"""
Pins that the parity check finds the pair each edit reaches differing,
running it over a scratch copy of the files it reads with one file altered,
that a pattern matching nothing reads as the message it was given, that the
owner comparison reads the catch-all's owners alone, and that the runner
comparison leaves out a job calling a reusable workflow.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.tooling.repo.pins import ParityCheck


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
                pattern     = r'"vitest"(\s*): "\d[^"]*"',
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
                check   = ParityCheck,
                path    = "docs/package.json",
                pattern = (
                    r'"@fontsource/young-serif"(\s*: "[^"]+",[\s\S]*?)'
                    r'"@fontsource/young-serif"'
                ),
                replacement = (
                    r'"@fontsource/young-serif-display"\1'
                    r'"@fontsource/young-serif-display"'
                ),
                subject = "title face package"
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
                pattern     = r"licenses/ODbL\.txt",
                replacement = "licenses/LICENSE.txt",
                subject     = "license file"
            ),
            id = "parity-license-file-missing"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r"MIT AND OFL-1\.1",
                replacement = "MIT",
                subject     = "license"
            ),
            id = "license-expression"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "pyproject.toml",
                pattern     = r'"LICENSE\.md"',
                replacement = '"NOTICE.md"',
                subject     = "license file"
            ),
            id = "license-files-undeclared"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "CITATION.cff",
                pattern     = r"license : ODbL-1\.0",
                replacement = "license : GPL-3.0",
                subject     = "license"
            ),
            id = "citation-reference-license"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r"Copyright 2017 The Literata",
                replacement = "Copyright 2018 The Literata",
                subject     = "font copyright"
            ),
            id = "font-copyright-drift"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "src/tidemark/site/identity/fonts/literata/OFL.txt",
                pattern     = r"\(https://github.com/googlefonts/literata\)",
                replacement = 'with Reserved Font Name "Literata"',
                subject     = "Reserved Font Name"
            ),
            id = "font-reserved-name"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'family    = "Young Serif"',
                replacement = 'family    = "Serif"',
                subject     = "bundled package license"
            ),
            id = "web-font-family-unlisted"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'packages   = \["katex"\]',
                replacement = 'packages   = ["ghost"]',
                subject     = "bundled package license"
            ),
            id = "bundled-package-unlisted"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r"Copyright \(c\) 2013-2020 Khan Academy",
                replacement = "Copyright (c) 2013 Khan Academy",
                subject     = "bundled package license"
            ),
            id = "bundled-copyright-drift"
        ),
        param(
            Altered(
                check       = ParityCheck,
                path        = "docs/.vitepress/lib/rendered/bundled.json",
                pattern     = r'"license"(\s*): "ISC"',
                replacement = r'"license"\1: "GPL-3.0"',
                subject     = "bundled package license"
            ),
            id = "bundled-license-drift"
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
                check   = ParityCheck,
                message = "no license or source: src/tidemark/tooling/cli/__init__.py",
                path    = "src/tidemark/site/citations/tables/licenses.toml",
                pattern = r'"src/tidemark/\*\*/\*\.py"',
                replacement = '"src/none"'
            ),
            id = "wheel-file-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no license or source: docs/public/favicon.svg",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"docs/public/favicon\.svg"',
                replacement = '"docs/public/none.svg"'
            ),
            id = "site-file-uncovered"
        ),
        param(
            Altered(
                check   = ParityCheck,
                message = "no license or source: docs/.vitepress/lib/data/land.json",
                path    = "src/tidemark/site/citations/tables/licenses.toml",
                pattern = r'"docs/\.vitepress/lib/data/land\.json"',
                replacement = '"docs/none.json"'
            ),
            id = "site-data-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "docs/.vitepress/lib/shared/drawing/schemas.ts",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"docs/\.vitepress/lib/shared/\*\*/\*\.ts"',
                replacement = '"docs/none.ts"'
            ),
            id = "site-library-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "docs/.vitepress/theme/tailwind/paint.css",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"docs/\.vitepress/theme/\*\*/\*\.css"',
                replacement = '"docs/none.css"'
            ),
            id = "site-theme-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no license or source: docs/kit/package.json",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"docs/kit/\*\*/\*\.json"',
                replacement = '"docs/none.json"'
            ),
            id = "site-kit-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "packages no bundle carries: ghost",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'embedded   = true\npackages   = \["culori"\]',
                replacement = 'embedded   = true\npackages   = ["culori", "ghost"]'
            ),
            id = "embedded-package-uncarried"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "outside their license's files: docs/pages/none.md",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'files      = \["docs/public/mise"\]',
                replacement = 'files      = ["docs/pages/none.md"]'
            ),
            id = "holder-file-unshipped"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "outside their license's files: docs/public/mise",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"docs/public/mise",\n',
                replacement = ""
            ),
            id = "holder-file-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "docs/pages/figures/network_map.svg under ngs2026",
                path        = "docs/pages/figures/network_map.svg",
                pattern     = r'data-cites="',
                replacement = 'data-cites="ngs2026 '
            ),
            id = "drawing-cited-source-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no bundle carries: none",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'packages   = \["katex"\]',
                replacement = 'packages   = ["katex", "none"]'
            ),
            id = "package-no-bundle-carries"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no license or source: coops.tar.zst",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"coops-predictions\.tar\.zst", "coops\.tar\.zst", ',
                replacement = '"coops-predictions.tar.zst", '
            ),
            id = "asset-uncovered"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no release carries: none.tar.zst",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r'"coops\.tar\.zst", ',
                replacement = '"none.tar.zst", "coops.tar.zst", '
            ),
            id = "asset-no-release-carries"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no source declares: ryan2009",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r"(?s)\[sources\.ryan2009(\].*?)ryan2009\.seal\]",
                replacement = r"[sources.ryan2010\1ryan2010.seal]"
            ),
            id = "data-product-undeclared"
        ),
        param(
            Altered(
                check       = ParityCheck,
                message     = "no entry cites: ryan2010",
                path        = "src/tidemark/site/citations/tables/licenses.toml",
                pattern     = r"(?s)\[sources\.ryan2009(\].*?)ryan2009\.seal\]",
                replacement = r"[sources.ryan2010\1ryan2010.seal]"
            ),
            id = "source-uncited"
        )
    ]
)
def test_a_file_or_an_asset_the_declaration_leaves_out_is_named(
    altered : Altered,
    audited : Copy
):
    """
    Asserts that the check names a file or a release asset under no entry
    of `licenses.toml`, an asset no release carries, a package no bundle
    carries, a drawing the files of a source it cites leave out, a data
    product no source declares, and a source no entry cites.
    """
    assert altered.message in altered.reported(audited)


@mark.parametrize(
    ("pattern", "replacement"),
    [
        param(r"badges/docs\.svg", "badges/missing.svg", id="markdown"),
        param(r"main/docs/assets/reel\.gif", "other/docs/assets/reel.gif", id="branch"),
        param(r"seals/dark\.svg", "seals/missing.svg", id="srcset"),
        param(
            r'https://[^"]+/docs/assets/identity/title\.svg',
            "../docs/assets/identity/title.svg",
            id = "relative"
        )
    ]
)
def test_the_readme_names_a_raw_address_for_each_image_in_the_checkout(
    audited     : Copy,
    pattern     : str,
    replacement : str
):
    """
    Asserts that the audit names a relative image, one on another branch,
    and a missing image in a Markdown badge or an HTML source.
    """
    audited.drift(".github/README.md", pattern, replacement)
    assert replacement in audited.scanned(ParityCheck)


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
    Asserts that an edit no pair reads makes no pair differ, whether it adds
    a trailing comment, trailing blanks, or a later pattern only opening
    on `*` beside the CODEOWNERS catch-all, whose owners alone the owner
    comparison reads, so a parity case passes only on the pair its own edit
    reaches.
    """
    assert altered.differing(audited) == set()


def test_the_parity_check_leaves_out_a_job_calling_a_reusable_workflow(audited: Copy):
    """
    Asserts that the runner comparison leaves out a job calling a reusable
    workflow, which names no runner image of its own.
    """
    assert "runner image" not in Altered.reusing(ParityCheck).differing(audited)
