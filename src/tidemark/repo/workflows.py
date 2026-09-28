"""
Holds the checks on the workflows and the composite action every
CI row installs its tools through, meaning `GateCheck`, `KitCheck`,
`ManifestCheck`, `ProvisionCheck`, `RowCheck`, and `SummaryCheck`, each
reading the files through the audit's `Tree`.
"""

from collections     import defaultdict
from collections.abc import Iterator
from more_itertools  import partition
from operator        import attrgetter
from pathlib         import Path
from re              import findall, search
from yaml            import AnchorToken, scan as tokens

from tidemark.repo.checks  import Check
from tidemark.repo.schemas import Finding


class GateCheck(Check):
    """
    Every workflow ends on a gate job that waits for every other job in it,
    and each gate job's name is the status check the main-branch ruleset
    requires.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each of these:

        - A workflow that ends on no gate job
        - A gate job that sets no name, or does not wait for every other job
          in its workflow
        - A status check the main-branch ruleset requires that no gate job is
          named for, and a gate job the ruleset does not require
        """
        required = {
            check["context"]
            for rule in self.tree.parsed(".github/rulesets/main.json")["rules"]
            if rule["type"] == "required_status_checks"
            for check in rule["parameters"]["required_status_checks"]
        }
        flows    = self.tree.jobs
        closings = {
            path: jobs["gate"]
            for path, jobs in flows.items()
            if "gate" in jobs
        }
        gates = {closing.name for closing in closings.values() if closing.name}

        for path in flows:
            if path not in closings:
                yield Finding(file=path, message="the workflow ends on no gate job")

        for path, closing in closings.items():
            if not closing.name:
                yield Finding(
                    file    = path,
                    message = "the gate job sets no name, so the status check it "
                    "publishes cannot be matched against the ruleset"
                )

            if unwatched := flows[path].keys() - closing.needs - {"gate"}:
                yield Finding(
                    file    = path,
                    message = "the gate job does not wait for "
                    f"{self.serial(sorted(unwatched))}"
                )

        yield from self.listed(
            required - gates,
            "main.json requires checks that match no gate job's name"
        )
        yield from self.listed(
            gates - required,
            "gate job names that main.json does not require as checks"
        )


class KitCheck(Check):
    """
    The tool subsets the workflows install are the subsets a `🌊 Warm` job
    saves, so no job installs its tools afresh on every workflow run for
    want of a saved archive.

    A saving job is one that passes `save: 'true'` to the provisioning
    action, as the `🌊 Warm` jobs do. The mise action keys its archive by
    the subset it installed, so a subset no job saves is downloaded afresh
    on every workflow run, and a saved subset no job installs is never read.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names the subsets the workflows install that no saving job saves,
        and the subsets a saving job saves that no job installs.
        """
        jobs = [job for flow in self.tree.jobs.values() for job in flow.values()]
        installed, saved = (
            {tool for job in group for tool in job.tools}
            for group in partition(attrgetter("saves"), jobs)
        )

        yield from self.listed(
            installed - saved,
            "jobs install tool subsets no 🌊 Warm job saves"
        )
        yield from self.listed(
            saved - installed,
            "🌊 Warm saves tool subsets no job installs"
        )


class ManifestCheck(Check):
    """
    No composite action manifest carries a YAML anchor, which the runner's
    manifest parser rejects before any workflow step runs.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each anchor in each manifest at the line it opens on.
        """
        for path in self.tree.manifests:
            for token in tokens(self.tree.read(path)):
                if isinstance(token, AnchorToken):
                    yield Finding(
                        file    = path,
                        line    = token.start_mark.line + 1,
                        message = "the runner rejects a YAML anchor in an action "
                        f"manifest, so remove {token.value!r}"
                    )


class ProvisionCheck(Check):
    """
    No workflow passes the provisioning action an input its manifest does
    not declare, and the `🌊 Warm` push filter names every file a cache key
    is built from, so a change to one saves a fresh entry.

    GitHub runs an action that was passed an unknown input on its defaults
    and prints a warning alone, so a renamed input otherwise goes unnoticed.
    The keyed files are the ones the manifest passes to `hashFiles` beside
    the two mise files, which the mise action hashes into its own key.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each file passing the action undeclared inputs, and the keyed
        files the push filter leaves out.
        """
        action   = Path(".github/actions/provision/action.yml")
        declared = self.tree.parsed(action)["inputs"].keys()

        passed = defaultdict(set)
        for path, step in self.tree.workflow_steps:
            if step.get("uses") == f"./{action.parent}":
                passed[path].update(step.get("with", {}))

        for path, keys in passed.items():
            yield from self.listed(
                keys - declared,
                "passes the provisioning action undeclared inputs",
                path
            )

        warm  = Path(".github/workflows/warm.yml")
        keyed = {
            ".mise/config.toml",
            ".mise/mise.lock",
            *findall(r"hashFiles\('([^']+)'\)", self.tree.read(action))
        }
        yield from self.listed(
            keyed.difference(self.tree.triggers(warm)["push"]["paths"]),
            "the push filter omits files a cache key hashes",
            warm
        )


class RowCheck(Check):
    """
    The rows of every pull-request workflow run exactly the tasks
    `repo:verify` depends on, so the local sweep and a pull request run the
    same checks however the rows are split across workflows.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each task a pull-request row runs that `repo:verify` does not
        depend on, and each task `repo:verify` depends on that no row runs,
        reading the rows of every job that carries a matrix.
        """
        ran = {
            row["command"].removeprefix("mise run ")
            for path, jobs in self.tree.jobs.items()
            if "pull_request" in self.tree.triggers(path)
            for job in jobs.values()
            for row in job.matrix
        }
        swept = set(self.tree.tasks["repo:verify"].depends)

        yield from self.listed(
            ran - swept,
            "a row runs tasks repo:verify does not depend on"
        )
        yield from self.listed(swept - ran, "repo:verify depends on tasks no row runs")


class SummaryCheck(Check):
    """
    No job other than a gate, and no workflow step inside a composite
    action, writes to the workflow step summary, so a workflow run's summary
    page shows the gate's verdict and nothing else.

    A workflow step reaches that page either by naming the variable itself
    or by running the task that reads it, so both spellings are matched.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each job other than a gate, and each composite action, whose
        declaration names the workflow step summary.
        """
        writes  = r"GITHUB_STEP_SUMMARY|gha:summarize"
        writers = [
            (path, f"the {job} job")
            for path, jobs in self.tree.workflows.items()
            for job, spec in jobs.items()
            if job != "gate" and search(writes, str(spec))
        ] + [
            (path, "the action")
            for path in self.tree.manifests
            if search(writes, self.tree.read(path))
        ]

        for path, subject in writers:
            yield Finding(
                file    = path,
                message = f"{subject} writes to the workflow step summary, "
                "which adds a section beside the gate's verdict"
            )
