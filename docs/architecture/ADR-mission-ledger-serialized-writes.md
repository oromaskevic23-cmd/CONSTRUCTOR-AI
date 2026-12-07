# ADR: serialized mission evidence writes

Status: candidate, not release authorization. Scope: existing local reference implementation.

## Context
An append-only hash chain must serialize sequence allocation, predecessor selection, write and fsync. Concurrent requests previously could share a predecessor. Closing must drain admitted writes and deny new ones.

## Decision
Use one FIFO promise chain per opened mission file. Snapshot admitted input. Advance the sequence and predecessor only after write and fsync succeed. Any uncertain write poisons that instance; subsequent writes fail closed. Invalid input does not advance the chain. Close stops admission and drains the queue. Retain exclusive file creation and the existing record schema. Do not automatically resume a potentially damaged file.

## Enterprise boundary
This is a local single-writer reference, not distributed Audit Ledger acceptance. No cross-host consensus, external monotonic anchor, durable replay store, signed checkpoint, recovery protocol, authorization, or production release is established by this change. No changes to existing security or orchestration authority. Local evidence must not grant permission to execute.

## Acceptance
1. Parallel append has contiguous sequence, correct predecessor and recomputed hashes.
2. Close drains accepted writes, rejects new ones and is idempotent.
3. Invalid input leaves no sequence gaps.
4. Caller mutation cannot change admitted evidence.
5. Duplicate file creation cannot overwrite evidence.
6. Before integration: fault-injection for partial write/fsync failure, crash recovery and truncation detection, bounded backpressure, independent review and full repository verification.
7. Before distributed use: transactional durable storage, fencing and owner-stop enforcement at the resource boundary, independently anchored checkpoints, and isolation tests.

All paid operations and production deployment remain outside scope.
