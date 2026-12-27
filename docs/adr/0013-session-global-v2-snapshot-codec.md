# 0013 — Session-global protocol-v2 snapshot codec

- **Status:** accepted
- **Date:** 2026-07-13
- **Plan hook:** ARCHITECTURAL_REMEDIATION_PLAN.md §§ 6A.4–6A.5

## Context

The dominant 30 Hz multiplayer delta contains 44 bytes of binary-v7 state but occupies about
490 bytes after its base64 wrapper and JSON gameplay envelope. Replacing that wire shape in place
would make released protocol-1 clients mutually unintelligible. Version negotiation now selects and
locks one protocol for a lobby, so compaction can be introduced without changing protocol 1.0.0.

Per-peer codecs inside one lobby would make host fan-out, baselines, recovery, and migration depend on
which peer receives a packet. It would also allow a migrated host to reinterpret queued state under a
different codec. Snapshot packets still need a prior-match fence after handshake: a delayed packet from
the same Steam host can otherwise arrive after a new match session is adopted.

## Decision

- Protocol 1.0.0 remains the default and rollback codec. Its JSON envelope and binary-v7/base64
  snapshot shape do not change.
- Protocol 2.0.0 is an explicit, session-global codec selected during the existing HELLO/WELCOME
  negotiation. It remains opt-in until its two-peer soak and mixed-build validation pass. A lobby never
  mixes protocol-1 and protocol-2 gameplay peers, including across host migration.
- Bootstrap HELLO, WELCOME, JOIN_REJECTED, and NET_ERROR packets retain the stable JSON-v1 shape so an
  incompatible client can receive a useful update-required rejection before gameplay admission.
- Protocol 2 initially changes snapshots only. Non-snapshot messages continue through the versioned,
  default-deny JSON envelope and role policy.
- Protocol 2 preserves the existing packed-v7 snapshot contract rather than expanding it implicitly.
  `hotPotatoState`, `lastAttackerId`, and `lockSeq` remain outside this body and continue to travel via
  their existing authoritative event/resync paths.
- A protocol-2 snapshot uses the bounded `SBSF` raw frame. It carries logical channel and sequence,
  a 64-bit tag derived from the negotiated session nonce, round generation, migration epoch, the DJB2
  state digest, and one positional input acknowledgement per packed player. Its body is an exact
  binary-v7 `SBNE` keyframe or `SBND` delta. Kind, channel, body magic/version, and player/ACK count
  must agree; malformed or trailing data is rejected.
- The session tag is a stale-session fence, not authentication. Steam sender identity plus the
  protocol catalog's host-authority rules remain the trust boundary. Raw ingress is denied until the
  sender is admitted under a locked protocol-2 session.
- Frames cannot exceed the Electron transport's 64 KiB packet cap. Round and migration counters are
  unsigned 16-bit fields and must fail encoding rather than wrap. A future incompatible header or
  packed-body format requires another explicit protocol codec/version; protocol 2 does not silently
  reinterpret it.

## Consequences

- A two-player 44-byte delta is exactly 80 bytes: 28 fixed bytes, two 4-byte acknowledgements, and the
  existing body. Keyframes remain larger and are measured separately.
- Player order is now explicitly part of both the binary-v7 delta baseline and acknowledgement mapping.
- Electron and mock transports must preserve typed-array offsets and lengths and normalize a validated
  raw frame back into the existing canonical dispatch path.
- Snapshot timestamps leave the compact lane; NET_PING/PONG remains the RTT source.
- Protocol 1 stays available for immediate rollback while protocol 2 is enabled only by `wireV2` soak
  sessions.

## Enforcement

`src/core/network/snapshot-frame-v2.js` owns the bounded frame codec. Its focused tests pin exact v7
body headers, kind/channel and player/ACK agreement, sliced typed-array safety, malformed/truncated/
oversized rejection, the session-tag derivation, and the 80-byte two-player budget. Protocol catalog,
session negotiation, raw-ingress role/session checks, transport parity, migration, and v1 byte-shape
tests gate the opt-in wiring. `wireV2` is default-off and expiry-governed. The release soak aborts on
increased delta decode failures or resync requests.

## Amendment — 2026-10-22: `wireV2` re-dated to 2026-11-30

