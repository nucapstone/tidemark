# Before a Change Lands

A reader who reruns ***Tidemark*** should reach the same answer, and a reader who does not rerun it should still be able to see why the answer holds. This page covers what a change has to pass before it reaches `main` and what those checks guarantee about the numbers and the tables published here, whereas [From a Fresh Clone](clone.md) covers getting a machine to the point where it can run any of them.

## One Gate per Change

Nothing reaches `main` except through a pull request, and a pull request merges only once a single check named `⚓ All Clear` has passed. That check is a job that waits for every other job in its run and reports their verdicts together, so a green mark means each concern passed rather than that the last one did.

Each concern takes a row of its own instead of being folded into a broader one, so a failure names which one broke and not merely that something did. The rows cover:

- The lockfiles, which hold every pinned tool and package to what a manifest declares
- The repository's own declarations, which the section below covers
- The Python source, meaning the formatter, the linter, and the suite under coverage
- The site, meaning the build, the linter, the type check, the suite under coverage, the unused-code sweep, the link check, and a read of the built pages confirming every drawing takes its colors from the site's own stylesheet in both color schemes

## The Declarations Agree

Most of what a repository states about itself sits in more than one file, and a statement that drifts in one of them is an error the whole suite still runs green over. One row exists for that alone, and it reads each declaration against the others rather than against a description written by hand.

- The version, the authors, the license, and the address in `CITATION.cff` are held against the same fields in `pyproject.toml`
- The title and the copyright line of `LICENSE.md` are held against the license and the authors declared there
- Each pinned tool is held against the lockfile entry recording where it came from
- An action pinned in one workflow is held against the commit another workflow names for it
- The runner image one job names is held against every other job's
- The label registry is held against the release-notes categories in both directions, so a label that files a pull request under a section of the notes cannot go missing from the registry that creates it
- Every label's color, each hex in the logo, the title, and the favicon, and the color of each README badge are held against the palette the package declares, so a hex copied into one of them cannot drift from it
- A table on this site written from one of the package's own declarations is held against that declaration, so a page cannot describe a field the declaration no longer holds

Each of those reads a file the repository already keeps rather than a copy of it, so a row that fails names the two places that disagree and the values they hold. Where a file is malformed rather than merely out of step, the check names the key and what it expected there and carries on, which keeps one bad line from hiding every other disagreement behind it.

## Published Rather Than Claimed

The Python suite and the site's suite each run under coverage on every pull request that touches what they read, and each fails below **95%**. The figure this site shows pools both, counting the statements and branches the two suites ran against every one they could have, and it is the one the last workflow run on `main` measured rather than a number written into a page, in that the workflow run writes it out and the badge reads it from there. Every workflow run that measures a suite attaches that suite's HTML report of the lines it ran and missed, which stays inside the workflow run rather than reaching this site, since the report prints the source it measures and the repository is private. The summary of each deployed `🌊 Pages` workflow run then sets out how the pooled total moved across the most recent merges.

Nothing a fetch downloads is committed, as [From a Fresh Clone](clone.md) sets out, and the two tables the package ships, the station catalog and the pass schedule, rebuild through `mise run data:catalog` and `mise run data:schedule`.
