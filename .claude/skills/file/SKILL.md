---
name: file
description: File an unfiled tidemark spec as a GitHub issue, or replace the body of an issue already filed, which is the one route either change takes. Checks the draft through `drafts:lint` and the writing style, raises the approval modal for a new issue, files or replaces the body, wires each `depends` entry as a blocking edge, and reads the issue back against the draft. Invoke when the user asks to file a spec, file a folder of specs, file the version bump issue, or edit an issue's body.
argument-hint: <an unfiled spec's path such as docs/unfiled/landing-page.md, a folder of specs such as docs/unfiled/, bump for the version bump issue, or an issue number such as 12>
---

You are filing an issue spec for `tidemark`, or replacing the body of an issue already filed. The argument is **$ARGUMENTS**, where a path names an unfiled spec under the parent-level `docs/unfiled/`, `bump` names the version bump issue, and a number names an issue on `nucapstone/tidemark`.

This skill is the one route by which an issue is filed or its body is edited. The Bash hook therefore denies a `gh issue create` or a `gh issue edit` whose body arrives inline, through the editor, through the browser, or through a `gh api` write, and one whose `--body-file` fails the checks `drafts:lint` holds a spec to. A folder of staged specs, or several spec paths, files in one run, which checks each draft in turn, renders every draft together before its one approval modal, and then files one draft at a time, each spec's blockers before the spec that names them.

The draft is published prose and takes the full conventions at `.claude/rules/writing-style.md` and `.claude/docs/spec-writing.md`, whereas a report to the user takes the narrower set at Talking to the User. The checks run adversarially, presuming the draft carries one violation the lint catches and one it cannot, so the reading round in Step 1 runs even when the lint prints `clean`.

## Hard Rules

1. No new issue reaches GitHub before the approval modal in Step 2 returns its lead option, because creating an issue, with its title and its blocking edges, modifies GitHub per `CLAUDE.md` → Agent Authorization, and no mode of any skill lifts that approval. That one answer approves every create, title, label, and blocking edge the run's drafts declare, so Steps 3 through 5 run straight after it with no further ask. An issue number takes no modal, since `CLAUDE.md` → Agent Authorization lets a lone `gh issue edit` replace the body, the title, or the blocking edges of an issue the user authored, and change its labels, once Step 1's checks pass.
2. A teammate's issue stands as filed, so a number naming an issue that the login `gh api user --jq .login` prints neither opened nor is assigned to is refused before anything else runs.
3. The body travels as a file through `--body-file` and never inside a tool parameter, because a spec's `### Requirements` heading is a line opening on `#` after a newline, which `CLAUDE.md` → Hard Rules forbids in any tool parameter.
4. Every file this skill creates sits in one `mktemp -d /tmp/tidemark-<N>-file.XXXXXX` directory per invocation, with the `<N>-` dropped for a spec not yet filed, and no step runs `rm`. The Bash tool keeps no variable between calls, so each later command names that directory by the path `mktemp` printed.

## The Draft

Every step reads one draft, meaning a Markdown file opening on the frontmatter `.claude/docs/spec-writing.md` → Spec Frontmatter sets out, with the body below its closing fence.

| **Argument** | **The Draft** |
|---|---|
| An unfiled spec's path | *The spec itself, under the parent-level `docs/unfiled/`* |
| A folder under the parent-level `docs/unfiled/`, or several spec paths | *Each spec in it, checked in turn by Step 1 and rendered together by Step 2 ahead of its one modal* |
| `bump` | *A scratch file holding `bump.md` beside this skill, the version bump issue's one fixed body, with each `<version>` it holds replaced by the version the one open milestone ships, its title padded to three parts, such as `0.5.0` for `0.5` and `1.0.1` for `1.0.1`* |
| An issue's number | *A scratch file holding the issue's title, labels, and blockers as frontmatter above its current body* |

For `bump`, write the draft from the one open milestone, which stops unless exactly one milestone is open and no release carries its version yet, so a bump filed between publishing and the rollover never names the version just released:

```bash
scratch=$(mktemp -d /tmp/tidemark-file.XXXXXX) && version=$(gh api 'repos/nucapstone/tidemark/milestones?state=open' --jq 'if length == 1 then .[0].title | split(".") | . + ["0"] | .[:3] | join(".") else error("not one open milestone") end') && ! gh release view "$version" --repo nucapstone/tidemark > /dev/null 2>&1 && sed "s/<version>/$version/g" .claude/skills/file/bump.md > "$scratch/draft.md" && echo "$scratch $version"
```

For a number, confirm the issue's author and assignees against Hard Rule 2 and read its state, since Step 1 treats a closed issue's title differently:

```bash
gh api user --jq .login
gh issue view <N> --repo nucapstone/tidemark --json author,assignees,state --jq '"\(.author.login) [\([.assignees[].login] | join(","))] \(.state)"'
```

Then write the draft with one query, which quotes the title as JSON so a title opening on a backtick still reads as YAML:

```bash
scratch=$(mktemp -d /tmp/tidemark-<N>-file.XXXXXX) && gh api graphql -F number=<N> -f query='query($number: Int!) { repository(owner: "nucapstone", name: "tidemark") { issue(number: $number) { title body labels(first: 20) { nodes { name } } blockedBy(first: 20) { nodes { number } } } } }' --jq '.data.repository.issue | "---\ntitle   : \(.title | tojson)\nlabels  : [\([.labels.nodes[].name] | join(", "))]\ndepends : [\([.blockedBy.nodes[].number | tostring] | join(", "))]\n---\n\n\(.body)"' > "$scratch/draft.md" && echo "$scratch"
```

## Step 1: Check the Draft

Run each check below over the draft and fix what it finds in the draft itself, then run the lint again until it prints `clean` or reports only candidates.

1. Run the lint from the session's worktree, which holds the draft to every check `.claude/docs/spec-writing.md` → The Checks a Spec Takes names:

   ```bash
   mise run drafts:lint <draft>
   ```

2. Settle each `long requirement` finding by reading the requirement, since the lint reports it as a candidate rather than a failure. A requirement enumerating three or more paths or conditions takes them as a nested list per `.claude/rules/writing-style.md` → Lists, whereas one carrying a single line of reasoning stays whole.
3. Run the grep recipes at `.claude/rules/writing-style.md` → Quick-Reference Checklist over the draft, then read it in full against `.claude/docs/spec-writing.md`, covering the lead, the voice a spec takes, what never appears in a spec, the cited sources, and every name `.claude/docs/taxonomy.md` governs.
4. For a spec not yet filed, look for an open issue that already plans the work before anything new is filed, since amending an issue in flight costs the user less than reading a new one:

   - Run the shared issue search over the terms naming the draft's subject, `~/.claude/decisions/bin/fleet-issues <term>...`, which lists the open issues the draft might amend
   - Read the open milestone's open issues as well, for one the search missed
   - Where one of the user's own open issues already plans the work, fold the draft into it as a body replacement through this skill rather than filing it
   - Where a teammate's issue overlaps, stop, because a teammate's issue stands as filed and the spec then cuts the overlap and names that issue in `depends`
   - Combine two or more staged drafts that plan related work into one draft before any of them files
5. Keep each `depends` entry that is an issue number or the slug of another draft in the same run, which files ahead of the spec naming it, and stop on any other slug, since a slug names a spec still under `docs/unfiled/`, which is filed through this skill before any spec that names it.
6. For an issue number, propose a shorter title in Step 2 where the issue is open and its title runs past the limit, and set the title finding aside where the issue is closed, since the pull request that closed it and the squash commit on `main` already carry that title.

## Step 2: Present the Draft

For a spec not yet filed, read the one open milestone, which the read refuses unless exactly one is open, since filing takes the open milestone:

```bash
gh api 'repos/nucapstone/tidemark/milestones?state=open' --jq 'if length == 1 then .[0].title else error("not one open milestone") end'
```