The flag's first expiry, 2026-10-31, arrived before the two-peer soak this record requires: the run
log in [TWO_MACHINE_STEAM_VALIDATION.md](../TWO_MACHINE_STEAM_VALIDATION.md) is still empty. Graduating
without that run would skip this ADR's own bar, so the owner chose to re-date rather than graduate or
drop it. Nothing changes at runtime: protocol 1 stays the default and protocol 2 stays opt-in. The plan
is unchanged — one recorded two-machine session, then protocol 2 becomes the host default with
protocol 1 kept as an undated rollback ([OWNER_DECISIONS_RESEARCH_2026-10-13.md](../OWNER_DECISIONS_RESEARCH_2026-10-13.md),
decision 1). If that session cannot happen by 2026-11-30, re-date again here with the reason.

## Amendment — 2026-11-04: `wireV2` re-dated to 2026-12-31

The two-peer soak has still not run: the run log in
[TWO_MACHINE_STEAM_VALIDATION.md](../TWO_MACHINE_STEAM_VALIDATION.md) is empty, and the 22–28 October
window for it has passed. The fallback for that session is a date no later than 15 December, so the
flag is re-dated past it, to 2026-12-31, instead of letting `npm test` fail on 1 December. Nothing
else changes: protocol 1 stays the default, protocol 2 stays opt-in, and the plan is still one
recorded two-machine session, then protocol 2 as the host default. If that session has not happened
by 2026-12-31, re-date again here with the reason, or drop the flag.

## Amendment — 2026-11-26: `wireV2` re-dated to 2027-03-31, and what "binary-v7" means now

The two-peer soak still has not run. It needs real Steam on two machines, and the development
machine has no Steam client; the run log in
[TWO_MACHINE_STEAM_VALIDATION.md](../TWO_MACHINE_STEAM_VALIDATION.md) is empty. The owner chose
(decision D12 in [STEAM_ONLINE_RELEASE_DRIFT_2026-11.md](../STEAM_ONLINE_RELEASE_DRIFT_2026-11.md))
to keep the flag off, launch on protocol 1 and re-date the flag to 2027-03-31, past the two-account
release test. The bar is unchanged: one recorded two-machine session, which is test T4 of the
[release plan](../STEAM_ONLINE_RELEASE_PLAN_2026-11.md). Removing protocol 2 was rejected: a blind
match's deltas are about thirty times larger than a plain one's, so the frame that drops the base64
wrapper matters more than it did. If the session has not happened by 2027-03-31, re-date again here
with the reason, or drop the flag.

Two statements above are out of date and stay as written for the record:

- "binary-v7" was the packed body's format when this was decided. The body is at format 8 since
  [ADR-0025](0025-versus-attack-styles.md) (hidden cells). Protocol 1 and protocol 2 both carry that
  same body; `snapshot-frame-v2.js` accepts exactly the body format `binary-encoding.js` writes.
- "A future incompatible header or packed-body format requires another explicit protocol
  codec/version." The move to format 8 added none, so two builds could agree on a protocol version
  and then fail to decode each other. That requirement is now met by the match compatibility number
  ([ADR-0026](0026-match-compatibility-number.md)), which the join handshake and the match list
  check. A change to the body, the resync sidecar or the versus rules raises that number; the
  protocol versions keep meaning the envelope and the snapshot frame.

## Amendment — 2026-12-27, packed body 9 and match compatibility 3

A promoted player was dealing unseeded pieces to opponents and simulating every
occupied cell as a separate falling body. Both protocols now carry body 9. The
protocol numbers and default remain unchanged. Builds with compatibility 1 or 2
cannot decode this body and must update before joining.

- Each grid starts with its empty top row count (0 to 24), then five bytes per
  remaining row, then the existing attacker colours. The decoder restores all rows.
- The former zero locked-piece count is a continuation tag. Zero means absent.
  One carries two little-endian 32-bit words. The first stores the piece generator
  cursor in its low 24 bits and the crowd stamps in its high byte. The second holds
  the match placement count. The round supplies the seed. Per four occupied cells,
  one control byte describes their relative identities, plus an index per nonlocal
  reference. See `board-continuation.js`. Only a new grid carries these groups.
- Delta bit 7 carries the same section just before the blind state. Motion alone
  spends no continuation bytes. Do not mutate a shared keyframe when decoding.
- `binary-encoding-roundtrip`, `snapshot-frame-v2`, `match-compatibility` and
  `online-session-host-loss` enforce this contract. The exact recovery boundary
  remains [ADR-0014](0014-versioned-reliable-resync-sidecar.md). A live snapshot
  lacks in-flight physics, unsent inputs and the full credit history. An election
  during a cascade still needs a safe way to continue.

## Amendment — 2026-12-27, packed body 10 and match compatibility 4

