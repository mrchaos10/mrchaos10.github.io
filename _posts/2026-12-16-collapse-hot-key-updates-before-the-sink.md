---
layout: til
title: "Collapse hot-key updates before they hit your CDC sink"
date: 2026-12-16 09:00:00 +0530
tags: [cdc, debezium, kafka, postgres]
takeaway: "If your sink only needs the latest state of a row, deduplicate by primary key inside each batch. Fewer writes, bigger batches, fewer commits."
source_title: "Debezium at Scale: An Open Source CDC Story from Zepto"
source_org: "Zepto Engineering"
source_url: "https://blog.zepto.com/debezium-at-scale-an-open-source-cdc-story-from-zepto-aa4b12e32bf7"
---

**The problem.** Zepto streams change events through Kafka into a near-real-time Postgres database using the Debezium JDBC sink connector. At peak traffic the writer instance showed a big spike in active sessions waiting on `COMMIT`, which meant replication lag, slow writes and pressure to buy a bigger database.

**What was really going on.** A single order can move through several states within milliseconds, so one batch often held four updates for the same primary key. The sink applied all four, one `INSERT ... ON CONFLICT` at a time, to land on the one state anyone cares about. Because those updates touched indexed columns like `status` and `updated_at`, Postgres couldn't use cheap HOT updates either: every intermediate state wrote a new row version and new index entries.

The obvious fix, the Postgres JDBC driver's `reWriteBatchedInserts`, failed with a `BatchUpdateException`. Postgres rejects a multi-row `INSERT ... ON CONFLICT` that contains the same key twice.

**What they did.** They added a *reduction buffer* to the sink: before writing, it collapses each batch in memory to the latest record per primary key. With duplicates gone, batched inserts work again. They contributed it upstream to Debezium, along with a Postgres `UNNEST`-based batch insert and some reselect and error-message fixes.

```properties
# Debezium JDBC sink connector, 2.7.3 or later
use.reduction.buffer=true
# tune together so batches are actually big enough to dedupe
batch.size=...
consumer.override.max.poll.records=...
consumer.override.fetch.min.bytes=...
consumer.override.fetch.max.wait.ms=...
```

**Why it works.** The work a sink does should scale with the number of *distinct keys changed*, not the number of *events*. Deduplicating per batch turns N writes for a hot key into one, and larger batches mean fewer transactions, so the commit waits drop. Zepto reports the commit spikes on the writer went away and CPU flattened, without scaling the database up.

**Where I'd use it.** Any upsert-style CDC sink where only the latest state matters: order status, account state, inventory counts. It is the wrong tool when the sink needs every intermediate change, like an audit log or event history. The broader lesson I'm keeping: before scaling the database, look at how much of its work the pipeline is creating for nothing.
