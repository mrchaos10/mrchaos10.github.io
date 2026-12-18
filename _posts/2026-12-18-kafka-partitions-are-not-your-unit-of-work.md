---
layout: til
title: "Kafka partitions don't have to be your unit of work: a look at consumer proxies"
date: 2026-12-18 09:00:00 +0530
category: Kafka
tags: [kafka, streaming, consumers]
takeaway: "A partition decides the order messages are stored in, not how many you can work on at once. Track which offsets are done one by one, and you can process many messages from the same partition in parallel."
source_title: "Introducing uFowarder: The Consumer Proxy for Kafka Async Queuing"
source_org: "Uber Engineering"
source_url: "https://www.uber.com/en-GB/blog/introducing-ufowarder/"
---

## Overview

With a normal Kafka consumer, the number of partitions caps how much work you can do in parallel. A consumer proxy breaks that link by handing out messages one at a time and keeping its own record of which ones are finished.

In this article, we'll start with how a normal consumer works, see where the partition limit hurts, and then walk through what a consumer proxy changes and what it costs.

## An Everyday Picture

Picture a supermarket with four checkout lanes, and a rule that each lane has exactly one cashier. On a busy day you can't open a fifth lane, so hiring more cashiers doesn't help. Worse, if one customer at the front of a lane has a problem with their card, everyone behind them waits.

Now imagine a different shop. Customers take a number, and any free cashier calls the next number. Ten cashiers can serve one queue. A stuck customer is moved aside to a help desk, and everyone else keeps moving. The shop just keeps a board showing which numbers have been served.

That second shop is the consumer proxy idea.

## How a Normal Kafka Consumer Works

- A Kafka **topic** is split into **partitions**. Each partition is an ordered list of messages, and each message has a position number called an **offset**.
- In a **consumer group**, each partition is read by only one consumer at a time. Four partitions means at most four consumers doing work, however many you start.
- When a consumer **commits** an offset, it is telling Kafka: "everything up to here is handled". If it crashes, the next consumer starts from the last commit.

## Where the Partition Limit Hurts

That model works well when handling a message is quick. It hurts when each message means a slow call to a database or another service:

- **You can't add more workers than partitions.** Extra consumers in the group just sit idle.
- **One bad message holds up the rest.** A slow or broken message at the front blocks the commit for everything behind it. This is called **head-of-line blocking**.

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


## What a Consumer Proxy Changes

Uber's answer is a shared service that sits between Kafka and the teams that consume from it. They built it as uForwarder and later open-sourced it.

1. **The proxy reads from Kafka.** Service teams no longer run Kafka consumers or tune their settings.
2. **It pushes each message to your service as a normal request** (over gRPC). Your service just answers "done" or "failed", like any API.
3. **Many messages from one partition are in flight at once.** That is how you get past the partition limit.
4. **It tracks completion offset by offset.** Because messages finish out of order, the proxy only commits up to the first offset that isn't done yet. Like the board in the shop: you can only say "served up to number 41" once 41 itself is served.
5. **Stuck messages get moved aside.** Failed messages are retried, and ones that keep failing go to a **dead-letter queue**, a side topic for messages that need a human to look at them.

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
<text class="d-th" x="570" y="24">Your service (gRPC)</text>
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

### Spotting Head-of-Line Blocking

Uber also watches for one pattern: almost everything in flight is done, but a few stragglers at the front are holding up the commit. When it sees that, it gives up on the stragglers, moves them to the dead-letter queue and lets the partition move on.

## A Worked Example

Let's build a tiny version of the offset tracker to see how the commit moves when messages finish out of order.

### The Tracker

The rule is simple: you may only commit an offset once it and every offset before it are finished.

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

### Messages Finishing Out of Order

Seven workers pick up offsets 40 to 46 at the same time. Offset 41 calls a payment service that's having a bad day:

| Step | Finished        | Safe to commit up to |
|-----:|-----------------|---------------------:|
| 1    | 40              | 40                   |
| 2    | 42, 43, 44      | 40                   |
| 3    | 45, 46          | 40                   |
| 4    | 41 (finally)    | 46                   |

```python
tracker = OffsetTracker(first_offset=40)
for offset in [40, 42, 43, 44, 45, 46]:
    tracker.ack(offset)
print(tracker.committed)   # 40, because 41 is still running

tracker.ack(41)            # 41 finishes, or is moved to the dead-letter queue
print(tracker.committed)   # 46
```

Six of seven messages were done at step 3, yet the commit couldn't move. That's head-of-line blocking in one table. Moving 41 to the dead-letter queue counts as finishing it, which is why the proxy can unblock the partition.

### Making the Handler Safe to Run Twice

If the proxy crashes at step 3, Kafka still has 40 as the last commit. On restart, 42 to 46 are delivered again. One common fix is to record each message you've handled and skip repeats, in the same transaction as the real work:

```sql
-- processed_messages has a primary key on (topic, kafka_partition, kafka_offset)
-- run this inside the same transaction as the business update
INSERT INTO processed_messages (topic, kafka_partition, kafka_offset)
VALUES ('orders', 0, 42)
ON CONFLICT DO NOTHING;
-- 0 rows inserted means you've seen this message before: skip the work
```

## The Trade-offs

- **Duplicates after a crash.** If offset 41 is stuck but 42 to 60 are done, the commit stays at 40. A crash means 42 to 60 get delivered again. Your handler has to be safe to run twice on the same message (idempotent).
- **Ordering.** Kafka keeps messages in order within a partition. Processing them in parallel gives that up. If the order of events for the same customer or account matters to you, this model needs extra care. That point is my own, not something Uber's post covers.
- **One more system to run.** You are swapping a client library for a shared service with its own scaling, limits and failure modes.

## When to Use It, and When Not To

- **Good fit:** queue-style work where each message is independent and handling it is slow, like calling an external API, sending notifications or enriching records.
- **Bad fit:** stream processing where strict order matters, or where handling a message is so fast that the extra network hop costs more than it saves.

## Conclusion

In this article, we saw that a consumer group ties parallelism to partition count, and that a consumer proxy unties them by tracking completion per offset.

My takeaway: a partition is a unit of ordering and storage. It doesn't have to be the unit of work. When consumers are slow, the fix isn't always more partitions.
