"""
Pins the verdict `hooks.bash` returns for each command shape, covering every
deny rule with the forms that must trip it and the look-alikes that must
not, the commit advisory, and the path rule a written file reaches.
"""

from common.hooks import Payload, ROOT, SCRATCH
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param

from hooks.paths    import Checkout
from hooks.protocol import Verdict

ADVISORIES = [
    param("git fetch --depth=1", SCRATCH, (), id="shallow-fetch-in-scratch-clone"),
    param(
        f"git -C {SCRATCH} fetch --depth=1",
        ROOT,
        (),
        id = "shallow-fetch-through-C-to-scratch"
    ),
    param("git fetch --unshallow origin", ROOT, (), id="unshallow"),
    param(
        "git checkout main -- README.md",
        SCRATCH,
        (),
        id = "pathspec-checkout-in-scratch-clone"
    ),
    param("git stash push -u -m wip-12", ROOT, (), id="stash-tagged-push"),
    param("git stash save wip-12", ROOT, (), id="stash-save-with-message"),
    param(
        "git stash push --message=wip-12",
        ROOT,
        (),
        id = "stash-push-with-a-joined-message"
    ),
    param(
        "git stash push -u -mwip-12",
        ROOT,
        (),
        id = "stash-push-with-stuck-message"
    ),
    param("git stash list", ROOT, (), id="stash-list"),
    param("git stash", SCRATCH, (), id="stash-in-scratch-clone"),
    param("cd && git stash", ROOT, (), id="stash-after-a-bare-cd-to-home"),
    param("git checkout -b 12/x origin/main", ROOT, (), id="checkout-new-branch"),
    param("git checkout main", ROOT, (), id="checkout-switch"),
    param("( cd /tmp && git stash )", ROOT, (), id="stash-inside-a-subshell-cd"),
    param(
        f"touch -r {SCRATCH}/old.ipynb notes.txt",
        ROOT,
        (),
        id = "touch-reading-a-notebook-for-its-time"
    ),
    param("git stash drop stash@{2}", ROOT, (), id="stash-drop-named"),
    param("git stash branch wip-12 stash@{2}", ROOT, (), id="stash-branch-named"),
    param("git stash -h", ROOT, (), id="stash-help"),
    param("git stash apply 1a2b3c4", ROOT, (), id="stash-apply-by-sha"),
    param(
        f"grep -n 'git push --force' {ROOT}/.claude/CLAUDE.md",
        ROOT,
        (),
        id = "grep-naming-a-force-push"
    ),
    param("echo git stash", ROOT, (), id="echo-naming-a-stash"),
    param(
        f"cat > {SCRATCH}/notes.md <<'EOF'\ngit stash\ngit push --force\nEOF",
        ROOT,
        (),
        id = "heredoc-to-cat-naming-denied-commands"
    ),
    param(
        "git commit -m \"$(cat <<'EOF'\nfix(cli): refine the push rule\n\n"
        '- Deny git push --force from any worktree\nEOF\n)"',
        ROOT,
        ("commit",),
        id = "commit-message-naming-a-force-push"
    ),
    param(
        "wc -l .claude/CLAUDE.md && ls .venv >/dev/null 2>&1",
        ROOT,
        (),
        id = "read-with-null-redirect"
    ),
    param(
        'grep -n "<ref> -- <pathspec>" .claude/CLAUDE.md',
        ROOT,
        (),
        id = "grep-with-angle-brackets"
    ),
    param(
        "python3 -c \"print(open('.claude/CLAUDE.md').read())\"",
        ROOT,
        (),
        id = "python-reading-a-file"
    ),
    param('echo "a -> b" .claude/CLAUDE.md', ROOT, (), id="echo-with-arrow"),
    param(
        f"cp analysis.ipynb {SCRATCH}/analysis.py",
        ROOT,
        (),
        id = "notebook-as-copy-source"
    ),
    param(
        f"jupyter nbconvert --to script {SCRATCH}/x.ipynb",
        ROOT,
        (),
        id = "notebook-converted"
    ),
    param("git commit -m x", ROOT, ("commit",), id="commit"),
    param(
        "git commit -m x && printf y > src/tidemark/x.py",
        ROOT,
        ("commit", "python"),
        id = "commit-beside-a-written-module"
    ),
    param(f"git -C {ROOT} commit -m x", ROOT, ("commit",), id="commit-through-C"),
    param("git merge origin/main", ROOT, ("merge",), id="merge-main"),
    param(
        "git merge --no-ff --no-commit origin/main",
        ROOT,
        ("merge",),
        id = "merge-main-held-for-the-sweep"
    ),
    param("git pull origin main", ROOT, ("merge",), id="pull-main"),
    param("git rebase main", ROOT, ("merge",), id="rebase-onto-main"),
    param("git merge --ff-only origin/main", ROOT, (), id="fast-forward-main"),
    param("git pull --ff-only origin main", ROOT, (), id="fast-forward-pull"),
    param("git merge 47/footnote-citations", ROOT, (), id="merge-another-branch"),
    param("git merge --continue", ROOT, (), id="continue-with-no-merge-open"),
    param("gh pr create --body-file body.md", ROOT, ("pr",), id="pr-create"),
    param("gh pr edit 55 --body-file body.md", ROOT, ("pr",), id="pr-edit"),
    param("mise run drafts:lint body.md", ROOT, ("pr",), id="draft-lint"),
    param("gh pr view 55", ROOT, (), id="pr-view"),
    param("gh issue edit 12 --add-assignee @me", ROOT, (), id="issue-assigned"),
    param("gh issue view 12 --json body", ROOT, (), id="issue-viewed"),
    param(
        "gh api -X PATCH repos/nucapstone/tidemark/issues/12 -F milestone=2",
        ROOT,
        (),
        id = "issue-milestone-patched"
    ),
    param("mise run py:test", ROOT, (), id="test-task"),
    param("ls", ROOT, (), id="ls"),
    param(
        "echo x >> .claude/CLAUDE.md",
        ROOT,
        ("instructions",),
        id = "instructions-appended"
    ),
    param(
        "sed -i '' 's/a/b/' .github/workflows/ci.yml",
        ROOT,
        ("workflows",),
        id = "workflow-edited-in-place"
    ),
    param(
        "printf x > src/tidemark/cache.py",
        ROOT,
        ("python",),
        id = "python-redirected"
    ),
    param(
        "printf x > .mise/tasks/repo/audit.py",
        ROOT,
        ("tasks",),
        id = "python-task-redirected"
    ),
    param(
        "python3 -c \"open('.claude/hooks/x.py', 'w')\"",
        ROOT,
        ("hooks",),
        id = "hook-opened-for-writing"
    ),
    param(
        f"tee README.md < {SCRATCH}/readme.md",
        ROOT,
        ("published",),
        id = "readme-teed"
    ),
    param(
        f"cp {SCRATCH}/pyproject.toml pyproject.toml",
        ROOT,
        ("config",),
        id = "config-copied"
    ),
    param(
        f"mv {SCRATCH}/ci.md ../.claude/docs/ci.md",
        ROOT / "src",
        ("instructions",),
        id = "instructions-written-through-a-relative-climb"
    ),
    param(
        f"cd {ROOT} && printf x > src/tidemark/x.py",
        ROOT,
        ("python",),
        id = "python-written-after-cd"
    ),
    param("echo x > ~/scratch.md", ROOT, (), id="home-scratch-written"),
    param(
        "python3 - <<'EOF'\nfrom pathlib import Path\n"
        "Path('.claude/CLAUDE.md').write_text('x')\nEOF",
        ROOT,
        ("instructions",),
        id = "python-heredoc-writing"
    ),
    param("echo rm", ROOT, (), id="echo-naming-rm"),
    param("grep -rn 'rm -rf' docs", ROOT, (), id="grep-for-rm"),
    param("rmate notes.txt", ROOT, (), id="rmate"),
    param("git rm notes.txt", ROOT, (), id="git-rm"),
    param("git clean -n", ROOT, (), id="git-clean-dry-run"),
    param("git clean --dry-run -d", ROOT, (), id="git-clean-long-dry-run"),
    param("find . -name '*.pyc'", ROOT, (), id="find-without-delete"),
    param("find . -exec grep rm {} +", ROOT, (), id="find-exec-naming-rm"),
    param(
        "mv notes.txt /tmp/tidemark-47-probe.abc123/",
        ROOT,
        (),
        id = "mv-into-scratch"
    ),
    param("cat <<'EOF'\nrm notes.txt\nEOF", ROOT, (), id="rm-in-a-heredoc-to-cat")
]
DENIALS = [
    param("git fetch --depth=1", ROOT, "shallow", id="shallow-fetch"),
    param(
        f"git -C {ROOT} fetch --depth=1",
        ROOT,
        "shallow",
        id = "shallow-fetch-through-C"
    ),
    param(
        f"cd {ROOT} && git fetch --depth 1",
        SCRATCH,
        "shallow",
        id = "shallow-fetch-after-cd"
    ),
    param("git pull --depth=1", ROOT, "shallow", id="shallow-pull"),
    param("git fetch --deepen=5", ROOT, "shallow", id="shallow-deepen"),
    param(
        "git fetch --shallow-since=2026-01-01",
        ROOT,
        "shallow",
        id = "shallow-since"
    ),
    param(
        "git checkout -f main -- README.md",
        ROOT,
        "pathspec",
        id = "pathspec-checkout-after-flag"
    ),
    param(
        "git checkout main -- README.md",
        ROOT,
        "pathspec",
        id = "pathspec-checkout"
    ),
    param(
        "git checkout main README.md",
        ROOT,
        "pathspec",
        id = "pathspec-without-separator"
    ),
    param(
        "git checkout HEAD~1 src/tidemark/cache.py",
        ROOT,
        "pathspec",
        id = "pathspec-from-ancestor"
    ),
    param("git push origin main", ROOT, "push", id="push-main"),
    param("git push origin HEAD:main", ROOT, "push", id="push-head-to-main"),
    param("git push --delete origin main", ROOT, "push", id="push-delete-main"),
    param("git push --force", ROOT, "push", id="push-force"),
    param("git push --all origin", ROOT, "push", id="push-all"),
    param("git push --mirror origin", ROOT, "push", id="push-mirror"),
    param("git push --branches origin", ROOT, "push", id="push-branches"),
    param("git push $'--force'", ROOT, "push", id="push-force-in-ansi-c-quotes"),
    param(
        "git 2>/dev/null push --force",
        ROOT,
        "push",
        id = "push-force-after-mid-redirect"
    ),
    param(
        "git push > log.txt --force origin main",
        ROOT,
        "push",
        id = "push-after-redirect-target"
    ),
    param(
        "git --attr-source HEAD push --force",
        ROOT,
        "push",
        id = "push-force-after-attr-source"
    ),
    param('"git" push --force', ROOT, "push", id="push-force-quoted-git"),
    param("git.exe push --force", ROOT, "push", id="push-force-through-git-exe"),
    param(
        "/usr/bin/env git push --force",
        ROOT,
        "push",
        id = "push-force-under-env-by-path"
    ),
    param(
        "/opt/homebrew/bin/mise x -- git push origin main",
        ROOT,
        "push",
        id = "push-main-through-mise-by-path"
    ),
    param(
        "/usr/local/bin/uv run git push --force",
        ROOT,
        "push",
        id = "push-force-through-uv-by-path"
    ),
    param(
        "/bin/bash -c 'git stash pop'",
        ROOT,
        "stash",
        id = "stash-pop-in-bash-by-path"
    ),
    param("git push --force", SCRATCH, "push", id="push-force-in-scratch-clone"),
    param(
        "git push origin HEAD:refs/heads/main",
        ROOT,
        "push",
        id = "push-full-main-ref"
    ),
    param(
        "git push --force-with-lease origin 12/x",
        ROOT,
        "push",
        id = "push-force-with-lease"
    ),
    param(
        "git push -fu origin 12/gauge-catalog",
        ROOT,
        "push",
        id = "push-force-in-cluster"
    ),
    param(
        "git push origin +12/gauge-catalog",
        ROOT,
        "push",
        id = "push-plus-refspec"
    ),
    param(
        f"git -C {ROOT} push --force origin 12/x",
        ROOT,
        "push",
        id = "push-force-through-C"
    ),
    param(
        "git -c push.default=current push origin main",
        ROOT,
        "push",
        id = "push-main-after-config"
    ),
    param("bash -c 'git push --force'", ROOT, "push", id="push-force-in-bash-c"),
    param(
        "mise x -- git push origin main",
        ROOT,
        "push",
        id = "push-main-through-mise-exec"
    ),
    param(
        "timeout 30 git push --force",
        ROOT,
        "push",
        id = "push-force-under-timeout"
    ),
    param("FOO=1 git push --force", ROOT, "push", id="push-force-after-assignment"),
    param(
        "gh issue create --title x --body y",
        ROOT,
        "issue",
        id = "issue-created-inline"
    ),
    param(
        "bash -c 'gh issue edit 12 --body y'",
        ROOT,
        "issue",
        id = "issue-edited-inline-inside-bash-c"
    ),
    param(
        "gh api -X PATCH repos/nucapstone/tidemark/issues/12 -f body=x",
        ROOT,
        "issue",
        id = "issue-body-through-the-api"
    ),
    param(
        "gh issue create --title x --body-file absent.md",
        SCRATCH,
        "spec",
        id = "issue-body-file-unreadable"
    ),
    param(
        "gh issue -R nucapstone/tidemark create --title x --body y",
        ROOT,
        "issue",
        id = "issue-created-behind-the-repo-option"
    ),
    param(
        "gh -R nucapstone/tidemark issue create --title x --body y",
        ROOT,
        "issue",
        id = "issue-created-behind-a-repo-option-before-issue"
    ),
    param(
        "gh issue create --title x --body-file /dev/stdin",
        ROOT,
        "issue",
        id = "issue-created-from-dev-stdin"
    ),
    param(
        "gh api -X PATCH https://api.github.com/repos/o/r/issues/12 -f body=x",
        ROOT,
        "issue",
        id = "issue-body-through-a-full-api-address"
    ),
    param("git stash", ROOT, "stash", id="stash-bare"),
    param(
        f"cd {SCRATCH} && git -C{ROOT} stash pop",
        ROOT,
        "stash",
        id = "stash-pop-through-a-glued-C"
    ),
    param("( cd /tmp ) && git stash", ROOT, "stash", id="stash-after-a-subshell-cd"),
    param(
        "pushd /tmp && popd && git stash",
        ROOT,
        "stash",
        id = "stash-after-a-pushd-and-popd"
    ),
    param("git checkout .", ROOT, "pathspec", id="pathspec-checkout-of-dot"),
    param(
        "git checkout -- .",
        ROOT,
        "pathspec",
        id = "pathspec-checkout-of-dot-after-separator"
    ),
    param("git stash pop", ROOT, "stash", id="stash-pop"),
    param("git stash clear", ROOT, "stash", id="stash-clear"),
    param("bash <<< 'git stash pop'", ROOT, "stash", id="stash-in-herestring"),
    param("git stash drop", ROOT, "stash", id="stash-drop-top"),
    param("git stash branch wip-12", ROOT, "stash", id="stash-branch-top"),
    param("git stash -u", ROOT, "stash", id="stash-untagged-push"),
    param("git stash push -u", ROOT, "stash", id="stash-push-without-message"),
    param("git stash save", ROOT, "stash", id="stash-save-without-message"),
    param(f"git -C {ROOT} stash", ROOT, "stash", id="stash-through-C"),
    param(
        "cd /tmp && cd - && git stash",
        ROOT,
        "stash",
        id = "stash-after-cd-back-to-the-worktree"
    ),
    param("env GIT_TRACE=1 git stash", ROOT, "stash", id="stash-under-env"),
    param(
        "cat <<'EOF' | bash\ngit stash\nEOF",
        ROOT,
        "stash",
        id = "stash-in-heredoc-piped-to-bash"
    ),
    param(
        "bash <<'EOF'\ngit stash pop\nEOF",
        ROOT,
        "stash",
        id = "stash-in-heredoc-fed-to-bash"
    ),
    param(
        f"cp {SCRATCH}/draft.ipynb notebooks/",
        ROOT,
        "notebook",
        id = "notebook-copied-into-a-folder"
    ),
    param(
        f"cp {SCRATCH}/draft.ipynb draft.ipynb",
        ROOT,
        "notebook",
        id = "notebook-copied-in"
    ),
    param("touch analysis.ipynb", ROOT, "notebook", id="notebook-touched"),
    param(
        f"cp {SCRATCH}/draft.ipynb .",
        ROOT,
        "notebook",
        id = "notebook-copied-to-dot"
    ),
    param(
        f"/bin/cp {SCRATCH}/draft.ipynb .",
        ROOT,
        "notebook",
        id = "notebook-copied-by-path"
    ),
    param(
        "python3 <<< \"open('x.ipynb', 'w')\"",
        ROOT,
        "notebook",
        id = "notebook-in-herestring"
    ),
    param(
        f"echo '{{}}' > {SCRATCH}/draft.ipynb",
        ROOT,
        "notebook",
        id = "notebook-redirected"
    ),
    param("rm notes.txt", ROOT, "remove", id="rm"),
    param("rm -rf build/", ROOT, "remove", id="rm-recursive"),
    param("rmdir empty", ROOT, "remove", id="rmdir"),
    param("unlink notes.txt", ROOT, "remove", id="unlink"),
    param("/bin/rm notes.txt", ROOT, "remove", id="rm-by-path"),
    param("\\rm notes.txt", ROOT, "remove", id="rm-past-an-alias"),
    param("sudo rm notes.txt", ROOT, "remove", id="rm-under-sudo"),
    param("env FOO=1 rm notes.txt", ROOT, "remove", id="rm-under-env"),
    param("command rm notes.txt", ROOT, "remove", id="rm-under-command"),
    param("find . -name '*.pyc' | xargs rm", ROOT, "remove", id="rm-through-xargs"),
    param("find . -name '*.pyc' -delete", ROOT, "remove", id="find-delete"),
    param("find . -exec rm {} +", ROOT, "remove", id="find-exec-rm"),
    param("find . -execdir /bin/rm -f {} ';'", ROOT, "remove", id="find-execdir-rm"),
    param(
        "find . -exec sh -c 'rm \"$1\"' _ {} \\;",
        ROOT,
        "remove",
        id = "find-exec-shell-script"
    ),
    param("find . -exec sudo rm {} +", ROOT, "remove", id="find-exec-through-sudo"),
    param("git clean -fdx", ROOT, "remove", id="git-clean"),
    param("bash -c 'rm notes.txt'", ROOT, "remove", id="rm-in-bash-c"),
    param("ls && rm notes.txt", ROOT, "remove", id="rm-after-another-command")
]
WORKSPACE = [
    param(
        "cat > docs/unfiled/0.2/x.md <<'EOF'\nx\nEOF",
        ("unfiled",),
        id = "unfiled-spec-written"
    ),
    param("echo x >> docs/class/cadence.md", ("class",), id="class-file-appended")
]
WORKSPACE_DENIALS = [
    param(
        "git -C {base}/.bare fetch --depth=1",
        "shallow",
        id = "shallow-fetch-into-the-bare-clone"
    ),
    param(
        "git -C {base}/worktrees/main stash pop",
        "stash",
        id = "stash-pop-in-a-sibling-worktree"
    ),
    param(
        "git -C {base}/worktrees/main checkout main -- README.md",
        "pathspec",
        id = "pathspec-checkout-in-a-sibling-worktree"
    )
]


