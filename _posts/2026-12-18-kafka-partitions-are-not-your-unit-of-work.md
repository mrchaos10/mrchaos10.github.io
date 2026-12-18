---
layout: til
title: "Kafka Partitions Don't Have to Be Your Unit of Work: A Look at Consumer Proxies"
date: 2026-12-18 09:00:00 +0530
category: Kafka
tags: [kafka, streaming, consumers]
takeaway: "A partition decides the order messages are stored in, not how many we can work on at once. Track which offsets are done one by one, and many messages from the same partition can be processed in parallel."
source_title: "Introducing uFowarder: The Consumer Proxy for Kafka Async Queuing"
source_org: "Uber Engineering"
source_url: "https://www.uber.com/en-GB/blog/introducing-ufowarder/"
---

## Overview

In this tutorial, we'll look at consumer proxies, a way to process Kafka messages with far more parallelism than the number of partitions allows.

We'll start with the problem: why a normal consumer group can't scale past its partition count, and how one slow message stalls everything behind it. Then we'll see how a proxy changes the model, build a small offset tracker to watch it work, and weigh the trade-offs.

## The Problem

A quick recap of the terms we need. A Kafka **topic** is split into **partitions**, and each partition is an ordered list of messages identified by an **offset**. In a **consumer group**, each partition is read by exactly one consumer at a time. When a consumer **commits** an offset, it tells Kafka that everything up to that point is handled, so a restart picks up from there.

Now let's take a concrete case. An `orders` topic has 4 partitions, and handling each message means calling a payment service that takes about 200 ms. That gives us two problems.

**Parallelism is capped by the partition count.** Only 4 consumers can do work, one per partition. Each handles about 5 messages a second, so the whole group tops out near 20 messages a second. Starting a fifth consumer changes nothing, because there's no partition left for it.

**One slow message blocks its whole partition.** If the payment call for one message hangs for 30 seconds, the consumer for that partition waits. Every message behind it waits too, and the commit can't move. This is called **head-of-line blocking**.

Here's what that looks like:

<figure class="lx-fig">
<svg viewBox="0 0 760 270" role="img" aria-labelledby="f2t">
<title id="f2t">A consumer group with four partitions and five consumers: one consumer per partition, the fifth sits idle, and a slow message blocks partition 0</title>
<defs><marker id="f2a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker></defs>
<text class="d-th" x="20" y="24">Topic: orders (4 partitions)</text>
<text class="d-th" x="330" y="24">Consumer group</text>
<rect class="d-box" x="20" y="40" width="200" height="34" rx="6"/><text class="d-t" x="34" y="62">P0</text><rect class="d-bad" x="70" y="47" width="22" height="20" rx="3"/><rect class="d-wait" x="98" y="47" width="22" height="20" rx="3"/><rect class="d-wait" x="126" y="47" width="22" height="20" rx="3"/><rect class="d-wait" x="154" y="47" width="22" height="20" rx="3"/><rect class="d-wait" x="182" y="47" width="22" height="20" rx="3"/>
<rect class="d-box" x="20" y="86" width="200" height="34" rx="6"/><text class="d-t" x="34" y="108">P1</text>
<rect class="d-box" x="20" y="132" width="200" height="34" rx="6"/><text class="d-t" x="34" y="154">P2</text>
<rect class="d-box" x="20" y="178" width="200" height="34" rx="6"/><text class="d-t" x="34" y="200">P3</text>
<path class="d-line" d="M226,57 L322,57" marker-end="url(#f2a)"/>
<path class="d-line" d="M226,103 L322,103" marker-end="url(#f2a)"/>
<path class="d-line" d="M226,149 L322,149" marker-end="url(#f2a)"/>
<path class="d-line" d="M226,195 L322,195" marker-end="url(#f2a)"/>
<rect class="d-bad" x="330" y="40" width="150" height="34" rx="6"/><text class="d-t" x="344" y="62">consumer 1</text>
<rect class="d-box" x="330" y="86" width="150" height="34" rx="6"/><text class="d-t" x="344" y="108">consumer 2</text>
<rect class="d-box" x="330" y="132" width="150" height="34" rx="6"/><text class="d-t" x="344" y="154">consumer 3</text>
<rect class="d-box" x="330" y="178" width="150" height="34" rx="6"/><text class="d-t" x="344" y="200">consumer 4</text>
<g class="d-dim"><rect class="d-wait" x="330" y="224" width="150" height="34" rx="6"/><text class="d-t" x="344" y="246">consumer 5</text></g>
<text class="d-tr" x="510" y="56">slow message at the front</text>
<text class="d-ts" x="510" y="74">everything behind it in P0 waits</text>
<text class="d-ts" x="510" y="146">at most 4 workers, because</text>
<text class="d-ts" x="510" y="164">there are only 4 partitions</text>
<text class="d-ts" x="510" y="246">no partition left: idle</text>
</svg>
<figcaption><b>Figure 1.</b> A normal consumer group. Parallelism is capped by the partition count, and one slow message stalls its whole partition.</figcaption>
</figure>

