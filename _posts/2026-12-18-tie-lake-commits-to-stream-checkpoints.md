---
layout: til
title: "Streaming Into a Data Lake Without Losing or Doubling Rows: Stamp Each Commit With Its Checkpoint"
date: 2026-12-18 17:41:00 +0530
category: Streaming
tags: [flink, hudi, kafka, data-lake, exactly-once]
takeaway: "When a stream job keeps its Kafka offsets in one place and its data in another, a crash between the two saves can lose or double a batch. Write the checkpoint ID into each lake commit, and recovery can always tell which side is ahead."
source_title: "From Batch to Streaming: Accelerating Data Freshness in Uber's Data Lake"
source_org: "Uber Engineering"
source_url: "https://www.uber.com/blog/from-batch-to-streaming-accelerating-data-freshness-in-ubers-data-lake/"
---

## Overview

In this tutorial, we'll look at a small trick that keeps a streaming job honest when it writes into a data lake: stamping every lake commit with the ID of the stream checkpoint it belongs to.

First, we'll see why a Flink job writing to a lake table keeps two separate records of progress, and how a crash between them loses or duplicates data. Then we'll see how the stamp fixes it, walk through a small simulation of both crashes, and talk about when the trick is worth it.

## The Problem

A few terms first. A **checkpoint** in Apache Flink is a saved snapshot of the job, including the Kafka **offsets** it has read up to. On a restart, Flink goes back to the last finished checkpoint. A **commit** in a lake table format like Apache Hudi is the moment new data files become visible to readers. Until the commit, those files exist but nobody sees them.

Now let's take a concrete case. A Flink job reads a `trips` topic and writes to a Hudi table. Every two minutes it takes a checkpoint and then commits the files it wrote since the last one:

| Batch | Kafka offsets | Rows | Checkpoint | Lake commit |
|---:|---|---|---:|---:|
| 1 | 0 to 1 | t1, t2 | 1 | yes |
| 2 | 2 to 3 | t3, t4 | 2 | ? |

The job has two records of progress. The checkpoint says how far we've **read**. The lake commit says what we've **written**. They're saved one after the other, in two different systems, so a crash can land in between:

- **Crash A:** checkpoint 2 finishes, then the job dies before the lake commit. On restart, Flink resumes after offset 3, so nobody re-reads t3 and t4. Their files sit uncommitted. **We lose two rows.**
- **Crash B:** the lake commit for batch 2 goes through, but checkpoint 2 fails. On restart, Flink goes back to checkpoint 1 and reads offsets 2 and 3 again. **We write t3 and t4 twice.**

Here's that gap on a timeline:

<figure class="lx-fig">
<svg viewBox="0 0 760 250" role="img" aria-labelledby="f1t">
<title id="f1t">Two separate saves, a checkpoint in Flink and a commit in the lake, with a crash between them leading to either lost rows or duplicate rows</title>
<defs>
<marker id="f1a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker>
<marker id="f1b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head-bad" d="M0,0 L10,5 L0,10 z"/></marker>
</defs>
<text class="d-th" x="20" y="24">Batch 2 (t3, t4)</text>
<rect class="d-box" x="20" y="44" width="170" height="44" rx="8"/><text class="d-t" x="36" y="64">Write files</text><text class="d-ts" x="36" y="80">not visible yet</text>
<path class="d-line" d="M196,66 L252,66" marker-end="url(#f1a)"/>
<rect class="d-kw" x="260" y="44" width="190" height="44" rx="8"/><text class="d-tk" x="276" y="64">Save checkpoint 2</text><text class="d-ts" x="276" y="80">in Flink: "read up to 3"</text>
<path class="d-line" d="M456,66 L512,66" marker-end="url(#f1a)"/>
<rect class="d-acc" x="520" y="44" width="220" height="44" rx="8"/><text class="d-t" x="536" y="64">Commit to the lake</text><text class="d-ts" x="536" y="80">in Hudi: "t3, t4 visible"</text>
<path class="d-line-bad" d="M485,96 L485,134" marker-end="url(#f1b)"/>
<text class="d-tr" x="470" y="116">crash</text>
<rect class="d-bad" x="270" y="142" width="370" height="44" rx="8"/><text class="d-t" x="286" y="162">Crash A: checkpoint saved, no commit</text><text class="d-ts" x="286" y="178">restart skips t3, t4: rows lost</text>
<rect class="d-bad" x="270" y="196" width="370" height="44" rx="8"/><text class="d-t" x="286" y="216">Crash B: commit saved, checkpoint failed</text><text class="d-ts" x="286" y="232">restart re-reads t3, t4: rows doubled</text>
<g class="d-dim"><text class="d-ts" x="20" y="166">two systems, two saves,</text><text class="d-ts" x="20" y="184">and no link between them</text></g>
</svg>
<figcaption><b>Figure 1.</b> Progress is saved twice, in two systems. Whichever one a crash interrupts, the two records disagree.</figcaption>
</figure>