@mark.parametrize(("command", "cwd", "deny"), DENIALS)
def test_bash_denies_the_forbidden_forms(command: str, cwd: Path, deny: str):
    """
    Pins the `[deny]` key each forbidden command form returns.
    """
    assert Payload.bash(command, cwd).verdict() == Verdict(deny=deny)


@mark.parametrize(("command", "cwd", "advice"), ADVISORIES)
def test_bash_returns_the_advisories_the_command_calls_for(
    command     : str,
    cwd         : Path,
    advice      : tuple[str, ...],
    monkeypatch : MonkeyPatch
):
    """
    Pins the `[context]` keys each allowed command returns, in display
    order. `Checkout.merging` is patched to `False`, so the verdicts stay
    the same when the suite runs in a checkout where a merge is in progress.
    """
    monkeypatch.setattr(Checkout, "merging", False)

    assert Payload.bash(command, cwd).verdict() == Verdict(advice=advice)


@mark.parametrize(("command", "advice"), WORKSPACE)
def test_bash_returns_the_advisory_for_a_file_above_the_checkout(
    advice    : tuple[str, ...],
    command   : str,
    workspace : Path
):
    """
    Pins the advisory for a file a command writes into the untracked trees
    that sit beside a bare clone's worktrees.
    """
    assert Payload.bash(command, workspace).verdict() == Verdict(advice=advice)