An elected host needs to continue the match even after the victim has consumed
an attack. Both protocols use body 10. Clients with compatibility 3 or earlier
must update before playing together.

- In the cursor word, bits 0–17 hold the generator state, 18–21 the remaining
  lines to the next level (1–15, zero if absent), 22–23 remain zero and 24–31
  hold crowd stamps. Lifetime lines alone cannot recover the clock after a KO.
- Header byte 7 signals a continuation after the winner field. Bit 0 enables
  it, bit 1 adds a little-endian uint32 attack sequence, and bit 2 adds an
  eight-seat change mask. Each changed seat has a tag, optional lock and clear
  sequences, a credit mask and one weight byte per set bit. The tag holds the
  one-based credit holder in the low nibble, then flags for the two sequences.
  Seat references use the packet's roster. A holder can outlast all weights.
- A delta inherits omitted fields from its keyframe. The ordinary motion delta
  has no additional payload. The per-seat data is for promotion. Prediction
  does not age frag credit. See `online-session-succession.test.js`.

## Amendment — 2026-12-27, packed body 11 and match compatibility 5

A crash during a line clear left the new host with a display frame and no
physics scheduled to finish it. Both protocols now use body 11. Compatibility
4 or earlier cannot decode this continuation.

- Each seat tag reserves bit 6 for an interrupted clear. The section follows
  its weights and appears only while a remote player's clear is running. It
  is never inherited from a delta baseline. An absent section retires it.
- Store the first wave just after its score is added, before rows disappear.
  Include the level clock, footprint, blind cells, group labels and original
  grid. The usual snapshot continues to show the current animation. See
  `clear-continuation.js` for the layout and bounds. Each snapshot also
  carries up to four buffered actions, a deferred drop and a report flag.
- A peer's attack report identifies the placement. Reject repeated placements
  within a round. A new host finishes an interrupted remote board through the
  pure cascade resolver and the existing spawn path. Its own prediction may
  already be complete. In either case route only a still-unreported clear.
  The last delivered snapshot bounds this guarantee. It cannot describe
  actions and acknowledgements that never reached the successor.

## Amendment — 2026-12-27, packed body 12 and match compatibility 9

A clear can settle before the peer report arrives. A successor previously
lost this attack or applied a second copy after a reliable retry. Seat tag
bit 7 now carries the last accepted placement and up to four more results
observed by the host while waiting for ordered reports. See
`match-continuation.js` for the bounds and compact 10-bit hole masks.
The host applies match rules when routing. Player colour comes from the
seat. An election routes outstanding settled results before resuming the
next interrupted clear. The queue is scoped to the current life. A new
round retires the receipt too. A quiet delta retains both from its base.

## Amendment — 2026-12-27, packed body 13 and match compatibility 11

Both protocols include the enabled Hot Potato turn (ADR 0025). The reliable
update still drives immediate feedback. An ordinary frame can repair a
missed update and let the next host resume the remaining wait, targets and
shuffled order. A turn uses one-based indices into this frame's roster.
Header bits 3 and 4 identify a full turn, an unchanged baseline or the
baseline plus a two-byte wait. A full turn takes 13 bytes plus one per
queued seat and two per stored target. Inactive modes add no bytes. The
first update from a successor establishes its generation even when a
follower had received a later turn from the lost host.

## Amendment — 2026-12-27, compatibility 17 on packed body 13

The shared match number also covers authority, round transitions and
reliable messages. [ADR 0026](0026-match-compatibility-number.md) applies
to players, spectators and returning seats. The envelope, both protocol
versions and the resync sidecar version remain unchanged.

| Match number | What both ends need to agree on |
| --- | --- |
| 12 | A provisional host holds the first winning tick during reversible timeout recovery. |
| 13 | Round and result receipts travel on pings. A returning producer resumes above the host's input floor. |
| 14 | A host cut off from an electable majority defers the result and can retire without an award. |
| 15 | Only the host routes attacks from rows completed by incoming garbage. |
| 16 | Survivor carries progress towards the next level across rounds. |
| 17 | A respawn carries the host's lifetime placement and attack totals from before the new deal. |

The optional `boards` field on `GAME_MATCH_END` shows the winning
position even when a final ordinary snapshot was lost. It contains a
base64 keyframe of the visible result state, limited to 32 KiB of encoded
text. The receiver checks the phase and roster and falls back to standings
when the field is missing or unusable. It never resumes play from this
frame. Retries use the saved result and record ID. See
`tests/unit/online-session-final-boards.test.js` and
`tests/unit/online-session-round-delivery.test.js`.
