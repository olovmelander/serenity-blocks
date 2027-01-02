# 0014 — Versioned reliable resync sidecar

- **Status:** accepted
- **Date:** 2026-07-13
- **Plan hook:** ARCHITECTURAL_REMEDIATION_PLAN.md § 6A.6

## Context

The packed binary-v7 snapshot is deliberately optimized for the 30 Hz cosmetic gameplay lane. It can
render a plausible board, but it cannot continue the simulation exactly: locked-piece clusters and IDs,
active-piece shape/rotation, clock and lock state, RNG cursor, exact garbage provenance, and several
authoritative sequence guards are absent or lossy. Expanding v7 would violate ADR-0013's protocol-1
rollback contract and the protocol-2 bandwidth target.

Join and recovery already use a reliable, checksummed, chunked transfer. That rare path can afford a
larger canonical payload, but accepting one half of a torn binary/canonical capture would be worse than
rejecting the transfer.

## Decision

- The binary-v7 gameplay body remains byte-for-byte unchanged. The chunked `binary-v1` resync envelope
  may additionally carry a JSON-shaped sidecar identified by schema `serenity.ffa-resync` and an explicit
  version.
- Full sidecar capture is allowed only at a freshly computed safe join syncpoint with no active cascade,
  fixed-tick application, or packet-application stack. Capture is double-fenced across simulation tick,
  round generation, snapshot sequence, host tick, and migration epoch; both the packed body and sidecar
  must match that fence. Every reliable capture advances `snapshotSeq`, so two captures at the same
  simulation tick still have an unambiguous order.
- A predicting free-for-all peer may offer `boardRepair: 1` on READY. The first accepted READY binds
  the offer. A peer can report a board mismatch or the host can reject expired or excessively
  advanced placements. With exactly the declared input prefix acknowledged, the host may
  send `binary-board-v1` when only other players are clearing. The host checks the busy world marker
  before and after capturing an idle one-player view. Both copies of its marker name the same
  `boardId`. No global join becomes eligible. Full transfers, retries, migration and old clients
  retain the global idle requirement.
- The peer checks the same authority, round, seed, life, owner and exact input acknowledgement before
  restoring that board. It keeps the other players and match history, reconciles newer live garbage,
  and never installs a one-player delta baseline. Since the regular full-roster baseline is
  unchanged, its final ACK leaves the stream on the normal keyframe schedule for every player.
  This choice is based on the payload the host sent, never a flag in the incoming ACK.
- If a newer live frame from this host has already knocked out that same life, the validated
  repair is superseded. The peer completes the matching input fence and acknowledges the
  transfer without restoring the old piece. Local top-out prediction alone cannot retire a repair.
- A receiver validates schema/version, the safe marker, every duplicated fence, and an exact unique
  roster match against the decoded packed snapshot before committing the incoming baseline or mutating
  live state. A present but unknown, malformed, unsafe, or torn sidecar rejects the transfer and withholds
  the final ACK.
- The sidecar owns exact deterministic continuation state: full GameState snapshots and piece identity,
  RNG algorithm/state, pending garbage with provenance, attack-credit identity, wrapper/input/event
  sequence fences, hot-potato state, and attack/frag histories.
- Receiver-owned physical input is not imported during online apply. The local player's current held-input
  engine is preserved while remote simulation input restores canonically; host input state must not
  synthesize or clear keys physically held by the joining peer.
- A live, alive peer recovery uses a two-phase input barrier. An authenticated host `PREPARE` makes the peer
  freeze new command production before it restages and flushes retained input history. `READY` declares the
  peer's final sequence; the host may capture only after its authoritative consumer has advanced a
  contiguous acknowledgement through that sequence and the simulation is idle. The reliable payload
  echoes the exact request/fence/ack tuple, which the peer preflights against the sidecar before applying,
  pruning acknowledged history, and unfreezing.
- A predicting FFA peer can flush an entire input group the host already applied. During
  `PREPARE`, a contiguous duplicate through that player's applied sequence in the same round
  is a one-time scheduling hint. It remains a duplicate. It cannot declare the fence, change
  an acknowledgement, authorize capture or renew a timeout. The affected board must have
  an active piece and no clear in progress when the replay arrives. Otherwise the player
  could have flushed early while still waiting for an idle point to send `READY`.
  Once a reliable keyframe has already been sent during this preparation, the next periodic
  full can otherwise occupy the ordered queue just ahead of the repair. For less than 100 ms
  after the hint, only before the first 500 ms retry and only while awaiting `READY`, prefer
  a live delta against the existing full-roster keyframe. If two players are recovering,
  keep the normal cadence so neither can delay the other's first full. A broadcast at or
  beyond 1.5 times the normal interval (375 ms at the default) must refresh regardless
  of hints. Missing baselines, roster changes and forced keyframes take precedence.
  The wire format, reliable transport order and repair checks are unchanged.
