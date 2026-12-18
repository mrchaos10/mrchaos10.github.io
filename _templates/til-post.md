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
#
# STRUCTURE AND STYLE (adapted from Baeldung's writing guidelines for authors,
# https://www.baeldung.com/contribution-guidelines, credited in the site footer)
# 10. Overview first: the goal and what the tutorial covers, in 2 or 3 short
#     paragraphs. Call the post a "tutorial" here.
# 11. The Problem second, and make it concrete: a small scenario with real-looking
#     data, what goes wrong and what it costs. End it with the question the rest of
#     the post answers.
# 12. Conclusion last: "In this article, we saw ..." summarising each section, then
#     the key takeaway. Call the post an "article" here. Don't just repeat the title.
# 13. Write with "we", not "you". Prefer active voice, short sentences, and one idea
#     per paragraph. Contractions are fine.
# 14. Introduce every code block, table, diagram and image with a sentence that ends
#     in a colon. No filler like "Now let's see the code" before it.
# 15. Headings in Title Case. Never put two headings in a row with no text between
#     them, and don't make a sub-section out of one paragraph and one snippet.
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
     Use ## for sections and ### for sub-sections. Keep this order:
     Overview, The Problem, The Solution, a worked example, trade-offs or when to use it, Conclusion. -->

## Overview

In this tutorial, we'll look at <the idea in one plain sentence>.

First, we'll <state the problem>. Then we'll <how the idea solves it>, <the worked example>, and <when to use it>.

## The Problem

Define only the terms a reader needs, in a sentence each.

Then set up one concrete scenario with sample data, introduced with a colon:

| Column | Column |
|--------|--------|
| value  | value  |

Say exactly what goes wrong and what it costs (time, writes, money, failures). Add a short
everyday analogy if it helps. End with the question the rest of the post answers:
"So the question is: how do we ...?"

## The Solution: <Name of the Idea>

Explain the mechanism in your own words. Introduce the diagram with a sentence ending in a colon:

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

Say who wrote about it and the situation they were in, in two or three sentences of your own,
and point readers to the original for the details. (The credit box is added automatically.)

## A Worked Example

Required. Run the scenario from The Problem through the solution: a short snippet of your own
(code, SQL or config), introduced with a colon, then its output and what changed:

```python
# your own code
```

## When to Use It, and When Not To

One sentence introducing the list, ending in a colon:

- **Good fit:** ...
- **Bad fit:** ...

## Conclusion

In this article, we saw <one sentence per main section>.

The key takeaway: <your own view in one or two sentences>.
