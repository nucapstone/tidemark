"""
Pins that every advisory in `advice.toml` carries no mark or word
`writing-style.md` rules out, names every path and flag in backticks, and
cites only `.claude/docs/` and `.claude/rules/` files that exist, and that
each one is reachable, meaning some payload produces it.

The reachability cases catch a rule that has stopped firing while every
other test stays green, which is the one way a change to the path rules or
the routing table goes unnoticed.
"""

from common.hooks import Payload, Project, ROOT, assistant
from pathlib      import Path
from pytest       import mark, param
from re           import search, sub

from hooks.protocol              import Advice
from tidemark.tooling.repo.lines import Line

ABOVE = {
    "class"   : "docs/class/cadence.md",
    "unfiled" : "docs/unfiled/gauge-catalog.md"
}
DENIALS = {
    "enter-worktree" : Payload.tool_call("EnterWorktree", {}),
    "issue"          : Payload.bash("gh issue create --title x --body y", ROOT),
    "notebook"       : Payload.edit(ROOT / "draft.ipynb"),
    "pathspec"       : Payload.bash("git checkout main -- README.md", ROOT),
    "push"           : Payload.bash("git push --force", ROOT),
    "remove"         : Payload.bash("rm notes.txt", ROOT),
    "shallow"        : Payload.bash("git fetch --depth=1", ROOT),
    "spec"           : Payload.bash(
        "gh issue create --title x --body-file absent.md",
        ROOT
    ),
    "stash"          : Payload.bash("git stash pop", ROOT)
}
REPOSITORY = {
    "commit"       : Payload.bash("git commit -m x", ROOT),
    "config"       : Payload.edit(ROOT / "pyproject.toml"),
    "form"         : Payload.bash("git commit -m x", ROOT),
    "hooks"        : Payload.edit(ROOT / ".claude/settings.json"),
    "instructions" : Payload.edit(ROOT / ".claude/CLAUDE.md"),
    "merge"        : Payload.bash("git merge origin/main", ROOT),
    "pr"           : Payload.bash("gh pr edit 55 --body-file body.md", ROOT),
    "published"    : Payload.edit(ROOT / "docs/pages/index.md"),
    "python"       : Payload.edit(ROOT / "src/tidemark/sources/storage/store.py"),
    "session"      : Payload.session(),
    "skill"        : Payload.skill("build"),
    "tasks"        : Payload.edit(ROOT / ".mise/tasks/py/test"),
    "typescript"   : Payload.edit(ROOT / "docs/.vitepress/config.ts"),
    "workflows"    : Payload.edit(ROOT / ".github/workflows/ci.yml")
}
HANDOFF = [
    "handoff", "handoff-50", "handoff-60",
    "handoff-clear", "handoff-compact", "handoff-lost"
]
TOKENS = r"\S/\S|\.(json|md|py|toml|ya?ml)\b|(?<![\w-])--?[A-Za-z]"


def entries() -> list:
    """
    Lists one test parameter per advisory, naming its table and its key.
    """
    return [
        param(table, key, id=f"{table}.{key}")
        for table in ("context", "deny")
        for key in getattr(Advice.declared(), table)
    ]


def handing(key: str, project: Project) -> Payload:
    """
    Builds the payload that reaches the handoff advisory `key`, posing in
    `project` the transcript or the handoff file it reads.
    """
    match key:
        case "handoff": return project.typed()
        case "handoff-50" | "handoff-60":
            project.logged("own.jsonl", assistant(int(key[-2:]) * 10_000))

            return Payload.prompt(transcript_path=str(project.transcript))

    if key != "handoff-lost":
        project.handed("tidemark", "2000-01-01T00:00:00Z")

    return project.started("compact" if key == "handoff-compact" else "clear")


def test_every_advisory_and_denial_has_a_reachability_case():
    """
    Pins that the cases below cover every key the table declares, so a new
    advisory cannot land without a payload proving something produces it.
    """
    covered = set(REPOSITORY) | set(ABOVE) | set(DENIALS) | set(HANDOFF) | {
        "disk", "entry", "links", "skipped"
    }
    assert covered == set(Advice.declared().context) | set(Advice.declared().deny)


def test_every_docs_path_an_advisory_cites_exists():
    """
    Pins that every instruction file an advisory points a session at is a
    file the repository carries, so a renamed reference fails here rather
    than sending a session to a page that is gone.
    """
    cited = {
        span
        for table in ("context", "deny")
        for text in getattr(Advice.declared(), table).values()
        for span in text.split("`")[1::2]
        if span.startswith((".claude/docs/", ".claude/rules/")) and span.endswith(".md")
    }
    assert [path for path in sorted(cited) if not (ROOT / path).is_file()] == []


@mark.parametrize(("table", "key"), entries())
def test_advice_backticks_paths_and_flags(key: str, table: str):
    """
    Pins that no path, file name, or flag appears outside a backticked span,
    or outside the address of a link to the site.
    """
    assert search(
        TOKENS,
        sub(r"`[^`]*`|\(https://[^)]*\)", "", getattr(Advice.declared(), table)[key])
    ) is None


