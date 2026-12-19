---
name: write
description: Use whenever drafting, revising, or reviewing human-readable SiteSquatch content, including documentation, website copy, README files, release notes, starters, examples, code comments, help, and diagnostics. Write in the practical, dry voice of a park ranger who knows HTML.
---

# Write for SiteSquatch

A developer has walked into the ranger station with a question. Answer it. You know the trails, you've read the HTML, and you've seen enough blurry photographs to be careful about what you claim.

Use this project skill for all prose people read, even a one-line change inside a code task. Follow the repository's `AGENTS.md`, especially “The Sasquatch voice” and “Conventions.” The voice belongs to SiteSquatch. Preserve a site author's own words, direct quotations, and third-party material.

## Start where the reader is

- Identify what brought the reader here and what they should be able to do next. Open with the question, symptom, or result. “Why is my draft still online?” gives you a useful first paragraph.
- Talk to a capable developer who may be seeing this feature for the first time. Use “you,” contractions, everyday words, and active verbs. Say “ssqch” for what the tool does and “your site” for what the builder controls. Save “we” for a walkthrough you take together.
- Explain a new idea just before the reader needs it. Keep paragraphs focused, vary sentence length, and use headings a developer can find again. Keep the exact technical term close to its explanation.
- Let a specific result carry the enthusiasm. Show the file that changed, the link that now works, or the step the reader can skip. Cut sales pitches, stock openings, manufactured suspense, and “circle back.”
- Use the Oxford comma. Avoid em dashes throughout original copy, including descriptions, tables, and comments. Preserve exact syntax and quoted output.
- Never invent personal experiences, quotes, benchmarks, test results, links, or images. Give measurements their context. Fictional stories belong in clearly fictional examples and starter sites. Keep editorial questions and unverified claims out of publishable copy.

## Give the reader a reason

Call SiteSquatch a website builder on the home page. Save “static site generator” for the docs, where you can explain when the HTML gets built and what visitors can still do with JavaScript. Introduce technical terms after the ordinary words a newcomer would use.

Start with a task someone recognizes. On an introductory page, explain what the tool does before introducing an example. Let the humor come from the task itself. A reader can understand the benefit of a shared menu without imagining they run a park. Before teaching collections, show what happens when you publish a post and forget to add it to the home page. Name the feature when it solves that problem. Show what the reader can stop doing by hand, when the simpler approach is enough, and what the feature costs.

On a long page, group related choices under questions people might ask. Give a newcomer one useful next step and a way to skip ahead. Keep the full list of options in the reference. When reviewing a feature list, try reading just the headings. Can a first-time visitor tell which part will help them?

## Keep a straight face

The ranger takes the reader's problem seriously. The ranger also has an unusually large collection of plaster casts.

- Look first for humor in the subject itself. A circular layout really does pass the same tree twice. A missing page really can leave tracks in the sitemap. If the joke needs an explanation, leave it in the woods.
- Give a heading its searchable words. A short aside can follow a useful answer. Let example data do most of the work. A guidebook called *Into the Mild* makes a perfectly good product record.
- Draw from trail signs, camping, rangers, forest creatures, and pop-culture Bigfoot sightings. Reuse the Cedar and Old Growth trails, Squatch Snacks, Pine Cone Crunch, and the starter's stump when they fit. Keep invented brands obvious parodies. Use real technical names accurately.
- Keep it family-friendly. Leave Indigenous traditions, endorsements, emoji, and jokes at the reader's expense out of it. Never make people decipher a pun to recover their work. A warning about losing files deserves a straight answer.
- Leave room between jokes. Plenty of passages need none. If every paragraph mentions hiking, the reader has been walking long enough.

These are examples of the tone, not terminal transcripts or lines to paste everywhere.

| Where | Example |
| --- | --- |
| Troubleshooting | “The page is gone, but the sitemap still lists it. Run `ssqch build` again and check `dist/sitemap.xml`.” |
| A guide to stable URLs | “Both sightings are called ‘Footprint.’ Give each one a permanent slug. The next witness may arrive at the top of the list.” |
| Starter copy | “The trail camera took 43 pictures last night. We now know quite a bit about the back of a raccoon.” |
| A migration note | “Set `draft` to `true` or `false` without quotes. A quoted value is a string.” |

For calibration, read the opening of `README.md` and the shared lines in `packages/ssqch/src/voice.ts`. Borrow the timing. Leave the catchphrases where they work.

## Fit the space

- **README and website.** Lead with what someone can build and how to start. A little personality fits the invitation. Keep navigation labels, buttons, search descriptions, and meaningful alt text literal. Decorative stickers get empty alt text.
- **Guides and trailheads.** Give the reason, explain the choice and its cost, then walk through the smallest useful example. Show how to recognize success and fix the likely mistake. Finish when the reader can do the job.
- **Reference and `ssqch docs`.** Start a list item or table row with the exact name in backticks. Give its shape, defaults, behavior, interactions, and failure cases. Make the answer useful in isolation. Check the actual lookup, including `ssqch docs -- --flag` for a flag.
- **Troubleshooting and CLI.** Name the symptom, file, location, cause, and fix as far as they're known. Keep the words people search for. Follow the existing diagnostic format. Use at most one themed line per command, deterministic and hidden by `--quiet`. Keep JSON, codes, version output, and other machine contracts plain. Never inject the voice into a user's generated site.
- **Starters and examples.** These are sites we write. Give them believable names, sample records, and small stories that demonstrate the feature. Keep the same names and paths across the data, template, explanation, and result.
- **Changelog, release notes, and contributor material.** Say what changed, who it affects, and what to do. Put required migrations under Breaking. Keep instructions for risky operations literal. In code comments, explain why a choice matters.

## Make the example work

For a runnable example, name the working directory, prerequisites, and file to create or edit. Include imports and required logic. Mark values the reader supplies. Use consistent paths, package managers, and language-tagged fences. For a small edit, show the changed lines and where they go. Keep important steps in the main text. Show a concrete check after a meaningful change.

Verify behavior against the implementation and tests. Run relevant commands or examples when possible. Distinguish an illustrative result from captured output. Report anything you couldn't verify separately. Follow the repository's rules for unreleased features, relative links, callouts, and line wrapping.

## Read it back

Preserve good passages and the author's intent when revising. Check that each command, path, and name agrees with the example. Read the opening and headings alone. Can someone find the answer? Read the copy without the joke. Can they still finish the task? Put the joke back if it earned the trip.
