---
layout: til
title: "Kafka partitions don't have to be your unit of work: a look at consumer proxies"
date: 2026-12-18 09:00:00 +0530
tags: [kafka, streaming, consumers]
takeaway: "A partition decides the order messages are stored in, not how many you can work on at once. Track which offsets are done one by one, and you can process many messages from the same partition in parallel."
source_title: "Introducing uFowarder: The Consumer Proxy for Kafka Async Queuing"
source_org: "Uber Engineering"
source_url: "https://www.uber.com/en-GB/blog/introducing-ufowarder/"
---

## The idea in one line

With a normal Kafka consumer, the number of partitions caps how much work you can do in parallel. A consumer proxy breaks that link by handing out messages one at a time and keeping its own record of which ones are finished.

## An everyday picture

Picture a supermarket with four checkout lanes, and a rule that each lane has exactly one cashier. On a busy day you can't open a fifth lane, so hiring more cashiers doesn't help. Worse, if one customer at the front of a lane has a problem with their card, everyone behind them waits.

Now imagine a different shop. Customers take a number, and any free cashier calls the next number. Ten cashiers can serve one queue. A stuck customer is moved aside to a help desk, and everyone else keeps moving. The shop just keeps a board showing which numbers have been served.

That second shop is the consumer proxy idea.

## First, how a normal Kafka consumer works

- A Kafka **topic** is split into **partitions**. Each partition is an ordered list of messages, and each message has a position number called an **offset**.
- In a **consumer group**, each partition is read by only one consumer at a time. Four partitions means at most four consumers doing work, however many you start.
- When a consumer **commits** an offset, it is telling Kafka: "everything up to here is handled". If it crashes, the next consumer starts from the last commit.

That works well when handling a message is quick. It hurts when each message means a slow call to a database or another service: you can't add more workers than partitions, and one slow or broken message at the front holds back the commit for everything behind it. That second problem is called **head-of-line blocking**.

## What a consumer proxy changes

Uber's answer is a shared service that sits between Kafka and the teams that consume from it.

1. **The proxy reads from Kafka.** Service teams no longer run Kafka consumers or tune their settings.
2. **It pushes each message to your service as a normal request** (over gRPC). Your service just answers "done" or "failed", like any API.
3. **Many messages from one partition are in flight at once.** That is how you get past the partition limit.
4. **It tracks completion offset by offset.** Because messages finish out of order, the proxy keeps a record of which offsets are done and only commits up to the first one that isn't. Like the board in the shop: you can only say "served up to number 41" once 41 itself is served.
5. **Stuck messages get moved aside.** Failed messages are retried, and ones that keep failing go to a **dead-letter queue** (a side topic for messages that need a human to look at them). Uber also watches for the pattern where almost everything in flight is done but a few stragglers at the front are holding up the commit. When it sees that, it gives up on the stragglers, moves them to the dead-letter queue and lets the partition move on.

## The trade-offs I'd keep in mind

- **Duplicates after a crash.** If offset 41 is stuck but 42 to 60 are done, the commit stays at 40. A crash means 42 to 60 get delivered again. Your handler has to be safe to run twice on the same message (idempotent).
- **Ordering.** Kafka keeps messages in order within a partition. Processing them in parallel gives that up. If the order of events for the same customer or account matters to you, this model needs extra care. That point is my own, not something Uber's post covers.
- **One more system to run.** You are swapping a client library for a shared service with its own scaling, limits and failure modes. Uber's post mentions a few, like requests too large to send.

## Where I came across it

Uber's streaming team wrote about uForwarder, the consumer proxy they built for Kafka and later open-sourced. Their post covers how the proxy spreads work across workers, routes messages by context, and handles delays and stuck messages. It's worth reading in full for the details.

## When to use it, and when not to

- **Good fit:** queue-style work where each message is independent and handling it is slow, like calling an external API, sending notifications or enriching records.
- **Bad fit:** stream processing where strict order matters, or where handling a message is so fast that the extra network hop costs more than it saves.

## What I'm taking away

A partition is a unit of ordering and storage. It doesn't have to be the unit of work. When consumers are slow, the fix isn't always more partitions.