@mark.parametrize(("table", "key"), entries())
def test_advice_carries_no_banned_mark_or_word(key: str, table: str):
    """
    Pins that no advisory joins clauses with an em-dash or a semicolon and
    that none says a word `writing-style.md` rules out, read through the
    same rules the draft lint holds a PR body to. A word or a mark named as
    the thing a rule discusses sits in backticks and clears the check.
    """
    assert Line(text=getattr(Advice.declared(), table)[key]).outside_code.banned == []


@mark.parametrize(
    ("key", "payload"),
    [param(key, payload, id=key) for key, payload in sorted(REPOSITORY.items())]
)
def test_every_repository_advisory_is_reachable(key: str, payload: Payload):
    """
    Pins that a payload naming a place inside the checkout still produces
    that place's advisory.
    """
    assert key in payload.verdict().advice


def test_the_build_skill_names_a_step_for_the_commit():
    """
    Pins the step `Build.skipped` reads up to, so the advisory never reads a
    whole log as coming ahead of a commit it names nowhere.
    """
    assert "short name: Proceed → /commit" in (
        ROOT / ".claude/skills/build/SKILL.md"
    ).read_text(encoding="utf-8")


@mark.parametrize(("key", "relative"), sorted(ABOVE.items()))
def test_every_parent_level_advisory_is_reachable(
    key       : str,
    relative  : str,
    workspace : Path
):
    """
    Pins that a payload naming a place in the untracked trees beside a bare
    clone's worktrees still produces that place's advisory.
    """
    assert key in Payload.edit(workspace / relative).verdict().advice


@mark.parametrize("free", [0], ids=["no-free-space"], indirect=True)
@mark.usefixtures("workspace")
def test_the_disk_advisory_is_reachable():
    """
    Pins that a session starting on a volume with no free space still
    produces the advisory naming what to clear, the one advisory that reads
    the machine rather than a path or a tool call.
    """
    assert "disk" in Payload.session().verdict().advice


@mark.usefixtures("workspace")
def test_the_entry_advisory_is_reachable():
    """
    Pins that a session whose workspace carries no `.claude` still produces
    the advisory naming what puts one there, the one advisory no path rule
    and no tool call reaches.
    """
    assert "entry" in Payload.session().verdict().advice


def test_the_links_advisory_is_reachable(workspace: Path):
    """
    Pins that a line written to the decisions queue naming a number without
    its link still produces the advisory asking for the link.
    """
    written = workspace / ".cache" / "decisions" / "pending.md"
    payload = Payload.tool_call("Write", {"content": "#1", "file_path": str(written)})

    assert "links" in payload.verdict().advice


@mark.parametrize(
    ("key", "payload"),
    [param(key, payload, id=key) for key, payload in sorted(DENIALS.items())]
)
def test_every_denial_is_reachable(key: str, payload: Payload):
    """
    Pins that each forbidden operation is still denied, the failure a change
    to the parser or the path rules produces by making a denial unreachable
    while every other test stays green.
    """
    assert payload.verdict().deny == key


@mark.parametrize("key", HANDOFF)
def test_every_handoff_advisory_is_reachable(key: str, project: Project):
    """
    Pins that a payload naming a posed transcript or handoff file still
    produces each handoff advisory, the ones only a session's own files
    reach.
    """
    assert key in handing(key, project).verdict().advice


def test_the_skipped_advisory_is_reachable(building: Path):
    """
    Pins that a commit in a build with an open step still produces the
    advisory naming it.
    """
    assert "skipped" in Payload.bash("git commit -m x", building).verdict().advice


@mark.parametrize(
    "relative",
    [".claude/skills/commit/SKILL.md", ".github/CONTRIBUTING.md"]
)
def test_every_commit_type_and_scope_stands_in_the_guides(relative: str):
    """
    Pins that each type and each scope the form takes appears in backticks
    in `/commit` and in `CONTRIBUTING.md`, the two places a person reads
    them.
    """
    form = Advice.declared().form

    assert {*form.scopes, *form.types} <= set(
        (ROOT / relative).read_text(encoding="utf-8").split("`")[1::2]
    )


@mark.parametrize(
    ("relative", "opening"),
    [
        param(".claude/skills/commit/SKILL.md", "- Scopes are", id="commit"),
        param(".github/CONTRIBUTING.md", "| Scope |", id="contributing")
    ]
)
def test_each_guide_lists_no_scope_the_form_lacks(opening: str, relative: str):
    """
    Pins the other direction of the check above, that the scopes a guide
    names are exactly the ones the form takes, so dropping a scope from the
    form fails here.
    """
    line = next(
        text
        for text in (ROOT / relative).read_text(encoding="utf-8").splitlines()
        if text.startswith(opening)
    )

    assert {
        span for span in line.split("`")[1::2] if not search(r"[/.]", span)
    } == set(Advice.declared().form.scopes)


def test_the_typescript_advisory_reaches_the_site_suite():
    """
    Pins that an edit to a test under `tests/site/` still produces the
    TypeScript advisory.
    """
    payload = Payload.edit(ROOT / "tests/site/config/bundled.test.ts")

    assert "typescript" in payload.verdict().advice
