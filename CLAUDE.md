# Notes for Claude

Standing instructions from the repository owner for work in this project.

## Merge to `main` before sending an APK

**The instruction (owner, 2026-11-30):** "for this project always merge to main before sending APK".

**Why it was given:** that day an APK built from `main` was installed over a build that came from
unmerged redesign branches (draft PRs #8 to #15), and the Log button, the calendar update and more
seemed to disappear. `main` had simply never contained them.

**How I read it (my interpretation, not the owner's words):**

- When the owner asks for an APK, or one is about to be sent, the work it is for goes into `main`
  first. This instruction is the go-ahead for that merge; it still waits for the pull request's
  checks to pass.
- The APK to send is the one the `main` build publishes: `habit-lab.apk` on the `latest` release
  (<https://github.com/MrQvizt/habitlab/releases/tag/latest>). Wait for the `build` job on `main`,
  download that file, check it against the release's checksum, then send it. Do not send an APK
  built locally or from a branch.
- Before merging, look for other open pull requests or branches holding work that is not in `main`
  (`git branch -r`, the PR list). If the build on the owner's phone may have come from one of them,
  say so and ask before replacing it.