- Each reliable `READY` may also send the same fence on the no-delay lane. When a predicting FFA
  player sent a hard drop, move or rotation within 80 ms before freezing, the fast reply can
  include up to six same-placement commands using the existing `dropHint` fields. Only commands
  already accepted for reliable delivery before the freeze are eligible. A clear delaying READY
  does not age them out. A stand-alone input hint still has to end in a hard drop.
  During PREPARE for a board mismatch a stand-alone hard drop can still arrive,
  just like its reliable original. It cannot authorize a capture or set the fence.
  Once the host accepts READY only that first reply can supply commands through its fence.
  A fast reply covers one piece. If pending inputs span placements and a live snapshot
  first acknowledges the exact fence 250–499 ms after READY, the peer may repeat the
  bare reply once before the ordinary PREPARE retry. A host change, a retry or an
  inbound repair suppresses it. Reliable delivery and all capture checks still apply.
  If a clear instead queues a reliable attack while frozen before the first READY,
  an unhinted board-repair reply can take an earlier opportunity. This requires two
  outstanding hard drops on distinct placements, the last at the fence and at least
  six pending commands through the earlier drop. The first live acknowledgement
  of exactly that earlier drop at age 50–249 ms can pace one bare copy. It carries
  the original full fence. The host still waits for all inputs and an idle capture.
  No attack or command is resent. The same cancellation conditions apply.
  If the first PREPARE stages a full hint window of commands or more, the replay
  and READY share a busy ordered lane. Only then, if the host repeats PREPARE after
  acknowledging the exact fence, a predicting player may echo the bare READY twice
  more on the no-delay lane. Only the first repeated reliable reply can open this
  window. Each copy needs an exact live acknowledgement at
  least 500 ms after the original READY and 125 to under 250 ms after the repeat. Copies
  must be at least 50 ms apart. A later repeat closes the window. No timer, input hint
  or new message type is involved. The original READY and its reliable retries remain valid.
  After the host sends the entire matching capture, a new hard drop can overtake
  the final ACK. Its whole suffix must follow the captured input sequence. This
  neither changes the fence nor retires the transfer. The final ACK is still required.
  The host checks the session, round, migration, life, placement and final command number.
  Unseen commands must form a contiguous suffix and pass the normal input and rate checks.
  Missing, invalid and stale hints leave the reliable path intact. Duplicates cannot extend
  the deadline or advance the fence. Input history, chunks and ACKs still travel reliably.
- For a single binary chunk matching a live input fence, the final ACK alone
  confirms both receipt and successful apply if dispatch drains into an idle
  window. A busy peer still acknowledges the chunk immediately after dispatch
  and sends the final ACK only on success. A repeated completed chunk elicits
  another final ACK without applying again. Downloads and multi-chunk windows
  keep their individual ACKs. The sender already accepts a final ACK after
  sending every chunk, even when individual progress ACKs were lost.
- After a slow handshake a single compressed chunk has a longer first wait for its ACK.
  Moving one retry interval from the fourth wait to the first keeps the five attempts
  and the default 3600 ms limit on unanswered sends.
  In a full eight-player room, repeating several large payloads together can congest
  the host upload. At the default 900 ms first retry of a full-state repair, check
  whether two other such peers have each waited at least 300 ms since their most
  recent send without a chunk receipt. In that case the transfer switches
  once to waits of 1500, 500, 500, 500 and 600 ms, measured from each send. This
  still allows five sends in 3600 ms. Other peers finishing cannot restart the wait.
  A received chunk awaiting final apply, a passive join or a multi-chunk transfer
  cannot trigger this change. A one-board repair can contribute to the count but keeps
  its own faster retry. Smaller rooms and custom retry settings retain their schedules.
- A live peer may advertise `resyncGzip: 1` on both copies of READY. Only the first accepted READY
  for that request decides support. A host may then gzip the exact UTF-8 envelope before chunking
  if it is at least 4 KiB and shrinks. Even one chunk can span multiple transport packets after
  base64 encoding. The sender uses level 3 through 64 KiB and level 1 above that until
  128 KiB. From 128 through 256 KiB a capture needs at least fourfold compression to
  fit the 32 KiB limit below. Use level 2 here to reduce the risk of sending the entire
  plain transfer. Keep one synchronous pass and the small match table at every size.
  Passive joins, custom chunk sizes, older hosts and
  peers without that offer retain the original JSON framing. The sidecar schema and packed snapshot
  are unchanged. A gzip signature cannot begin JSON.
