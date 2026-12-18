---
# Copy this file to _posts/YYYY-MM-DD-short-slug.md (the date in the file name is the post date).
# Files in _templates/ are never published.
#
# WRITE IT IN YOUR OWN WORDS (read before every post)
# 1. Read the source fully, then close it and write from your own understanding.
#    Reopen it only to check facts (names, settings, numbers), never to borrow wording.
# 2. Don't copy sentences, and don't follow the source's paragraph order or headings.
#    If an exact phrase really matters, quote it in "quotation marks" and name who said it.
# 3. Write for a junior engineer: explain each term the first time you use it,
#    and give one everyday analogy or small example of your own.
# 4. Facts are fine to use (a setting name, a version, a result), with credit.
#    Don't reuse the source's diagrams, images or code samples.
# 5. Add something that's yours: when the idea fits, when it doesn't, what you'd do.
# 6. Always fill in the source fields below. The page shows them as a credit line.
# 7. Before committing, read your draft next to the source. If any sentence sounds
#    like theirs, rewrite it.
#
# REQUIRED IN EVERY POST: AT LEAST ONE DIAGRAM AND ONE WORKED EXAMPLE
# 8. Draw at least one original diagram as inline SVG inside <figure class="lx-fig">
#    (see the starter under "How It Works" below). Use the d-* classes so it follows
#    the light and dark theme. Never copy or trace the source's diagrams.
# 9. Add a "Worked Example" section: small sample data (a table) plus a short code,
#    SQL or config snippet you wrote yourself, with the output, so a reader can follow
#    the idea step by step.
layout: til
title: "The idea, as a plain claim in your own words"
date: YYYY-MM-DD 09:00:00 +0530
category: Kafka   # one of: Kafka, Change Data Capture, Streaming, Data Platforms, Databases (or a new one)
tags: [cdc, kafka]
takeaway: "The one sentence you want a reader to remember."
source_title: "Exact title of the article you learned from"
source_org: "Company or team that published it"
source_url: "https://..."
---

<!-- Section headings are numbered automatically (1., 2., 2.1.) and listed in the Contents sidebar.
     Use ## for sections and ### for sub-sections. Keep Overview first and Conclusion last. -->

## Overview

One sentence on the idea, no jargon. Then one line: "In this article, we'll ..." saying what the reader will learn.

## An Everyday Picture

Your own analogy or small example that a junior engineer would get straight away.

## How It Works

Explain the real mechanism. Define each term the first time it appears.
Add sub-sections with ### if it helps. A short code or config block of your own is welcome;
never paste the source's code.

<!-- Required: at least one diagram. Starter (copy, rename the ids, then edit).
     Classes: boxes d-box d-acc d-kw d-ok d-bad d-wait, faded group d-dim,
     arrows d-line d-line-acc d-line-bad with heads d-head d-head-acc d-head-bad,
     text d-t d-tb d-th d-ts d-tk d-tg d-tr. Keep the figure free of blank lines. -->
<figure class="lx-fig">
<svg viewBox="0 0 760 140" role="img" aria-labelledby="fig1-title">
<title id="fig1-title">Describe what the diagram shows in one sentence</title>
<defs><marker id="fig1-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker></defs>
<rect class="d-box" x="20" y="50" width="200" height="44" rx="8"/><text class="d-t" x="36" y="77">Source</text>
<path class="d-line" d="M226,72 L292,72" marker-end="url(#fig1-arrow)"/>
<rect class="d-kw" x="300" y="50" width="200" height="44" rx="8"/><text class="d-tk" x="316" y="77">The idea</text>
<path class="d-line" d="M506,72 L572,72" marker-end="url(#fig1-arrow)"/>
<rect class="d-acc" x="580" y="50" width="160" height="44" rx="8"/><text class="d-t" x="596" y="77">Result</text>
</svg>
<figcaption><b>Figure 1.</b> One sentence on what to notice.</figcaption>
</figure>

## A Worked Example

Required. Walk through one small, concrete case: a table of sample data, then a short
snippet of your own (code, SQL or config) and its output. Show the before and after.

## Where I Came Across It

Two or three sentences on who wrote about it and the situation they were in, in your words.
Point readers to the original for the details. (The credit box at the end is added automatically.)

## When to Use It, and When Not To

- **Good fit:** ...
- **Bad fit:** ...

## Conclusion

"In this article, we saw ..." in one or two sentences, then your own takeaway.