It's like a shop that counts the cash drawer at closing and then writes the day's sales into a ledger. If the power cuts out between the two, the next morning nobody knows whether yesterday's sales made it into the ledger. So the question is: how do we make recovery know exactly which batches the lake already has?

## The Solution: Stamp the Checkpoint ID Into the Commit

The fix is to put a link between the two records. Each lake commit carries the ID of the checkpoint whose data it holds, stored in the commit's own metadata. Now the lake can answer "which checkpoint am I up to?" by itself.

On restart, recovery compares two numbers: the checkpoint Flink restored from, and the last checkpoint ID stamped in the lake. There are three cases:

1. **They match.** Both records agree. Carry on.
2. **The lake is behind** (crash A). The files for the restored checkpoint were written but not committed. Finish that commit instead of throwing the files away.
3. **The lake is ahead** (crash B). The lake holds a commit for a checkpoint Flink never finished. Roll that commit back, and let the replay write it again exactly once.

Here's the recovery check:

<figure class="lx-fig">
<svg viewBox="0 0 760 270" role="img" aria-labelledby="f2t">
<title id="f2t">On restart, recovery compares the restored checkpoint ID with the checkpoint ID stamped in the lake's last commit, and either carries on, finishes a pending commit, or rolls a commit back</title>
<defs><marker id="f2a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker></defs>
<rect class="d-kw" x="20" y="30" width="200" height="50" rx="8"/><text class="d-tk" x="36" y="52">Flink restored from</text><text class="d-t" x="36" y="70">checkpoint C</text>
<rect class="d-acc" x="20" y="110" width="200" height="50" rx="8"/><text class="d-t" x="36" y="132">Lake's last commit</text><text class="d-ts" x="36" y="150">metadata: checkpoint L</text>
<path class="d-line" d="M226,55 L292,110" marker-end="url(#f2a)"/>
<path class="d-line" d="M226,135 L292,122" marker-end="url(#f2a)"/>
<rect class="d-box" x="300" y="94" width="130" height="44" rx="8"/><text class="d-tb" x="316" y="121">compare L, C</text>
<path class="d-line" d="M436,104 L512,52" marker-end="url(#f2a)"/>
<path class="d-line" d="M436,116 L512,128" marker-end="url(#f2a)"/>
<path class="d-line" d="M436,128 L512,204" marker-end="url(#f2a)"/>
<rect class="d-ok" x="520" y="30" width="220" height="44" rx="8"/><text class="d-t" x="536" y="50">L = C: in step</text><text class="d-ts" x="536" y="66">carry on reading</text>
<rect class="d-wait" x="520" y="106" width="220" height="44" rx="8"/><text class="d-t" x="536" y="126">L &lt; C: lake behind</text><text class="d-ts" x="536" y="142">finish the pending commit</text>
<rect class="d-bad" x="520" y="182" width="220" height="44" rx="8"/><text class="d-t" x="536" y="202">L &gt; C: lake ahead</text><text class="d-ts" x="536" y="218">roll back, let replay rewrite</text>
<text class="d-tg" x="20" y="214">every case ends with</text>
<text class="d-tg" x="20" y="232">each row in the lake once</text>
</svg>
<figcaption><b>Figure 2.</b> With the checkpoint ID inside each commit, recovery is a plain comparison instead of a guess.</figcaption>
</figure>

