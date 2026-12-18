---
layout: til
title: "Only the last update matters: cutting CDC writes before they reach the database"
date: 2026-12-16 09:00:00 +0530
category: Change Data Capture
tags: [cdc, debezium, kafka, postgres]
takeaway: "When a table only stores the current state of each row, the pipeline can drop the in-between updates before writing. The database does less work and ends up in the same place."
source_title: "Debezium at Scale: An Open Source CDC Story from Zepto"
source_org: "Zepto Engineering"
source_url: "https://blog.zepto.com/debezium-at-scale-an-open-source-cdc-story-from-zepto-aa4b12e32bf7"
---

## Overview

If a target table only keeps the *latest* state of each row, there's no need to write every state the row passed through on the way there.

In this article, we'll look at why busy rows make change data capture (CDC) pipelines expensive, how collapsing a batch before writing fixes it, and when that trick is safe to use.

## An Everyday Picture

Think of a parcel tracker. A parcel can go from "ordered" to "packed" to "shipped" to "delivered" within a few seconds. Now imagine a helper hands you a stack of slips every few seconds, and your job is to keep a register that shows where each parcel is *right now*.

If one stack has all four slips for the same parcel, copying all four into the register and crossing out three of them is wasted effort. You'd flip through the stack, keep the newest slip for each parcel, and write once.

## How CDC Writes Reach the Database

A few terms first:

- **Change data capture (CDC)** means reading every insert, update and delete from a source database and turning them into events. Debezium is a popular tool for this, and it usually publishes those events to Kafka.
- A **sink connector** reads those events in batches and writes them into a target database.

Now picture a busy row, like an order changing status. It can show up several times in the same batch. Each copy costs the target database a full write, index updates and a commit, even though only the last copy survives.

## Collapsing the Batch Before the Write

The fix is to **collapse the batch first**: keep only the newest event per primary key, then write. The database does one write per row instead of one per event.

<figure class="lx-fig">
<svg viewBox="0 0 760 320" role="img" aria-labelledby="f1t">
<title id="f1t">Six change events for two orders are reduced to two writes, one per order</title>
<defs><marker id="f1a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker></defs>
<text class="d-th" x="20" y="26">One batch from Kafka</text>
<text class="d-ts" x="20" y="44">6 events, in offset order</text>
<g class="d-dim"><rect class="d-box" x="20" y="58" width="210" height="30" rx="6"/><text class="d-t" x="34" y="78">#101  ordered</text></g>
<g class="d-dim"><rect class="d-box" x="20" y="96" width="210" height="30" rx="6"/><text class="d-t" x="34" y="116">#101  packed</text></g>
<g class="d-dim"><rect class="d-box" x="20" y="134" width="210" height="30" rx="6"/><text class="d-t" x="34" y="154">#102  ordered</text></g>
<g class="d-dim"><rect class="d-box" x="20" y="172" width="210" height="30" rx="6"/><text class="d-t" x="34" y="192">#101  shipped</text></g>
<rect class="d-ok" x="20" y="210" width="210" height="30" rx="6"/><text class="d-tb" x="34" y="230">#102  packed</text><text class="d-tg" x="168" y="230">latest</text>
<rect class="d-ok" x="20" y="248" width="210" height="30" rx="6"/><text class="d-tb" x="34" y="268">#101  delivered</text><text class="d-tg" x="168" y="268">latest</text>
<path class="d-line" d="M240,168 L292,168" marker-end="url(#f1a)"/>
<rect class="d-kw" x="300" y="122" width="180" height="92" rx="10"/>
<text class="d-tk" x="318" y="150">reduction buffer</text>
<text class="d-ts" x="318" y="172">keep the newest event</text>
<text class="d-ts" x="318" y="190">for each primary key</text>
<path class="d-line-acc" d="M490,168 L542,168" marker-end="url(#f1a)"/>
<text class="d-th" x="550" y="26">Writes to Postgres</text>
<text class="d-ts" x="550" y="44">one row per order</text>
<rect class="d-acc" x="550" y="128" width="190" height="30" rx="6"/><text class="d-tb" x="564" y="148">#101  delivered</text>
<rect class="d-acc" x="550" y="176" width="190" height="30" rx="6"/><text class="d-tb" x="564" y="196">#102  packed</text>
<text class="d-ts" x="20" y="306">Faded events are overwritten later in the same batch, so they are never written.</text>
</svg>
<figcaption><b>Figure 1.</b> Without the buffer the sink makes 6 writes. With it, it makes 2, and the table ends up the same.</figcaption>
</figure>


