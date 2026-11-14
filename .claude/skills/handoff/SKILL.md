---
name: handoff
description: Carry a session's open work across a `/clear`, writing a checked handoff file before the clear and reading it back after, so the next context resumes from verified state rather than from a summary. The session runs `/handoff` itself through the Skill tool to write the file, the user types `/clear` once the line it ends on says to, and the fresh context runs `/handoff` itself to read the file back, since no session can run `/clear` or `/compact` on itself.
argument-hint: "[read|write]"
---

You are carrying this session's open work across a clear. The argument is **$ARGUMENTS**, where `read` or `write` forces that mode and an empty argument leaves the choice to Mode Selection below. The session runs `/handoff` itself through the Skill tool, and only the clear falls to the user, because no session can run `/clear` or `/compact` on itself:

1. The session runs `/handoff` when its context nears its limit or the work pauses, which writes the file
2. The user waits for the line Write step 8 sets, which names the file and the time it was written
3. The user types `/clear`
4. The fresh context runs `/handoff` itself once the session hook names its file, which reads the file back

Every message to the user while this skill runs follows `.claude/rules/writing-style.md` → Talking to the User.

## Mode Selection

1. An explicit `read` or `write` argument wins
2. Otherwise, the mode is `rebuild` where the hooks name a clear time for this session and the file named for this session either does not exist or carries a `Written` time later than the clear although nothing in this context has written it
3. Otherwise, the mode is `read` where the hooks name a clear time for this session and the file named for this session carries an earlier `Written` time or none, and `write` in every other case, a session with no recorded clear included

On every run, `.claude/hooks/skills.py` adds a line to the `/handoff` expansion naming the folder that holds the handoff files and this session's transcript and session id. It then names what was recorded at this session's last clear, meaning its UTC time, the previous transcript, and the session's title, or that no clear or no previous transcript is recorded. The line also gives the `Written` time of the file named for that title, or of each current file where the clear recorded no title, listing a file that carries none as having none. Picking the mode and writing the header therefore need no read of the transcript or of the file. Both times take the form `date -u +%Y-%m-%dT%H:%M:%SZ` prints, so comparing them as strings orders them.

Where the expansion carries no such line, the shell sits in a worktree whose branch predates `/handoff`, since `hook.sh` routes each payload to the checkout holding the shell's working directory, so `cd` to the directory holding every worktree and run `/handoff` again through the Skill tool before writing anything.

The comparison reads the `Written` row rather than the file's modification time, because only a full rewrite sets that row. An edit made after the clear, such as one a peer's message prompts before the second `/handoff`, moves the modification time but not the `Written` row, so the mode stays `read`.

## The Handoff File

The file is `<folder>/<name>.md`, where `<folder>` is the `handoff/` folder the hooks name, beside this session's transcript and the `memory/` folder in Claude Code's own directory for the project under `~/.claude/projects/`. That places it outside every checkout and outside the workspace's `.claude/`, and each write to it passes the auto-mode classifier as `.claude/CLAUDE.md` → The Handoff File sets out.

`<name>` is the session's own name, set by `--name` or `/rename`, which `ListAgents` prints as *"This session is X"* and which carries across a clear. A session for which `ListAgents` prints no name asks the user to name it through `/rename` before any mode runs, since the next context finds the file by that name alone. The folder also holds one previous generation of each file as `<name>.prev.md`, and the hooks keep `clears/` there, one file per session id holding the UTC time of that session's last clear, the path of the transcript the clear left behind, and the session's title, one to a line.

The file runs to about **250 lines** at most and is written entirely as tables, each section a table whose header row names it, so no write or edit of it carries a line opening on a hash mark, which `.claude/CLAUDE.md` → Hard Rules keeps out of every tool parameter. The sections run in this order:

1. The header, naming the session, its session id, the UTC time the file was written, the path of this session's transcript, which `/resume` still opens after the clear, and each worktree's `HEAD`
2. The next three actions, each beside the command that checks it
3. Every decision waiting on the user, in the question's own words beside the options it offers, and every pull request an open row holds, per step 4 of the desk skill, `~/.claude/skills/desk/SKILL.md`
4. The task list, meaning every open item with its subject, its status, and its description, since a clear empties it
5. The rest of the open work, meaning the running agents, workflows, and timers and the relays awaiting a reply, each beside the command that checks it
6. The checked facts the next context need not check again
7. The risks, each beside what to do once it happens

