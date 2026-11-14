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
        "git fetch --unsh origin",
        ROOT,
        (),
        id = "unshallow-by-a-unique-prefix"
    ),
    param(
        "git checkout main -- README.md",
        SCRATCH,
        (),
        id = "pathspec-checkout-in-scratch-clone"
    ),
    param("git stash push -u -m wip-12", ROOT, (), id="stash-tagged-push"),
    param(
        "git stash push -um wip-12",
        ROOT,
        (),
        id = "stash-push-with-a-message-in-a-cluster"
    ),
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
    param("cd /tmp && git stash pop", ROOT, (), id="stash-pop-after-a-cd-it-waits-on"),
    param(
        "cd /tmp/x; git status",
        ROOT,
        (),
        id = "unguarded-git-after-a-cd-that-may-fail"
    ),
    param(
        f"cd /nonexistent; git -C {SCRATCH} stash pop",
        ROOT,
        (),
        id = "stash-pop-through-C-to-scratch-after-a-cd-that-may-fail"
    ),
    param(
        "( cd /nonexistent; ls ); cd /tmp && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-a-cd-once-an-uncertain-subshell-closes"
    ),
    param(
        "cd /tmp && cat > notes.md <<'EOF' && git stash pop\nx\nEOF",
        ROOT,
        (),
        id = "stash-pop-after-a-heredoc-joined-to-a-cd"
    ),
    param(
        "cd /tmp/x && ls | head && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-a-pipeline-joined-to-a-cd"
    ),
    param(
        "cd /tmp/x && git log --oneline | head -3 && git fetch --depth 1 origin",
        ROOT,
        (),
        id = "shallow-fetch-after-a-pipeline-joined-to-a-cd"
    ),
    param(
        "cd /tmp; cd /tmp/scratch && git fetch --depth 1 origin",
        ROOT,
        (),
        id = "shallow-fetch-after-an-absolute-cd-following-one-that-may-fail"
    ),
    param(
        "cd /tmp/x; cd /tmp/y && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-an-absolute-cd-following-one-that-may-fail"
    ),
    param(
        "cd /tmp/x; ls && cd /tmp/y && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-an-absolute-cd-chained-after-a-cd-that-may-fail"
    ),
    param(
        "cd /tmp/x; cd /tmp/y && cd - && cd - && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-two-cds-back-returning-to-an-absolute-cd"
    ),
    param(
        "cd /tmp/x; pushd /tmp/y && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-an-absolute-pushd-following-a-cd-that-may-fail"
    ),
    param(
        "cd /tmp/x; cd ~ && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-a-cd-home-following-one-that-may-fail"
    ),
    param(
        "cd /tmp/x; cd && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-a-bare-cd-following-one-that-may-fail"
    ),
    param(
        "cd /tmp/x && pushd && git stash pop",
        ROOT,
        (),
        id = "stash-pop-after-a-bare-pushd-to-home"
    ),
    param(
        'cd /tmp/x; cd "$HOME" && git stash pop',
        ROOT,
        (),
        id = "stash-pop-after-a-cd-to-a-variable-the-hook-expands"
    ),
    param(
        "cd /tmp/x; ( cd /tmp/y && git stash pop )",
        ROOT,
        (),
        id = "stash-pop-in-a-subshell-after-an-absolute-cd-following-one-that-may-fail"
    ),
    param("git checkout -b 12/x origin/main", ROOT, (), id="checkout-new-branch"),
    param("git checkout main", ROOT, (), id="checkout-switch"),
    param(
        "git checkout -fb 12/x origin/main",
        ROOT,
        (),
        id = "checkout-new-branch-in-a-cluster"
    ),
    param("env -u HOME ls", ROOT, (), id="env-option-value-before-a-command"),
    param("sudo -u root ls", ROOT, (), id="sudo-option-value-before-a-command"),
    param("sudo --login ls", ROOT, (), id="sudo-flag-before-a-command"),
    param(
        "env --unse HOME ls",
        ROOT,
        (),
        id = "abbreviated-env-option-value-before-a-command"
    ),
    param(
        "env -S 'git push origin 12/x'",
        ROOT,
        (),
        id = "plain-push-in-an-env-split-string"
    ),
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
        "bash deploy.sh -c 'git stash pop'",
        ROOT,
        (),
        id = "stash-named-in-the-arguments-of-a-script"
    ),
    param(
        "bash -c 'echo \"$0\"' 'git stash pop'",
        ROOT,
        (),
        id = "stash-named-as-the-name-a-shell-script-runs-under"
    ),
    param(
        f"cat > {SCRATCH}/notes.md <<'EOF'\ngit stash\ngit push --force\nEOF",
        ROOT,
        (),
        id = "heredoc-to-cat-naming-denied-commands"
    ),
    param(
        "git commit -m \"$(cat <<'EOF'\nfix(cli): refine the push rule\n\n"
        '- Deny git push --force from any worktree\n- Name the worktree\nEOF\n)"',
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
        "python3 -m json.tool <<'EOF'\nopen('x.ipynb', 'w')\nEOF",
        ROOT,
        (),
        id = "heredoc-read-as-data-by-a-python-module"
    ),
    param(
        "python3 -s script.py <<< \"open('x.ipynb', 'w')\"",
        ROOT,
        (),
        id = "herestring-beside-a-python-script-under-s"
    ),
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
    param("git commit -m 'fix: x'", ROOT, ("commit",), id="commit"),
    param("git commit -F body.txt", ROOT, ("commit",), id="commit-reading-a-file"),
    param(
        "git commit -m 'fix: x' && printf y > src/tidemark/x.py",
        ROOT,
        ("commit", "python"),
        id = "commit-beside-a-written-module"
    ),
    param(
        f"git -C {ROOT} commit -m 'fix: x'",
        ROOT,
        ("commit",),
        id = "commit-through-C"
    ),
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
    param(
        "mise -C . run drafts:lint body.md",
        ROOT,
        ("pr",),
        id = "draft-lint-behind-a-mise-option-value"
    ),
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
    param("grep rm src", ROOT, (), id="grep-naming-rm"),
    param("which rm", ROOT, (), id="which-rm"),
    param("uv run pytest -k rm", ROOT, (), id="uv-run-test-filter-naming-rm"),
    param(
        "uv run --color never pytest -k rm",
        ROOT,
        (),
        id = "uv-run-option-value-before-a-test-filter-naming-rm"
    ),
    param("uvx ruff check src", ROOT, (), id="uvx-tool"),
    param(
        "mise run test -- -k push",
        ROOT,
        (),
        id = "mise-task-test-filter-naming-push"
    ),
    param("rmate notes.txt", ROOT, (), id="rmate"),
    param("git rm notes.txt", ROOT, (), id="git-rm"),
    param("git clean -n", ROOT, (), id="git-clean-dry-run"),
    param("git clean --dry-run -d", ROOT, (), id="git-clean-long-dry-run"),
    param("git clean --dry -d", ROOT, (), id="git-clean-dry-run-by-prefix"),
    param(
        "git clean -ne '*.log'",
        ROOT,
        (),
        id = "git-clean-dry-run-clustered-ahead-of-an-exclude"
    ),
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
    param(
        "git push --mi origin",
        ROOT,
        "push",
        id = "push-mirror-by-a-unique-prefix"
    ),
    param(
        "git push --mirr origin",
        ROOT,
        "push",
        id = "push-mirror-by-a-longer-prefix"
    ),
    param(
        "git push --al origin",
        ROOT,
        "push",
        id = "push-all-by-a-unique-prefix"
    ),
    param(
        "git push --branche origin",
        ROOT,
        "push",
        id = "push-branches-by-a-unique-prefix"
    ),
    param(
        "git push --no-verify --mi origin",
        ROOT,
        "push",
        id = "push-mirror-by-a-prefix-after-a-flag"
    ),
    param(
        "git fetch --dept=1",
        ROOT,
        "shallow",
        id = "shallow-fetch-by-a-unique-prefix"
    ),
    param(
        "git pull --shallow-s=2026-01-01",
        ROOT,
        "shallow",
        id = "shallow-since-pull-by-a-unique-prefix"
    ),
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
        id = "push-after-redirect-destination"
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
        "git push -4f origin 12/x",
        ROOT,
        "push",
        id = "push-force-in-a-cluster-opening-on-a-digit"
    ),
    param(
        "git push -f4 origin 12/x",
        ROOT,
        "push",
        id = "push-force-in-a-cluster-ending-on-a-digit"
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
        "bash -c -e 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-before-a-further-option"
    ),
    param(
        "bash -co posix 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-clustered-before-a-shell-option"
    ),
    param(
        "bash -oc posix 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-clustered-after-a-shell-option"
    ),
    param(
        "bash -so errexit x <<< 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-herestring-read-through-s-beside-a-shell-option"
    ),
    param(
        "bash -os posix <<'EOF'\ngit push --force\nEOF",
        ROOT,
        "push",
        id = "push-force-in-heredoc-read-through-s-after-a-shell-option"
    ),
    param(
        "bash -c <<< 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-herestring-after-a-bash-c-with-no-string"
    ),
    param(
        "zsh -cO 'git push --force' x",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-beside-its-O-flag"
    ),
    param(
        "zsh -Oc 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-after-its-O-flag"
    ),
    param(
        "bash +O extglob -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-after-a-plus-O-option"
    ),
    param(
        "bash +o errexit -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-after-a-plus-o-option"
    ),
    param(
        "zsh +o errexit -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-after-a-plus-o-option"
    ),
    param(
        "bash +x -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-after-a-plus-flag"
    ),
    param(
        "bash -c +x 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-before-a-plus-flag"
    ),
    param(
        "bash -c +o errexit 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-before-a-plus-o-option"
    ),
    param(
        "sh +o errexit -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-sh-c-after-a-plus-o-option"
    ),
    param("bash +c 'git push --force'", ROOT, "push", id="push-force-in-bash-plus-c"),
    param(
        "zsh -oerrexit -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-after-a-glued-o-value"
    ),
    param(
        "zsh -c -oerrexit 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-before-a-glued-o-value"
    ),
    param(
        "zsh -O -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-zsh-c-after-a-separate-O-flag"
    ),
    param(
        "bash -posix -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-after-a-long-option-with-one-dash"
    ),
    param(
        "bash -rcfile x -c 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-bash-c-after-a-long-option-value-with-one-dash"
    ),
    param(
        "mise x -- git push origin main",
        ROOT,
        "push",
        id = "push-main-through-mise-exec"
    ),
    param(
        "mise -C . x -- git push --force origin feature",
        ROOT,
        "push",
        id = "push-force-through-mise-exec-after-an-option-value"
    ),
    param(
        "timeout 30 git push --force",
        ROOT,
        "push",
        id = "push-force-under-timeout"
    ),
    param("FOO=1 git push --force", ROOT, "push", id="push-force-after-assignment"),
    param(
        "env -u HOME git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-env-option-value"
    ),
    param(
        "sudo -u root git push --force",
        ROOT,
        "push",
        id = "push-force-after-a-sudo-option-value"
    ),
    param(
        "sudo --login git push --force",
        ROOT,
        "push",
        id = "push-force-after-a-sudo-flag-prefixing-a-valued-option"
    ),
    param(
        "env --unse HOME git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-env-unset"
    ),
    param(
        "env --chd /tmp git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-env-chdir"
    ),
    param(
        "time --output log git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-time-output"
    ),
    param(
        "timeout --sig KILL 5 git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-timeout-signal"
    ),
    param(
        "timeout --kill 5 10 git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-timeout-kill"
    ),
    param(
        "stdbuf --out L git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-stdbuf-output"
    ),
    param(
        "nice --adj 5 git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-nice-adjustment"
    ),
    param(
        "sudo --us root git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-abbreviated-sudo-user"
    ),
    param(
        "timeout -s KILL 30 git push --force",
        ROOT,
        "push",
        id = "push-force-after-a-timeout-option-value"
    ),
    param(
        "xargs -I {} git push --force {}",
        ROOT,
        "push",
        id = "push-force-after-an-xargs-option-value"
    ),
    param(
        "xargs -0I {} git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-xargs-cluster-opening-on-a-digit"
    ),
    param(
        "xargs -iI git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-xargs-optional-value"
    ),
    param(
        "xargs -eI git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-xargs-eof-value"
    ),
    param(
        "xargs -lI git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-xargs-lines-value"
    ),
    param(
        "env -S 'git push\\_--force'",
        ROOT,
        "push",
        id = "push-force-split-at-an-env-s-separator"
    ),
    param(
        "arch --arch arm64 git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-arch-option-with-two-dashes"
    ),
    param(
        "arch -arm64 --d HOME git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-arch-unset-with-two-dashes"
    ),
    param(
        "arch --e A=1 -arm64 git push --force",
        ROOT,
        "push",
        id = "push-force-after-an-arch-variable-with-two-dashes"
    ),
    param(
        "env -S 'git push\\c' --force",
        ROOT,
        "push",
        id = "push-force-finished-after-an-env-split-string-ended-by-c"
    ),
    param(
        "env -S \"git push '\\c' --force\"",
        ROOT,
        "push",
        id = "push-force-in-an-env-split-string-quoting-c"
    ),
    param(
        "env -S 'git push --force'",
        ROOT,
        "push",
        id = "push-force-in-an-env-split-string"
    ),
    param(
        "env -S 'git push' --force",
        ROOT,
        "push",
        id = "push-force-finished-after-an-env-split-string"
    ),
    param("stdbuf -o L git push --force", ROOT, "push", id="push-force-under-stdbuf"),
    param(
        "caffeinate -t 60 git push --force",
        ROOT,
        "push",
        id = "push-force-under-caffeinate"
    ),
    param("arch -arm64 git push --force", ROOT, "push", id="push-force-under-arch"),
    param("noglob git push --force", ROOT, "push", id="push-force-under-noglob"),
    param(r"\git push --force", ROOT, "push", id="push-force-through-escaped-git"),
    param(r"git push \--force", ROOT, "push", id="push-force-through-escaped-flag"),
    param(
        "uv run -qp 3.14 git push --force",
        ROOT,
        "push",
        id = "push-force-after-a-uv-cluster-value"
    ),
    param(
        "bash -o pipefail <<'EOF'\ngit push --force\nEOF",
        ROOT,
        "push",
        id = "push-force-in-heredoc-after-a-shell-option-value"
    ),
    param(
        "bash --rcfile x <<'EOF'\ngit push --force\nEOF",
        ROOT,
        "push",
        id = "push-force-in-heredoc-after-a-long-shell-option"
    ),
    param(
        "bash -s x <<'EOF'\ngit push --force\nEOF",
        ROOT,
        "push",
        id = "push-force-in-heredoc-read-through-s"
    ),
    param(
        "zsh --emulate sh <<'EOF'\ngit push --force\nEOF",
        ROOT,
        "push",
        id = "push-force-in-heredoc-after-zsh-emulate"
    ),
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
        "timeout 5 gh issue create --title x --body y",
        ROOT,
        "issue",
        id = "issue-created-inline-behind-a-wrapper"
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
        "cd /nonexistent; git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-that-may-fail"
    ),
    param(
        "false && cd /tmp; git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-that-may-not-run"
    ),
    param(
        "cd /tmp/x; ls && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-chained-after-a-command-following-a-cd-that-may-fail"
    ),
    param(
        "cd /nonexistent; git stash pop",
        SCRATCH,
        "stash",
        id = "stash-pop-from-scratch-after-a-cd-that-may-fail"
    ),
    param(
        "cd /tmp/x | true && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-inside-a-pipeline"
    ),
    param(
        "pushd /tmp && popd && git stash",
        ROOT,
        "stash",
        id = "stash-after-a-pushd-and-popd"
    ),
    param(
        "cd /tmp/x; cd y && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-relative-cd-following-one-that-may-fail"
    ),
    param(
        "cd /tmp/x; true || cd /tmp/y && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-the-shell-may-skip-following-one-that-may-fail"
    ),
    param(
        'cd /tmp/x; cd "$S" && git stash pop',
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-to-a-variable-the-hook-leaves-unexpanded"
    ),
    param(
        "cd /tmp/x && cd /tmp/y; cd - && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-back-following-a-cd-that-may-fail"
    ),
    param(
        "cd /tmp/x; cd /tmp/y && cd - && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-back-past-an-absolute-cd"
    ),
    param(
        "cd /tmp/x; root=$(cd /tmp/y && pwd) && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-inside-a-command-substitution"
    ),
    param(
        "cd /tmp/x; cat <(cd /tmp/y && ls) && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-cd-inside-a-process-substitution"
    ),
    param(
        "cd /tmp/x; ( cd /tmp/y ) && ( git stash pop )",
        ROOT,
        "stash",
        id = "stash-pop-in-a-subshell-after-a-sibling-subshell-holding-a-cd"
    ),
    param(
        "pushd /tmp/x; pushd /tmp/y && popd && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-popd-past-an-absolute-pushd"
    ),
    param(
        "pushd /tmp/x; pushd /tmp/y; pushd && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-after-a-bare-pushd-keeping-the-mark-of-a-pushd-that-may-fail"
    ),
    param(
        "cd /tmp/x; ( git stash pop )",
        ROOT,
        "stash",
        id = "stash-pop-in-a-subshell-after-a-cd-that-may-fail"
    ),
    param(
        "cd /tmp/x; ( cd /tmp/y ) && git stash pop",
        ROOT,
        "stash",
        id = "stash-pop-once-a-subshell-holding-an-absolute-cd-closes"
    ),
    param(
        "cd /tmp/x; git -C y stash pop",
        ROOT,
        "stash",
        id = "stash-pop-through-a-relative-C-after-a-cd-that-may-fail"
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
        "python3 -Wignore::ResourceWarning -c \"open('x.ipynb', 'w')\"",
        ROOT,
        "notebook",
        id = "notebook-in-python-c-after-a-glued-warning-filter"
    ),
    param(
        "python3 -Werror -c \"open('x.ipynb', 'w')\"",
        ROOT,
        "notebook",
        id = "notebook-in-python-c-after-a-glued-warning-action"
    ),
    param(
        "python3.14 -c \"open('x.ipynb', 'w')\"",
        ROOT,
        "notebook",
        id = "notebook-in-python-c-under-a-numbered-release"
    ),
    param(
        "python3 -c \"open('x.ipynb', 'w')\" -v",
        ROOT,
        "notebook",
        id = "notebook-in-python-c-before-an-argument-it-passes-on"
    ),
    param(
        "perl -pi -e1 x.ipynb",
        ROOT,
        "notebook",
        id = "notebook-edited-in-place-by-perl-code-glued-to-e"
    ),
    param(
        "python3 -W ignore <<< \"open('x.ipynb', 'w')\"",
        ROOT,
        "notebook",
        id = "notebook-in-herestring-after-a-python-option-value"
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
    param(
        "uv run --color never rm -rf build",
        ROOT,
        "remove",
        id = "rm-behind-a-uv-run-option-value"
    ),
    param("uvx rm -rf build", ROOT, "remove", id="rm-through-uvx"),
    param("uv tool run rm -rf build", ROOT, "remove", id="rm-through-uv-tool-run"),
    param("find . -name '*.pyc' | xargs rm", ROOT, "remove", id="rm-through-xargs"),
    param("find . -name '*.pyc' -delete", ROOT, "remove", id="find-delete"),
    param("find . -exec rm {} +", ROOT, "remove", id="find-exec-rm"),
    param(
        "find . -exec rm {} \\;",
        ROOT,
        "remove",
        id = "find-exec-rm-ending-on-an-escaped-semicolon"
    ),
    param("find . -execdir /bin/rm -f {} ';'", ROOT, "remove", id="find-execdir-rm"),
    param(
        "find . -exec sh -c 'rm \"$1\"' _ {} \\;",
        ROOT,
        "remove",
        id = "find-exec-shell-script"
    ),
    param("find . -exec sudo rm {} +", ROOT, "remove", id="find-exec-through-sudo"),
    param("git clean -fdx", ROOT, "remove", id="git-clean"),
    param(
        "git clean -fd -enx",
        ROOT,
        "remove",
        id = "git-clean-with-a-glued-exclude-pattern"
    ),
    param("sudo -u root rm notes.txt", ROOT, "remove", id="rm-under-sudo-u"),
    param("bash -c 'rm notes.txt'", ROOT, "remove", id="rm-in-bash-c"),
    param("ls && rm notes.txt", ROOT, "remove", id="rm-after-another-command")
]
WORKSPACE = [
    param(
        "cat > docs/unfiled/x.md <<'EOF'\nx\nEOF",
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
def test_bash_denies_the_forbidden_forms(
    command     : str,
    cwd         : Path,
    deny        : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins the `[deny]` key each forbidden command form returns, with `S`
    cleared, so the hook leaves the `$S` a case names unexpanded.
    """
    monkeypatch.delenv("S", raising=False)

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


def test_a_commit_in_an_unfinished_build_names_each_open_step(building: Path):
    """
    Pins the steps a `--no-user` build holds open ahead of its `/commit`,
    read from the checkout the commit runs in, whether the session stands
    there or moves there first.
    """
    expected = Verdict(
        advice  = ("commit", "skipped"),
        details = {"skipped": "The log holds these steps open: `Cruft round 1`."}
    )

    assert (
        Payload.bash("git commit -m 'fix: x'", building).verdict(),
        Payload.bash(f"cd {building} && git commit -m 'fix: x'", ROOT).verdict()
    ) == (expected, expected)


@mark.parametrize(
    ("command", "advice"),
    [
        param("git commit -m 'fix: x'", ("commit", "merge"), id="commit"),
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


def test_a_commit_message_names_the_part_of_its_form_it_lacks(monkeypatch: MonkeyPatch):
    """
    Pins the sentence a message lacking part of its form brings beside
    the advisory, on a commit the hook lets through. `Checkout.merging` is
    patched to `False`, so the verdict stays the same when the suite runs in
    a checkout where a merge is in progress.
    """
    monkeypatch.setattr(Checkout, "merging", False)

    assert Payload.bash("git commit -m 'fix: Add x'", ROOT).verdict() == Verdict(
        advice  = ("commit", "form"),
        details = {"form": "It lacks a lowercase description after the prefix."}
    )


def test_a_denial_outranks_what_a_commit_message_lacks():
    """
    Pins that a line committing and force pushing is denied as it always
    was.
    """
    assert Payload.bash(
        "git commit -m x && git push --force",
        ROOT
    ).verdict() == Verdict(
        deny = "push"
    )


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
    ("line", "named"),
    [
        param("Merge #12 first", ["`#12`"], id="bare-number"),
        param(
            "Merge #12 https://github.com/nucapstone/tidemark/pull/12",
            [],
            id = "linked-number"
        )
    ]
)
def test_bash_names_each_unlinked_number_appended_to_the_queue(
    line      : str,
    named     : list[str],
    workspace : Path
):
    """
    Pins the `links` advisory for a line a command appends to the decisions
    queue, naming each number the line carries without its link.
    """
    command = f"echo '{line}' >> {workspace}/.cache/decisions/pending.md"

    assert Payload.bash(command, workspace).verdict() == Verdict.naming(
        "links",
        named,
        "These numbers carry no link:"
    )