It's like a supermarket with four lanes and a rule of one cashier per lane. Hiring a fifth cashier doesn't help, and one customer with a card problem holds up the whole lane. So the question is: how do we let many workers share one partition without losing track of what's been handled?

## The Solution: A Consumer Proxy

Uber's engineers solved this with uForwarder, a shared service that sits between Kafka and the services that consume from it. They later open-sourced it. The model works in five steps:

1. **The proxy reads from Kafka.** Service teams no longer run Kafka consumers or tune their settings.
2. **It pushes each message to our service as a normal request**, over gRPC. The service answers "done" or "failed", like any API.
3. **Many messages from one partition are in flight at once.** This is how the proxy gets past the partition limit.
4. **It tracks completion offset by offset.** Messages finish out of order, so the proxy commits only up to the first offset that isn't finished yet.
5. **Stuck messages get moved aside.** Failed messages are retried, and ones that keep failing go to a **dead-letter queue**, a side topic for messages that need a human to look at them.

Uber also watches for one specific pattern: nearly everything in flight is finished, but a few stragglers at the front are holding up the commit. When the proxy sees that, it gives up on the stragglers, moves them to the dead-letter queue and lets the partition move on.

Here's the same partition flowing through a proxy:

<figure class="lx-fig">
<svg viewBox="0 0 760 290" role="img" aria-labelledby="f3t">
<title id="f3t">A consumer proxy reads one partition, sends many messages to several service instances at once, and moves a stuck message to a dead-letter queue</title>
<defs>
<marker id="f3a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head" d="M0,0 L10,5 L0,10 z"/></marker>
<marker id="f3b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head-acc" d="M0,0 L10,5 L0,10 z"/></marker>
<marker id="f3c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="d-head-bad" d="M0,0 L10,5 L0,10 z"/></marker>
</defs>
<text class="d-th" x="20" y="24">Kafka</text>
<rect class="d-box" x="20" y="96" width="170" height="44" rx="8"/><text class="d-t" x="36" y="116">P0</text><text class="d-ts" x="36" y="132">offsets 40, 41, 42 ...</text>
<path class="d-line" d="M196,118 L262,118" marker-end="url(#f3a)"/>
<text class="d-th" x="270" y="24">Consumer proxy</text>
<rect class="d-kw" x="270" y="40" width="210" height="156" rx="10"/>
<text class="d-tk" x="288" y="66">offset tracker</text>
<rect class="d-ok" x="288" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="292" y="96">40</text>
<rect class="d-bad" x="318" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="322" y="96">41</text>
<rect class="d-ok" x="348" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="352" y="96">42</text>
<rect class="d-ok" x="378" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="382" y="96">43</text>
<rect class="d-acc" x="408" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="412" y="96">44</text>
<rect class="d-acc" x="438" y="80" width="26" height="22" rx="3"/><text class="d-ts" x="442" y="96">45</text>
<text class="d-ts" x="288" y="126">green: done   red: stuck</text>
<text class="d-ts" x="288" y="144">blue: in flight</text>
<text class="d-tg" x="288" y="176">safe to commit: 40</text>
<path class="d-line-acc" d="M486,80 L562,58" marker-end="url(#f3b)"/>
<path class="d-line-acc" d="M486,104 L562,106" marker-end="url(#f3b)"/>
<path class="d-line-acc" d="M486,128 L562,154" marker-end="url(#f3b)"/>
<text class="d-th" x="570" y="24">Service instances (gRPC)</text>
<rect class="d-acc" x="570" y="40" width="170" height="34" rx="6"/><text class="d-t" x="584" y="62">instance 1</text>
<rect class="d-acc" x="570" y="88" width="170" height="34" rx="6"/><text class="d-t" x="584" y="110">instance 2</text>
<rect class="d-acc" x="570" y="136" width="170" height="34" rx="6"/><text class="d-t" x="584" y="158">instance 3</text>
<path class="d-line-bad" d="M331,200 L331,232" marker-end="url(#f3c)"/>
<rect class="d-bad" x="270" y="238" width="210" height="36" rx="8"/><text class="d-t" x="288" y="261">dead-letter queue: 41</text>
<text class="d-ts" x="500" y="252">after retries fail, 41 moves aside</text>
<text class="d-ts" x="500" y="270">and the commit can move past it</text>
</svg>
<figcaption><b>Figure 2.</b> With a proxy, one partition feeds many service instances at once. The tracker only commits up to the first offset that isn't finished.</figcaption>
</figure>