The `Written` row holds the bare time outside backticks, because the hooks report that cell's text unchanged and a backtick would break the string comparison with the clear time. A pipe character inside a cell is escaped as `\|`, since a bare one ends the cell, and each pull request or issue a row names carries its link, per `.claude/rules/writing-style.md` → Linking Pull Requests and Issues. The file never holds a secret or a lasting preference, since a lasting preference belongs in the memory bank.

```
| Header | Value |
|---|---|
| Session | <name> |
| Session id | <session id> |
| Written | <UTC time> |
| Transcript | <path of this session's transcript> |
| Worktree main | <short HEAD> |
| Worktree <issue>-<slug> | <short HEAD> |

| Next Action | Checked By |
|---|---|
| <action> | `<command>` |

| Decision Waiting on the User | Options |
|---|---|
| <the question in its own words> | <the options it offers> |

| Task | Status | Description |
|---|---|---|
| <subject> | <status> | <description> |

| Open Work | Checked By |
|---|---|
| <agent, workflow, timer, or relay> | `<command>` |

| Checked Fact | Checked By |
|---|---|
| <fact> | `<command>` |

| Risk | Response |
|---|---|
| <risk> | <what to do once it happens> |
```

## Across a Clear

The table below sets out what a bare `/clear` keeps and drops of this session's state, so the file records whatever the clear drops or may drop.

