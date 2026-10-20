# Before a Change Lands

A reader who reruns ***Tidemark*** should reach the same answer, and a reader who does not rerun it should still be able to see why the answer holds. This page covers what a change has to pass before it reaches `main`, and what those checks guarantee about the numbers and the tables published here, whereas [From a Fresh Clone](clone.md) covers getting a machine to the point where it can run any of them.

## One Gate per Change

Nothing reaches `main` except through a pull request, and a pull request merges only once a single check named `⚓ All Clear` has passed. That check is a job that waits for every other job in its run and reports their verdicts together, so a green mark means each concern passed, rather than that the last one did.

Each concern takes a row of its own, so a failure names which one broke. The rows cover:

- The lockfiles, which hold every pinned tool and package to what a manifest declares and pin no package at a version a published security advisory names
- The repository's own declarations, which the section below covers
- The Python source, meaning the formatter, the linter, and the suite under coverage
- The workflows and the shared action that installs their tools, which [zizmor](https://docs.zizmor.sh/) audits for the security faults a workflow can carry, such as a checkout that leaves the job's token for the steps after it to read
- The site, meaning the build, the linters, the type check, the suite under coverage, the unused-code sweep, the link check, a size budget on its scripts and stylesheets, a comparison of every page with the site its base builds, and a read of the built pages confirming every drawing takes its colors from the site's own stylesheet in both color schemes and the utilities, the drawings, and the styles a page sets take their spacing, strokes, type sizes, timing, and colors from declared values

## The Declarations Agree

Most of what a repository states about itself sits in more than one file, and a statement that drifts in one of them is an error the whole suite still runs green over. One row exists for that alone, and it reads each declaration against the others, rather than against a description written by hand.

- The authors, the license, and the address in `CITATION.cff` are held against the same fields in `pyproject.toml`
- The owners `.github/CODEOWNERS` assigns every path to are held against the GitHub login `CITATION.cff` gives each author, in the citation's order
- The title and the copyright line of `LICENSE.md` are held against the license and the authors declared there
- Each pinned tool is held against the lockfile entry recording where it came from
- An action pinned in one workflow is held against the commit another workflow names for it
- The runner image one job names is held against every other job's
- The label registry is held against the release-notes categories in both directions, so a label that files a pull request under a section of the notes cannot go missing from the registry that creates it
- Every label's color, each hex in the logo, the title, and the favicon, and the color of each README badge are held against the palette the package declares, so a hex copied into one of them cannot drift from it
- A table on this site written from one of the package's own declarations is held against that declaration, so a page cannot describe a field the declaration no longer holds

A check that fails names the two files that disagree and the values each holds, and where a file is malformed, rather than out of step, it names the key and what it expected there, and carries on, so one bad line hides no other disagreement.

## Published Rather Than Claimed

The Python suite and the site's suite each run under coverage on every pull request that touches what they read, and each fails below **95%**. The figure this site shows pools both, counting the statements and branches the two suites ran against every one they could have, and the last workflow run on `main` writes it out for the badge to read, rather than a page stating it. Every workflow run that measures a suite attaches that suite's HTML report of the lines it ran and missed to the run itself, since the report prints the source it measures and the repository is private, and the summary of each deployed `🌊 Pages` run sets out how the pooled total moved across the most recent merges.