There's a bonus. Database drivers can often bundle a whole batch into one big multi-row insert, which is much cheaper than many small ones. Postgres refuses that kind of insert when the same key appears twice in it, so removing duplicates first is what makes bundling possible.

### Turning It On in Debezium

Zepto's engineering team hit this in production with the Debezium JDBC sink writing into Postgres. They built this per-batch deduplication, contributed it to Debezium, and it's now a connector setting in JDBC sink 2.7.3 and later:

```properties
# Debezium JDBC sink connector
use.reduction.buffer=true
```

Their write-up covers how they found the problem and the tuning around it, and it's worth reading in full.

## A Worked Example

Let's run one small batch through by hand, then see why Postgres cares.

### The Batch

Say the sink pulls these six events from Kafka in one go:

| Offset | order_id | status    |
|-------:|---------:|-----------|
| 500    | 101      | ordered   |
| 501    | 101      | packed    |
| 502    | 102      | ordered   |
| 503    | 101      | shipped   |
| 504    | 102      | packed    |
| 505    | 101      | delivered |

Without deduplication, that's six writes. Order 101 alone is written four times, and three of those writes are thrown away a moment later.

### Collapsing It in a Few Lines

Here's the idea in plain Python. Events arrive in offset order, so a later event for the same key simply replaces the earlier one:

```python
batch = [
    {"offset": 500, "order_id": 101, "status": "ordered"},
    {"offset": 501, "order_id": 101, "status": "packed"},
    {"offset": 502, "order_id": 102, "status": "ordered"},
    {"offset": 503, "order_id": 101, "status": "shipped"},
    {"offset": 504, "order_id": 102, "status": "packed"},
    {"offset": 505, "order_id": 101, "status": "delivered"},
]

latest = {}
for event in batch:                       # oldest to newest
    latest[event["order_id"]] = event     # newer event wins

rows = list(latest.values())
print([(r["order_id"], r["status"]) for r in rows])
# [(101, 'delivered'), (102, 'packed')]
```

Six events in, two rows out. In this sketch a delete fits in the same way: if the newest event for a key is a delete, you delete that row once.

### Why Postgres Needs This for Bundled Writes

Now try sending the raw batch as one multi-row upsert:

```sql
INSERT INTO orders (order_id, status)
VALUES (101, 'ordered'), (101, 'packed'), (102, 'ordered')
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;

-- ERROR:  ON CONFLICT DO UPDATE command cannot affect row a second time
```

Postgres won't touch the same row twice inside one statement, because it can't tell which value you meant to keep. After collapsing, every key appears once, so the bundled write goes through:

```sql
INSERT INTO orders (order_id, status)
VALUES (101, 'delivered'), (102, 'packed')
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;
```

## When to Use It, and When Not To

- **Good fit:** tables that hold current state, like order status, inventory counts or user profiles.
- **Bad fit:** anything that needs every step, like an audit trail or an event history. Deduplicating there would quietly throw away the history you need.
- **Check first:** duplicates only collapse if they land in the same batch, so batch size and how long the consumer waits to fill a batch matter.

## Conclusion

In this article, we saw that a CDC sink often pays for updates that are overwritten a moment later, and that keeping only the newest event per key in each batch removes that cost.

My takeaway: before paying for a bigger database, look at how much of its work comes from updates that don't survive the batch.