In the supermarket picture, customers now take a number and any free cashier calls the next one. A board shows which numbers have been served, and the shop can only say "served up to 41" once number 41 itself is done.

## Tracking Offsets That Finish Out of Order

The offset tracker is the heart of the proxy, so let's build a small one. The rule is simple: an offset can be committed only once it and every offset before it are finished:

```python
class OffsetTracker:
    def __init__(self, first_offset):
        self.committed = first_offset - 1   # everything up to here is handled
        self.done = set()                   # finished, but waiting on a gap

    def ack(self, offset):
        self.done.add(offset)
        # slide the commit forward while the next offset is finished
        while self.committed + 1 in self.done:
            self.committed += 1
            self.done.remove(self.committed)
```

Now let's say seven workers pick up offsets 40 to 46 at the same time, and the payment call for offset 41 is slow. The commit moves like this:

| Step | Finished        | Safe to commit up to |
|-----:|-----------------|---------------------:|
| 1    | 40              | 40                   |
| 2    | 42, 43, 44      | 40                   |
| 3    | 45, 46          | 40                   |
| 4    | 41 (finally)    | 46                   |

We can check it with the tracker:

```python
tracker = OffsetTracker(first_offset=40)
for offset in [40, 42, 43, 44, 45, 46]:
    tracker.ack(offset)
print(tracker.committed)   # 40, because 41 is still running

tracker.ack(41)            # 41 finishes, or is moved to the dead-letter queue
print(tracker.committed)   # 46
```

Six of seven messages were finished at step 3, yet the commit couldn't move. Moving 41 to the dead-letter queue counts as finishing it, which is exactly how the proxy unblocks the partition.

## The Trade-offs

A proxy solves the scaling problem, but it brings costs we need to plan for.

**Duplicates after a crash.** If the proxy crashes at step 3, Kafka still has 40 as the last commit, so offsets 42 to 46 are delivered again on restart. Handlers need to be safe to run twice (idempotent). One common way is to record each handled message in the same transaction as the real work, and skip repeats:

```sql
-- processed_messages has a primary key on (topic, kafka_partition, kafka_offset)
-- run this inside the same transaction as the business update
INSERT INTO processed_messages (topic, kafka_partition, kafka_offset)
VALUES ('orders', 0, 42)
ON CONFLICT DO NOTHING;
-- 0 rows inserted means we've seen this message before: skip the work
```

**Ordering.** Kafka keeps messages in order within a partition, and parallel processing gives that up. If the order of events for the same customer or account matters, this model needs extra care. This point is my own, not something Uber's post covers.

**One more system to run.** We're swapping a client library for a shared service with its own scaling, limits and failure modes.

## When to Use It, and When Not To

The fit depends on how slow and how independent each message is:

- **Good fit:** queue-style work where each message stands alone and handling it is slow, like calling an external API, sending notifications or enriching records.
- **Bad fit:** stream processing where strict order matters, or work so fast that the extra network hop costs more than it saves.

## Conclusion

In this article, we saw that a consumer group ties parallelism to the partition count and lets one slow message stall a whole partition. A consumer proxy breaks that link by pushing messages to services as requests and committing only up to the first unfinished offset, with a dead-letter queue for messages that won't finish.

The key takeaway: a partition is a unit of ordering and storage, not necessarily the unit of work. When consumers are slow, more partitions isn't the only fix.
