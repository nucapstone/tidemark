Build issue <N> in <absolute worktree path>, on branch <branch>, under `/build <N> --no-user`. The issue spec is read off GitHub, and the memory directory Step 2 reads is <memory directory>.

Scope: <the paths the change stays inside, such as `.claude/` and `tests/py/hooks/`>
Files: <each file or folder the change touches>
Test: <the command that proves the change, such as `mise check`>
Stop: <the condition that ends the build, such as every requirement in place with `mise check` green and one commit, or STUCK>

<Any direction the spec leaves open, each settled choice the build keeps, and anything the build leaves out.>
