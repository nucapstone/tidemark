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
    param("git commit -m x", ROOT, ("commit",), id="commit"),
    param(
        "git commit -m x && printf y > src/tidemark/x.py",
        ROOT,
        ("commit", "python"),
        id = "commit-beside-a-written-module"
    ),
    param(f"git -C {ROOT} commit -m x", ROOT, ("commit",), id="commit-through-C"),
    param("gh pr create --body-file body.md", ROOT, ("pr",), id="pr-create"),
    param("gh pr edit 55 --body-file body.md", ROOT, ("pr",), id="pr-edit"),
    param("mise run drafts:lint body.md", ROOT, ("pr",), id="draft-lint"),
    param("gh pr view 55", ROOT, (), id="pr-view"),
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
    )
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
    )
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
    command : str,
    cwd     : Path,
    advice  : tuple[str, ...]
):
    """
    Pins the `[context]` keys each allowed command returns, in display
    order.
    """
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
