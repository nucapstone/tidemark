"""
Holds the checks on the workflows, the composite action every CI row
installs its tools through, and the templates a gate job writes its summary
from, meaning `GateCheck`, `KitCheck`, `ManifestCheck`, `ProvisionCheck`,
`RowCheck`, `SummaryCheck`, and `TemplateCheck`. Each reads the files
through the audit's `Tree`, and `TemplateCheck` also reads the templates
through minijinja's loader. The module imports `Summary` from `task_io`,
which the editable install puts on the path, and minijinja from the dev
group, so it imports only inside a checkout.
"""

from collections     import defaultdict
from collections.abc import Iterator
from itertools       import chain
from minijinja       import Environment, load_from_path
from more_itertools  import partition
from operator        import attrgetter
from pathlib         import Path
from re              import findall, search
from task_io         import Summary
from yaml            import AnchorToken, scan as tokens

from tidemark.tooling.repo.checks  import Check
from tidemark.tooling.repo.schemas import Finding


class GateCheck(Check):
    """
    Every workflow ends on a gate job that waits for every other job in it,
    and each gate job's name is the status check the main-branch ruleset
    requires. A workflow a pull request triggers runs nothing on a draft and
    runs once more when the draft is marked ready.

    A job its `if` skips reports `Success` and blocks no merge,
    even as a required check, so every job of such a workflow takes
    `!github.event.pull_request.draft` as its `if`, and the gate
    takes `always()` before it so a failed job still fails the gate. A
    `workflow_dispatch` run carries no pull request, whose missing property
    reads as an empty string, so every job runs there. `ready_for_review` is
    not among the trigger's default types, so the workflow lists it beside
    them, and `.claude/docs/ci.md` cites GitHub for each.

    A run joining a concurrency group cancels the group's pending run, and
    its in-progress run too under `cancel-in-progress`, so a run a draft's
    last push starts could cancel the run marking it ready starts. The group
    key of such a workflow therefore ends on the draft state, keeping the
    two runs in separate groups. A string `concurrency` is the group key.
    """

    def drafted(self) -> Iterator[Finding]:
        """
        Names each workflow a pull request triggers whose types leave out
        `ready_for_review`, whose concurrency group a draft run shares with
        a ready one, and each of its jobs whose `if` is not the draft guard.
        """
        draft  = "!github.event.pull_request.draft"
        guards = {"gate": f"always() && {draft}"}

        for path, jobs in self.tree.jobs.items():
            if "pull_request" not in (triggers := self.tree.triggers(path)):
                continue

            state       = "-${{ github.event.pull_request.draft }}"
            concurrency = self.tree.parsed(path).get("concurrency", state)
            if not str(
                concurrency.get("group") if isinstance(concurrency, dict)
                else concurrency
            ).endswith(state):
                yield Finding(
                    file    = path,
                    message = "the concurrency group leaves out the draft state, "
                    "so a draft run can cancel the run on a ready pull request"
                )

            types = (triggers["pull_request"] or {}).get("types", [])
            if "ready_for_review" not in types:
                yield Finding(
                    file    = path,
                    message = "the pull_request trigger leaves out ready_for_review, "
                    "so marking a draft ready runs nothing"
                )

            yield from self.listed(
                {
                    name
                    for name, job in jobs.items()
                    if job.expression != guards.get(name, draft)
                },
                "jobs set an if other than the draft guard",
                path
            )

    def scan(self) -> Iterator[Finding]:
        """
        Names each of these:

        - A workflow that ends on no gate job
        - A gate job that sets no name, or does not wait for every other job
          in its workflow
        - A status check the main-branch ruleset requires that no gate job is
          named for, and a gate job the ruleset does not require
        - Each finding `drafted` makes
        """
        main     = self.tree.parsed(".github/settings.toml")["rulesets"]["main"]
        required = {
            check["context"]
            for rule in main["rules"]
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
            "the main ruleset requires checks that match no gate job's name"
        )
        yield from self.listed(
            gates - required,
            "gate job names that the main ruleset does not require as checks"
        )
        yield from self.drafted()