@mark.parametrize(("template", "deny"), WORKSPACE_DENIALS)
def test_bash_denies_a_command_reaching_shared_state_outside_the_checkout(
    deny      : str,
    template  : str,
    workspace : Path
):
    """
    Pins that the denials guarding the bare clone and the sibling worktrees
    fire for a command aimed outside this checkout, which is the only place
    that shared state can be reached from.
    """
    posed = Payload.bash(template.format(base=workspace), workspace)

    assert posed.verdict() == Verdict(deny=deny)


def test_bash_denies_through_a_symlinked_working_directory(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Pins that a command reported from a symlinked directory still denies,
    since the payload names the path the session used and the rules resolve
    theirs, so the two only compare after both are resolved.
    """
    real = tmp_path / "real"
    real.mkdir()
    link = tmp_path / "link"
    link.symlink_to(real)
    monkeypatch.setattr(Checkout, "repository", classmethod(lambda cls: real))
    assert Payload.bash("git stash pop", link).verdict() == Verdict(deny="stash")


@mark.parametrize(
    ("command", "advice"),
    [
        param("git commit -m x", ("commit", "merge"), id="commit"),
        param("git merge --continue", ("merge",), id="merge-continue"),
        param("git status", (), id="status")
    ]
)
@mark.parametrize(
    "named",
    [None, "{gitdir}", "../.bare/worktrees/checkout"],
    ids = ["plain-clone", "worktree", "worktree-with-a-relative-gitdir"]
)
def test_bash_returns_the_merge_advisory_while_a_merge_stands_open(
    advice   : tuple[str, ...],
    command  : str,
    named    : str | None,
    tmp_path : Path
):
    """
    Asserts that a commit or a `merge --continue` in a checkout whose git
    directory holds a `MERGE_HEAD` returns the merge advisory, whether the
    checkout is a plain clone whose `.git` is that directory or a worktree
    whose `.git` file names it, by an absolute path or by one relative to
    the worktree, the form git writes under `worktree.useRelativePaths`.
    """
    checkout = tmp_path / "checkout"
    gitdir   = tmp_path / ".bare/worktrees/checkout" if named else checkout / ".git"
    gitdir.mkdir(parents=True)
    (checkout / "src").mkdir(parents=True)
    (gitdir / "MERGE_HEAD").write_text("abc123\n", encoding="utf-8")

    if named:
        (checkout / ".git").write_text(
            f"gitdir: {named.format(gitdir=gitdir)}\n",
            encoding = "utf-8"
        )

    assert Payload.bash(command, checkout / "src").verdict() == Verdict(advice=advice)


@mark.parametrize(
    ("lead", "deny"),
    [
        param("A lead naming what is wrong.", None, id="short"),
        param("word " * 170, "spec", id="long")
    ]
)
def test_bash_reads_a_body_file_from_the_directory_the_command_reaches(
    deny     : str | None,
    lead     : str,
    tmp_path : Path
):
    """
    Pins that the body file a `gh issue create` names is read from the
    directory a `cd` before it moved to, and held to the lint there.
    """
    (tmp_path / "body.md").write_text(f"{lead}\n", encoding="utf-8")
    command = f"cd {tmp_path} && gh issue create --title x --body-file body.md"

    assert Payload.bash(command, ROOT).verdict() == Verdict(deny=deny)
