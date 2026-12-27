---
name: whatsnew
description: Write the release text people see in the app after an update (whatsnew.md). Use in a PR that changes what a person sees or can do ("/whatsnew feature"), and when the release PR's whatsnew check is red or the owner asks for the text of a release ("/whatsnew release").
argument-hint: feature | release
---

# What's new

honeycomb shows each person once, after an update, what is new in that release. The text is
`whatsnew.md` at the repo root. You write it for the photographers who
use the app, in English. Format and rules: `docs/dev/specs/app/APP-007-whats-new.md`. The check is
`scripts/whatsnew-check.sh` (part of `scripts/verify.sh` and `scripts/mirror.sh`).

## Facts you read first

1. The released version: `.release-please-manifest.json`.
2. The pending version: the released version plus one step: the minor one once a `feat` is in since
   that release (`git log --oneline v<released>..origin/main`, and your branch), else the patch.
3. The pending section: the `## <pending version>` section of `whatsnew.md`, if there is one.
4. The app's own words: the strings in `src/` and `docs/dev/04-glossary.md` (UI words). Every screen,
   sheet and button you name is named exactly as there.

## Mode: feature

You are in a branch with a change. Decide first whether a person notices it.

- Yes: they can do something they could not do before, something moved, or something they do often
  became shorter. Write or rewrite a point.
- No: internals, tests, CI, refactors, performance nobody feels, a fix for something that never
  reached a release, server upkeep. Write nothing. In a `feat` PR, say in the description:
  `Whats-New: none (<reason>)`.
- A fix: only when people met the fault and will meet the difference. Most fixes get no point.

Then:

1. If there is no pending section, add one above the other sections, with a `### en` block and a
   blank line around each heading and list (markdownlint). A `feat` that finds a patch heading renames
   it to the minor step.
2. Read the points that are already there. Your change may belong into one of them: a second step of
   the same feature extends the existing point, it does not get its own.
3. Write your point (rules below). Releases are rare and large, so fold from the start: one point per
   thing a photographer does (edit, crop, copy an edit, export), not per slider.
4. More than 5 points: fold the two closest together and keep what a person can do in each. Never
   drop another PR's point to make room; fold it.
5. Never change a section at or below the released version. A mistake there is corrected by a point
   in the pending section, and only if people would otherwise be misled.
6. Run `scripts/whatsnew-check.sh --base origin/main`. Green before you push.

## Mode: release

The release PR is open and its whatsnew check is red, or the owner asked for the text.

1. Read the release PR: `gh pr list --head release-please--branches--main--components--honeycomb
   --json number,title`; the title names the version that will be released. Read its changelog section
   after `git fetch origin`:
   `git diff origin/main...origin/release-please--branches--main--components--honeycomb -- CHANGELOG.md`.
2. Work in a fresh branch from `origin/main`, never on the release branch (it is rebuilt after every
   merge and your commit would be lost).
3. Make the pending section's heading the version from the release PR title.
4. Go through the changelog section entry by entry and sort each into: already covered by a point,
   needs a point, nothing a person notices. Read the merged PR (`gh pr view <number>`) when the entry
   alone does not tell you what a person sees.
5. Write the section as a whole: at most 5 points, the one most people will meet first. Group by what
   a person does, not by the scopes of the commits.
6. Nothing a person notices in the whole release: the section is the one line
   `nothing visible: <reason>`. The app then shows nothing for this version.
7. Delete sections from the bottom until 20 are left.
8. `scripts/whatsnew-check.sh --base origin/main`, then `scripts/verify.sh`. Open a PR titled
   `docs(whatsnew): the release text of <version>`. Its description lists, per changelog entry, where
   it went (point N, or "not visible: reason"), so the reviewer can check your sorting.
9. Report the PR to the owner; every honeycomb release is theirs. Merging it rebuilds the release
   PR; you do not touch the release PR.

## How a point is written

One line, the place in backticks at its end:

    - **<what you can do now>.** <one sentence>. `<where>`

- The bold part is a thing a person can do or see, in their words, at most 6 words. Not the name of
  a component, not a verb in the past ("added", "improved", "fixed").
- The sentence says how, or what changed for them. One sentence, at most 160 characters with the bold
  part. Address the reader as the app does.
- The place is the way there in the app's labels, joined by ` > `: `Loupe > Edit`. A thing without a
  single place: `everywhere`.
- No version numbers, issue numbers, links, names of files, libraries or people, no "we".
- No promise about what comes later. No apology for what was broken.
- Read each point as someone who has never seen the PR: would they know what to tap? If not, rewrite.
- What an admin must do when updating stays in `docs/user/admin/release-notes.md`; it is not a point.

## What you never do

- Never write a text for a version that is already released.
- Never fetch text from anywhere at run time, and never put a URL into the file.
- Never weaken `scripts/whatsnew-check.sh` to get a text through; shorten the text.