- Compression covers at most 256 KiB of input and 32 KiB of compressed data. Receivers require an
  active barrier in that round, a fixed gzip header, bounded output, the exact length and CRC, and
  the current request ID in a binary-v1 payload with a sidecar. All existing validation follows.
  Malformed compressed transfers use the same terminal rejection and bounded retry policy.
- The barrier has separate bounded phases: five seconds to reach `READY`, then twenty seconds to transfer
  and apply. Until `READY`, the host normally retries the same `PREPARE` token every 500 ms. Each
  attempt carries the latest applied sequence. All retries stop at the original deadline.
  For a live predicted FFA board mismatch, if the host applied more of this peer's inputs and the
  transport accepted the first timed retry, give its reply 100 ms longer to arrive. This can keep
  a redundant reliable request from blocking the repair.
  Only the second retry moves, from 1000 to 1100 ms. The third stays at 1500 ms. Sequence progress
  is a scheduling hint only. The peer must still declare its fence. Duplicate `PREPARE` retransmits the
  identical `READY` without reflushing or changing the fence. Cleared callbacks cannot own a replacement
  request. Timeout, restart, disconnect and request-specific cancellation retire queued captures and transfers.
- Terminal assembly, payload, sidecar, application-fence, application, and idle-apply failures return a
  closed-reason negative acknowledgement. ACK envelopes are default-denied unless they are exactly one of
  request, chunk ACK, final ACK, or rejection; a rejection is accepted only from the active transfer's bound
  peer and transfer ID. The host retires that exact transfer and barrier, then permits at most two fresh
  captures with new live-player barrier tokens in the same round. A third rejection fails the peer closed;
  success, restart, and disconnect reset the retry budget. Duplicate rejected chunks replay the first
  terminal verdict without rerunning validation or apply.
- Inbound assembly is byte/chunk/count bounded and exact apply is deferred until the receiver is idle.
  Older or equal capture fences are rejected. A successful final ACK for a full capture
  invalidates the delta baseline so the next gameplay snapshot is a keyframe.
- Missing sidecars remain an instrumented, recovery-only compatibility fallback while protocol/simulation
  version gates are still being introduced. Unknown present versions never fall back silently.
- This source-host capture does not make migration exact by itself. §6A.7 must distribute/cache a canonical
  idle sidecar (or collect one after election) before a newly promoted peer may promise exact resyncs.

## Consequences

- Reliable join/recovery transfers grow, while the high-frequency v1 and v2 gameplay snapshot budgets do
  not change.
- Live recovery briefly freezes locally produced commands, but retained history is replayed in bounded
  canonical groups and input is always released on success or cancellation. Host acknowledgements never
  jump across a missing sequence.
- New peers can still recover a renderable state from an old host, but that path emits
  `resync_sidecar_missing` and is not evidence of deterministic continuation.
- The JSON sidecar is not the compact 60 Hz rollback savestate required by §5.9/§6B; it is intentionally a
  separate, infrequent recovery artifact.
- A failed transfer never earns the final applied ACK or decoder baseline. Recovery costs a fresh capture
  instead of retransmitting bytes already proven unusable, and its bounded retry budget prevents a frozen
  peer from cycling indefinitely.

## Enforcement

`src/core/multiplayer/ffa/resync-payload.js` owns safe-window capture and the unique double fence.
`resync-sidecar.js` owns schema capture, validation, and exact application. `resync-input-barrier.js` owns
the two-phase live-input transaction; `ffa-input-batching.js` owns retained-history replay and contiguous
consumption acknowledgements. `resync-coordinator.js` owns bounded transfer/assembly, idle apply,
monotonic receiver fences, and final-ACK retirement; `resync-retry-policy.js` owns cached terminal verdicts
and the per-peer fresh-capture budget. Focused tests pin clustered-piece continuation, seed
zero and RNG cursor, garbage provenance, detached validation, fence/roster rejection, capture tearing,
validation ordering, mixed-build fallback, duplicate/lost control packets, prefix replay, timeout and
disconnect retirement, authoritative ACK catch-up, receiver-idle apply, mutually exclusive ACK variants,
sender/transfer-bound rejection, stale-timer safety, retry exhaustion, and final-ACK keyframe behavior.