Uber's data team ran into this while moving their data lake ingestion from batch Spark jobs to streaming Flink jobs writing Hudi tables. They extended Hudi's commit metadata to carry Flink checkpoint IDs, so rollbacks and failovers recover the same way every time. Their post also covers merging small files and handling skew across Kafka partitions, so it's worth reading in full.

The three-case rule above is my own simplified model of how such a recovery works, not Uber's code.

## A Worked Example

Let's simulate both crashes. Our tiny lake keeps a list of commits, each stamped with a checkpoint ID, plus files that are written but not yet visible:

```python
class Lake:
    def __init__(self):
        self.commits = []   # each: {"ckpt": id, "rows": [...]}
        self.pending = {}   # written but not visible, by checkpoint id

    def write_files(self, ckpt, rows):
        self.pending[ckpt] = rows

    def commit(self, ckpt):
        self.commits.append({"ckpt": ckpt, "rows": self.pending.pop(ckpt)})

    def rows(self):
        return [r for c in self.commits for r in c["rows"]]

    def last_ckpt(self):
        return max((c["ckpt"] for c in self.commits), default=0)
```

Recovery follows the three cases from Figure 2:

```python
def recover(lake, restored_ckpt):
    if lake.last_ckpt() < restored_ckpt and restored_ckpt in lake.pending:
        lake.commit(restored_ckpt)                  # lake behind: finish it
    lake.commits = [c for c in lake.commits         # lake ahead: roll back
                    if c["ckpt"] <= restored_ckpt]
    lake.pending.clear()                            # the rest gets replayed
```

Now let's run both crashes from The Problem:

```python
batches = {1: ["t1", "t2"], 2: ["t3", "t4"]}

# Crash A: checkpoint 2 saved, job dies before the lake commit
lake = Lake()
lake.write_files(1, batches[1]); lake.commit(1)
lake.write_files(2, batches[2])                     # crash here
recover(lake, restored_ckpt=2)
print(lake.rows())   # ['t1', 't2', 't3', 't4']

# Crash B: lake commit for batch 2 done, checkpoint 2 failed
lake = Lake()
lake.write_files(1, batches[1]); lake.commit(1)
lake.write_files(2, batches[2]); lake.commit(2)     # crash here
recover(lake, restored_ckpt=1)                      # Flink falls back to 1
lake.write_files(2, batches[2]); lake.commit(2)     # t3, t4 replayed
print(lake.rows())   # ['t1', 't2', 't3', 't4']
```

Here's how the same crashes end without the stamp:

| Crash | Without the stamp | With the stamp |
|---|---|---|
| A | t1, t2 (t3, t4 lost) | t1, t2, t3, t4 |
| B | t1, t2, t3, t4, t3, t4 | t1, t2, t3, t4 |

Both crashes end with each row exactly once. The stamp doesn't stop crashes. It just gives recovery the one fact it was missing.

## When to Use It, and When Not To

The trick matters whenever the source position and the written data live in different systems:

- **Good fit:** a stream job writing to a lake table format (Hudi, Iceberg, Delta Lake) or any store where the data commit and the read position are saved separately. Apache Iceberg's Flink sink already does a version of this: it records the last committed checkpoint ID in each table snapshot's summary.
- **Good fit:** pipelines where a lost row is expensive, like billing or payments, and a doubled one is just as bad.
- **Bad fit:** sinks where the offsets and the data are saved in one transaction already, for example writing offsets into the same database table as the rows. There's only one record, so there's nothing to line up.
- **Bad fit:** keyed upserts where writing a row twice gives the same result. Duplicates are harmless there, though crash A can still lose rows, so check that case before skipping the stamp.

## Conclusion

In this article, we saw that a streaming job writing to a lake saves its progress twice: offsets in the checkpoint, data in the lake commit. A crash between the two saves either loses a batch or writes it twice. Stamping each commit with its checkpoint ID lets recovery compare the two and finish, keep or roll back the last commit, and our simulation showed both crashes ending with every row exactly once.

The key takeaway: when two systems each hold half of the truth, store a shared ID in both, so recovery can line them up instead of guessing.