class KitCheck(Check):
    """
    The tool subsets the workflows install are the subsets a `🌊 Warm` job
    saves.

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
        jobs             = [*flow.values() for flow in self.tree.jobs.values()]
        installed, saved = (
            {*job.tools for job in group}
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
            if step.get("uses") == f"$/{action.parent}":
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
    same checks however the rows are split across workflows. A change to any
    input of the Lockfile row alone must start CI.
    """

    def lock_inputs(self) -> Iterator[Finding]:
        """
        Names each input of `lock:check` the pull request filter leaves out.
        The last matching pattern decides whether a path starts CI. This
        matters for the site tests, whose manifest must start CI even though
        the other files beside it start only the site workflow.
        """
        ci       = Path(".github/workflows/ci.yml")
        triggers = self.tree.triggers(ci)
        request  = triggers.get("pull_request") or {}
        patterns = request.get("paths", ["**"])
        ignored  = request.get("paths-ignore", [])

        def watched(path: Path) -> bool:

            if "pull_request" not in triggers:
                return False
            if any(path.full_match(pattern) for pattern in ignored):
                return False
            for pattern in reversed(patterns):
                if path.full_match(pattern.removeprefix("!")):
                    return not pattern.startswith("!")
            return False

        inputs = {
            ".mise/config.toml",
            ".mise/mise.lock",
            "docs/bun.lock",
            "docs/kit/package.json",
            "docs/package.json",
            "docs/public/mise",
            "pyproject.toml",
            "tests/site/package.json",
            "uv.lock",
            *(script.as_posix() for script in self.tree.standalone),
            *(f"{script}.lock" for script in self.tree.standalone)
        }
        yield from self.listed(
            {name for name in inputs if not watched(Path(name))},
            "the pull request filter omits lock:check inputs",
            ci
        )

    def scan(self) -> Iterator[Finding]:
        """
        Names each task a pull-request row runs that `repo:verify` does not
        depend on, and each task `repo:verify` depends on that no row runs,
        reading the rows of every job that carries a matrix. Also checks
        that CI watches the Lockfile row's inputs.
        """
        ran = {
            task
            for path, jobs in self.tree.jobs.items()
            if "pull_request" in self.tree.triggers(path)
            for job in jobs.values()
            for task in job.tasks
        }
        swept = set(self.tree.tasks["repo:verify"].depends)

        yield from self.listed(
            ran - swept,
            "a row runs tasks repo:verify does not depend on"
        )
        yield from self.listed(swept - ran, "repo:verify depends on tasks no row runs")
        yield from self.lock_inputs()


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


class TemplateCheck(Check):
    """
    Every summary template under `.mise/tasks/gha/` other than `base.md.j2`
    is named for a workflow under `.github/workflows/`, and every word a
    template names through a closed set, as `Cut.CREATED`, is one that set
    declares.

    A gate job fills in only the template named for its workflow's file, so
    a template no workflow is named for is never read. A word its set lacks
    reads as undefined, as does an output a failed job never wrote, so the
    two compare equal and the summary of a failed cut would name that word's
    path. The words come from minijinja's static analysis of each template,
    which lists every attribute the template looks up on a variable it does
    not set itself.
    """

    @property
    def templates(self) -> list[Path]:
        """
        Finds every Jinja template under the folder `Summary` names.
        """
        return sorted(Summary.folder.glob("*.j2"))

    def scan(self) -> Iterator[Finding]:
        """
        Names each template no workflow is named for, then each word a
        template names through a closed set that the set does not declare.
        """
        yield from chain(self.unread(), self.undeclared())

    def undeclared(self) -> Iterator[Finding]:
        """
        Names, for each template, every word it names through a closed set
        that the set does not declare.
        """
        reader = Environment(loader=load_from_path(Summary.folder))
        words  = Summary.words()

        for path in self.templates:
            yield from self.listed(
                {
                    f"{closed}.{word}"
                    for closed, word, *_ in (
                        name.split(".")
                        for name in reader.undeclared_variables_in_template(
                            path.name,
                            nested = True
                        )
                        if "." in name
                    )
                    if closed in words and word not in words[closed]
                },
                "the template names words its closed sets do not declare",
                path
            )

    def unread(self) -> Iterator[Finding]:
        """
        Names each template other than `base.md.j2` that no workflow is
        named for, which no gate job fills in.
        """
        owned = {Summary.base, *(Summary(path).own for path in self.tree.workflows)}

        for path in self.templates:
            if path.name not in owned:
                yield Finding(
                    file    = path,
                    message = "the template is named for no workflow under "
                    ".github/workflows/, so no gate job fills it in"
                )
