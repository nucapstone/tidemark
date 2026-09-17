# The Class

*Tidemark* is the semester project for DS5500, the Data Science Capstone at Northeastern University's Roux Institute, taught in fall 2026 on Thursday evenings. This file holds how the class relates to the project, how the class notes are read, what the deliverables are, and what stays local, and nothing in it changes the fact that the repository is positioned as an evergreen research repository first.

| **Fact** | **Value** |
|---|---|
| Class notes | `nucapstone/fall-2026`, the syllabus, schedule, guidance, and project list, read off GitHub with `gh` and never cloned |
| Assignment mechanics | The separate `ds5500` workspace, not here |
| The repository | `nucapstone/tidemark`, created directly under the organization as a private repository with the user, their teammates, and the instructor's two accounts as collaborators, rather than through the class's group assignment |
| What that means | No classroom marker file, no autograde workflow, no feedback branch, and a push to `main` is a merge like any other rather than a graded submission |

## Reading the Class Notes

The notes are never cloned, because a clone drifts from the version the instructor edits and there is nothing to commit to it, so the schedule, the guidance, and the project list are read at the start of any planning session rather than recalled.

1. List what the repository carries:

   ```bash
   gh api repos/nucapstone/fall-2026/contents/docs --jq '.[].name'
   ```

2. Read the file the task needs:

   ```bash
   gh api repos/nucapstone/fall-2026/contents/docs/schedule.md --jq '.content' | base64 -d
   gh api repos/nucapstone/fall-2026/contents/docs/guidance.md --jq '.content' | base64 -d
   ```

| **File** | **Carries** |
|---|---|
| The schedule | The due dates |
| The guidance | Each deliverable and what it must contain |
| The project list | The stakeholder's own description of the problem |

## The Deliverables

Each item enters the repository only when the instructor asks, drafted first under the parent-level `docs/class/` and carrying the `🐟 classroom` label when it lands as its own issue, so the notes keep the coursework apart from the research.

| **Deliverable** | **Holds** | **Due** |
|---|---|---|
| `proposal.md` | The project name, the team, the stakeholder, the story, the data, the capstone goal, and an EDA figure with the code that recreates it | A v1 in the fourth week, a v2 in the eighth |
| `plan.md` | The technical approach, the milestones with roles and responsibilities, the timeline, the risks, the stakeholder involvement, and the plan for the site | With the proposal |
| `bio.md` | A professional bio of fifty words per teammate | Early |
| The site under `docs/` | The front-facing description of the project, its findings, and its challenges, which the video presentations present from | Throughout, final at submission |
| The reproducibility check | The instructor clones the repository and reproduces the major results from the README | Late in the semester |
| The research report | The structure the guidance's report guide gives | Final submission |

The repository's own README, the release notes, and the site are what the class reads at every checkin, so each is kept current as a matter of the research rather than of the coursework.

## The LLM Policy

The class's policy binds every line an agent writes, and the full policy lives at `docs/llm-policy.md` in the class repository.

| **Line** | **What It Binds** |
|---|---|
| *"Don't trust; verify"* | Every claim is checked against an authoritative source, and every choice a script makes is one the team can explain in a code walk |
| *"Own what you submit"* | Nothing that reads as generated filler ships, and the branch-and-PR flow with clear, well-explained pull requests is the collaboration the class asks for |

## Checkins

A checkin is a five-minute update, and the weekly release exists to produce exactly what it covers, because the release notes group the week's pull requests by label, the closed milestone lists the issues that shipped, and the open milestone lists what the team committed to next.

| **The Update Covers** | **Read From** |
|---|---|
| Progress toward the project's goals | The week's release body, `gh release view <version> --repo nucapstone/tidemark --json body -q .body` |
| Stakeholder feedback and any unanticipated challenge with its plan | The conversation, noted in `docs/class/` |
| The major pull requests since the previous checkin | The release notes |
| The issues the team is discussing | The open milestone and the open issues |
| The reproducibility status | A fresh clone running the README's quickstart before the checkin |

Notebooks are discouraged as the thing shown, and the checkin after the peer-review round also summarizes the feedback received and what changed in response.

## What Stays Local

The roles conversation, the proposal and plan drafts, the checkin cadence, and any other artifact that exists because the class asks for it lives under the parent-level `docs/class/` and never enters the repository on its own, so the tracker, the release notes, and the site read as a research project's.