Render each draft's body exactly as it will file, then its title, each label, the open milestone for a new issue, and each blocker, as the turn's final text, with every draft of a folder rendered before any modal. For an issue number, render the difference between the current body and the draft in place of the milestone. For new issues, then raise one approval modal for the whole run per `/build` → The Approval Modal, with no option marked recommended and the blockers folded into the same answer:

- **File it** first for one spec, or **File all N** for a run of N specs, its description listing each title exactly as `--title` passes it, backticks included, and stating that each blocker the drafts declare is added with it
- **Stop here** second, which leaves every draft where it sits

An issue number proceeds to Step 3 with no modal whether its body, title, labels, or blockers change, per Hard Rule 1. A reply that reshapes a draft sends it back through Step 1 and presents the run again.

## Step 3: File or Replace

Once the modal returns its lead option, or once Step 2 renders an issue number's draft, Steps 3 through 5 run once per draft with no further ask, each spec's blockers filing ahead of the spec that names them, so a slug naming a draft in the same run takes the number its create returns. A create that still raises a permission prompt means the title the modal listed differs from the one `--title` passes, so the title wording this skill gives is set right rather than the run asking again.

Write the body the draft carries into the scratch directory, dropping the frontmatter and the blank line beneath it:

```bash
sed '1,/^---$/d' <draft> | sed '1{/^$/d;}' > <scratch>/body.md
```

For a spec not yet filed, create the issue, single-quoting the title because it backticks its code tokens, passing one `--label` per label, passing every `depends` entry the draft declares as one comma-separated `--blocked-by`, so the approved create carries its blocking edges, and reading the new number off the URL `gh` prints:

```bash
gh issue create --repo nucapstone/tidemark \
  --title '<title>' \
  --label '<emoji> <label>' \
  --milestone '<open milestone>' \
  --blocked-by <M>,<M> \
  --body-file <scratch>/body.md
```

For an issue number, replace the body as one lone `gh issue edit`, adding `--title '<title>'` where Step 1 proposed a shorter one:

```bash
gh issue edit <N> --repo nucapstone/tidemark --body-file <scratch>/body.md
```

## Step 4: Wire the Blockers

For an issue number, add a blocking edge for each `depends` entry the issue does not already carry, through `gh issue edit <N> --repo nucapstone/tidemark --add-blocked-by <M>` per `.claude/docs/issue-deps.md` → Adding a Blocker, each a lone call that needs no ask, and remove each edge whose entry the draft dropped, through `--remove-blocked-by` per Removing a Blocker in the same file.

## Step 5: Read the Issue Back

Treat the issue as unfiled until each comparison below matches the draft, and fix a mismatch through this skill before reporting.

1. Compare the body, where an empty diff means the two match:

   ```bash
   diff <(gh issue view <N> --repo nucapstone/tidemark --json body --jq .body) <scratch>/body.md
   ```

2. Compare the labels against the frontmatter and, for a new issue, the milestone against the one Step 2 read:

   ```bash
   gh issue view <N> --repo nucapstone/tidemark --json labels,milestone --jq '{labels: [.labels[].name], milestone: .milestone.title}'
   ```

3. Compare the blockers against the `depends` entries through the query at `.claude/docs/gh-retrieval.md` → Reading an Issue's Dependencies.

Then clear the local copy per `.claude/docs/git-workflow.md` → Documentation Ceremony. For a spec not yet filed, replace its slug with the new number in the `depends` of every other spec under `docs/unfiled/`, so a slug there always names a spec still unfiled, then move the spec into the scratch directory with `mv`, leaving the filed issue as the only copy. The bump issue's draft already sits there, and `bump.md` stays beside this skill for the next week. Nothing reads the scratch directory once the last draft's read-back matches, so only then rename it as junk for the sweep that clears it:

```bash
mv <scratch> <scratch>.junk
```

Report each issue's URL, its labels, its milestone, its blockers, the result of each comparison, and where the local copy went.
