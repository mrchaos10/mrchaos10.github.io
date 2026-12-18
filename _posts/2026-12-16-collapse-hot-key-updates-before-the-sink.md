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

There's a bonus. Database drivers can often bundle a whole batch into one big multi-row insert, which is much cheaper than many small ones. Postgres refuses that kind of insert when the same key appears twice in it, so removing duplicates first is what makes bundling possible.

### Turning It On in Debezium

Zepto's engineering team hit this in production with the Debezium JDBC sink writing into Postgres. They built this per-batch deduplication, contributed it to Debezium, and it's now a connector setting in JDBC sink 2.7.3 and later:

```properties
# Debezium JDBC sink connector
use.reduction.buffer=true
```

Their write-up covers how they found the problem and the tuning around it, and it's worth reading in full.

## When to Use It, and When Not To

- **Good fit:** tables that hold current state, like order status, inventory counts or user profiles.
- **Bad fit:** anything that needs every step, like an audit trail or an event history. Deduplicating there would quietly throw away the history you need.
- **Check first:** duplicates only collapse if they land in the same batch, so batch size and how long the consumer waits to fill a batch matter.

## Conclusion

In this article, we saw that a CDC sink often pays for updates that are overwritten a moment later, and that keeping only the newest event per key in each batch removes that cost.

My takeaway: before paying for a bigger database, look at how much of its work comes from updates that don't survive the batch.
