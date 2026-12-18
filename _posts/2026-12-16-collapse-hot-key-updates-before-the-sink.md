---
layout: til
title: "Only the Last Update Matters: Cutting CDC Writes Before They Reach the Database"
date: 2026-12-16 09:00:00 +0530
category: Change Data Capture
tags: [cdc, debezium, kafka, postgres]
takeaway: "When a table only stores the current state of each row, the pipeline can drop the in-between updates before writing. The database does less work and ends up in the same place."
source_title: "Debezium at Scale: An Open Source CDC Story from Zepto"
source_org: "Zepto Engineering"
source_url: "https://blog.zepto.com/debezium-at-scale-an-open-source-cdc-story-from-zepto-aa4b12e32bf7"
---

## Overview

In this tutorial, we'll look at a simple way to cut the write load of a change data capture (CDC) pipeline: collapsing repeated updates to the same row before they reach the target database.

First, we'll pin down the problem with a small batch of real-looking events. Then we'll see how keeping only the latest event per key solves it, how to turn this on in Debezium's JDBC sink, and when it's safe to use.

## The Problem

**Change data capture** means reading every insert, update and delete from a source database and publishing each one as an event, usually to Kafka. Debezium is a popular tool for this. On the other side, a **sink connector** reads those events in batches and writes them into a target database, such as Postgres.

Let's take an `orders` table where each row holds the current status of one order. A busy order can change status several times in a few seconds, so a single batch pulled from Kafka often looks like this:

| Offset | order_id | status    |
|-------:|---------:|-----------|
| 500    | 101      | ordered   |
| 501    | 101      | packed    |
| 502    | 102      | ordered   |
| 503    | 101      | shipped   |
| 504    | 102      | packed    |
| 505    | 101      | delivered |

A plain sink writes all six events, one after another. Order 101 is written four times, and three of those writes are overwritten a moment later. Each one still costs the database a full write, index updates and a commit. Multiply that by every hot row, and the target database spends much of its time on work that doesn't survive the batch.

There's a second cost. Drivers can usually bundle a batch into one multi-row upsert, which is far cheaper than many small statements. Postgres refuses that bundle when the same key appears twice in it:

```sql
INSERT INTO orders (order_id, status)
VALUES (101, 'ordered'), (101, 'packed'), (102, 'ordered')
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;

-- ERROR:  ON CONFLICT DO UPDATE command cannot affect row a second time
```

So the sink falls back to slower, row-by-row writes exactly when the load is highest.

Think of a register that shows where each parcel is right now. If a helper hands us four slips for the same parcel in one stack, copying all four and crossing out three is wasted effort. We'd keep the newest slip and write once. That's the question for the rest of this tutorial: how do we make the sink do the same?

## The Solution: Keep Only the Latest Event per Key

Since the target table only stores current state, the sink can **collapse each batch before writing**: for every primary key, keep only the newest event and drop the rest. The table ends up exactly where it would have been, with far fewer writes.

Here's what that does to our batch:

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

The logic fits in a few lines. Events arrive in offset order, so a newer event for the same key simply replaces the older one:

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

Six events go in and two rows come out. In this sketch, a delete fits the same way: if the newest event for a key is a delete, we delete that row once.

Because every key now appears only once, the bundled upsert that failed earlier goes through:

```sql
INSERT INTO orders (order_id, status)
VALUES (101, 'delivered'), (102, 'packed')
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;
```

## Enabling It in the Debezium JDBC Sink

Zepto's engineering team hit this problem in production with the Debezium JDBC sink writing into Postgres. They built per-batch deduplication, contributed it to Debezium, and it's now a connector setting in JDBC sink 2.7.3 and later:

```properties
# Debezium JDBC sink connector
use.reduction.buffer=true
```

Duplicates only collapse when they land in the same batch, so batch size and how long the consumer waits to fill a batch decide how much this saves. Zepto's write-up covers how they found the problem and the tuning around it, and it's worth reading in full.

## When to Use It, and When Not To

This technique depends entirely on what the target table means:

- **Good fit:** tables that hold current state, like order status, inventory counts or user profiles.
- **Bad fit:** anything that needs every step, like an audit trail or an event history. Deduplicating there would quietly throw away the history we need.
- **Check first:** how often the same key repeats within one batch. If keys rarely repeat, the savings are small.

## Conclusion

In this article, we saw how hot rows make a CDC sink pay for updates that are overwritten almost immediately, and how that also blocks bundled upserts in Postgres. Keeping only the newest event per primary key in each batch removes both costs, and Debezium's JDBC sink offers it as a single setting.

The key takeaway: before paying for a bigger database, it's worth measuring how much of its work comes from updates that don't survive the batch.