| **State** | **Across a Clear** |
|---|---|
| `session_id` and `transcript_path` | *Both change, so the hooks record the clear under the new id and find the folder beside the new transcript* |
| The transcript itself | *Is never renamed, in that the old `<old id>.jsonl` keeps its name and stops at the clear while a new `<new id>.jsonl` starts beside it, so the clear record's previous transcript is the one way the next context finds the old one* |
| The session's name | *Carries over, so the next context finds the file by the same name, per [Manage context within a session](https://code.claude.com/docs/en/sessions#manage-context-within-a-session)* |
| The task list | *Comes back empty, so the file carries every open item* |
| A background subagent that finished before the clear | *Belongs to the previous session, whose subagents resume only by resuming that session, per [Resume subagents](https://code.claude.com/docs/en/sub-agents#resume-subagents), so Read relaunches it from the brief the file records and, for a build, from its `.cache/build/<N>.json` log* |
| A running workflow or timer | *May stop, so the file records each one beside the schedule or the brief that starts it again* |
| The previous transcript | *Stays in the folder beside the new one and those of other live sessions, its last write falling at the clear, so the hooks record the newest other transcript last written within a minute of the clear on either side, which Read below finds through the clear record and Rebuild below names for the user to confirm before reading from it* |

## Write

1. Where `<name>.md` already exists, nothing in this context has read or written it, and the argument is not an explicit `write`, first ask the user through one single-select `AskUserQuestion` modal whether to read it back or overwrite it, since a clear the hooks did not record leaves a file no context has read yet, and reading it back runs Read below in place of these steps
2. Move each lasting fact into an existing memory topic file, editing it on a tight anchor per `.claude/CLAUDE.md` → Tending the Memory Bank, and add a line to the `MEMORY.md` index only where no topic file fits
3. Record the running agents and timers that `ListAgents` and `CronList` report, and each workflow this session launched, each agent row carrying the brief that would relaunch it or the path of its log
4. Copy every open item of the task list into the task table, each with its subject, its status, and its description, where the session carries the task tools
5. Rewrite the file from state verified in this turn, writing the whole file through the Write tool to `<folder>/.<name>.md.tmp`, a name the hooks never list as a handoff file, after reading any copy an unfinished run left there, since the Write tool overwrites only a file this context has read, and then moving it over `<name>.md`, so no reader sees a partly written file:

   ```bash
   mv "<folder>/.<name>.md.tmp" "<folder>/<name>.md"
   ```

6. Grep the file with the pattern below, and replace each hit with the name of the environment variable that holds the value, never the value itself:

   ```bash
   grep -nE "ghp_|gho_|github_pat_|sk-ant-|AKIA[0-9A-Z]{16}|xox[abprs]-|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.|(api[_-]?key|token|secret|password)[\"' ]*[:=][\"' ]*[A-Za-z0-9_-]{16,}" "<folder>/<name>.md"
   ```

7. Check `ListAgents` once more and name each agent still mid-pass, because a clear may stop a running agent, whereas a build waiting at a gate (*a publish recipe, a visual decision*) resumes from that gate
8. End the run on one message whose last line is the bold sentence below, with the file's path and the time its `Written` row holds filled in:

   **`<folder>/<name>.md` is written at `<Written time>`, so type `/clear` now, and the fresh context runs `/handoff` itself.**

   The lines before it carry nothing beyond the name of each agent step 7 reports as still mid-pass, which a clear may stop, and the note Rebuild below adds where no previous transcript was recorded. Where any step did not finish (*a write the classifier blocked, a modal awaiting its answer, a secrets hit not yet replaced*), the message instead names the step still outstanding and ends on **Do not type `/clear` yet** in bold. In no other message does any session tell the user to clear

## Rebuild

A clear made before this session wrote any handoff file leaves no file to read back, so `.claude/hooks/session.py` adds `handoff-lost`, while the previous transcript the hooks name still holds the open work. The session opens the run by telling the user plainly that no handoff file was written before the clear, then asks through one single-select `AskUserQuestion` modal, following the message-then-modal sequence `.claude/CLAUDE.md` → The Approval Modal sets, whether to rebuild the open work from that transcript or to write the file from live state alone, which runs Write above from step 2. The rebuild option comes first as the recommended one and names the transcript's full path, so the user confirms the transcript is this session's before anything is read from it, since every session started in the same directory writes its transcript to the same folder. Where the hooks name no previous transcript, the session runs Write above from step 2 without the modal, and the message Write step 8 sets states, before its last line, that no handoff file was written before the clear and no previous transcript was recorded. Once the user picks the rebuild, the session runs these steps:

1. Read that transcript back from its end, covering its main-conversation messages, each prompt typed mid-turn, which it records as a `queue-operation` entry rather than a user message, the reports subagents return inside its task notifications, and its `AskUserQuestion` modals beside the answers given, until every open item is accounted for
2. Check each recovered item against its live source as Read step 1 does, and turn an item that cannot be checked into a question for the user, as Read step 2 does
3. Carry on through Write steps 2 to 8, so the file holds the checked items and the run ends on the line Write step 8 sets

## Read

1. Check every row against its live source before acting on it, meaning `gh` for an issue, a pull request, or a check, `git -C` for a `HEAD` or a branch, `ListAgents` for an agent, `CronList` for a timer, `test -e` for a path, and the previous transcript the hooks report from the clear record for anything the file names as said before the clear
2. Turn each row that cannot be checked into a question for the user rather than acting on it
3. Start again each timer the file records that `CronList` no longer reports, from the schedule the file records, and relaunch each agent `ListAgents` no longer reports from its brief, a build from its `.cache/build/<N>.json` log, rather than resuming it, once its brief passes the readiness gate `/build` → Unattended Mode sets, while a builder the file records as STUCK stays parked, per `/build` → Supervising a Queue of Builds
4. Recreate each row of the task table through `TaskCreate`, with its subject and description, and set its status through `TaskUpdate`, where the session carries those tools
5. Junk any older `<name>.prev.md` by moving it to a name ending in `.junk` under `/tmp`, never through `rm`, then rename `<name>.md` to `<name>.prev.md`, so the folder keeps one previous generation:

   ```bash
   mv "<folder>/<name>.prev.md" "/tmp/tidemark-handoff-<name>.$(date -u +%Y%m%dT%H%M%SZ).junk"
   mv "<folder>/<name>.md" "<folder>/<name>.prev.md"
   ```

6. Write a fresh `<name>.md` from the state just checked, through a temporary file and `mv` as Write step 5 does, so the edits that keep it current have a file to edit, and its `Written` row now follows the clear time, so a later `/handoff` in this context runs in `write` mode
7. Post a short status to the user and resume the open work under the approvals `.claude/CLAUDE.md` → Agent Authorization sets

## Keeping the File Current

Between runs, the session writes the first file where none exists and keeps the file current per `.claude/CLAUDE.md` → The Handoff File, in one write per turn that keeps every section a table.
