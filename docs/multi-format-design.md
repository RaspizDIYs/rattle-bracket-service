# Multi-format tournament generator: design

Status: proposed. The existing single-elimination demo and its `/v1` endpoint
remain unchanged. This design does not claim that the additional formats are
implemented or that the Rattle compiler has been exercised.

## Boundary

A deterministic, stateless generator and referee-free state evaluator. Inputs
are an ordered roster of opaque participant IDs, a rules profile and, when needed,
a validated snapshot of results and active participants. The service returns a
plan, ready matchups, or standings. The caller owns registration, storage,
concurrent score updates, permissions, venue/time scheduling and rendering.
No database, job queue, external accounts or private tournament data.

## Supported building blocks

| Format | Generate initially | Resolve after results |
| --- | --- | --- |
| Single elimination | All rounds, winner links, optional bronze match (two semifinal losers) | Advance winner or propagate bye; resolve bronze only when both inputs are known |
| Double elimination | Upper and lower brackets, explicit upper-loser drops, configurable final | Advance/drop/eliminate; activate the reset only if the lower-bracket finalist won the first grand final in reset mode |
| Round robin | Complete one- or two-leg schedule via circle rotation; one rest slot per round when odd | Rank on validated results using declared tie-breakers |
| Swiss | Round one only | Generate exactly the next round from completed prior rounds and the active roster |
| Group stages | Deterministic serpentine seeding or explicit group assignments, then round robin per group | Resolve rank-based qualifiers; optionally route teams to championship and consolation playoffs |

Stages compose as a directed acyclic graph. A playoff may reference
`stage_rank(groupA, 1)` or `stage_rank(swiss, 8)`. The first hybrid presets are
groups → playoffs and Swiss → playoffs. A social ladder or matchmaking queue
is a different product; no unsupported format is advertised.

### Policy choices

- Seed order is published input; preserve the current canonical seed policy by
  default. Alternative seeding is explicit and versioned, never an implicit
  compatibility claim. Match IDs are deterministic and stage-scoped. Series
  format is set once with optional round/final overrides, not inferred from score.
- Distinguish a known empty slot, an unresolved source and an actual participant.
  A bye or canceled/reset match must never be treated as a played match, a loss
  or a source of a fictional lower-bracket entrant. Propagate empty inputs
  through paths before producing playable matches.
- Double elimination final policy: `reset` (strict two-loss elimination),
  `single-series` (explicitly a relaxed rule), or `no-cross-final` (no single
  champion reported, not strict double elimination). Test real match counts
  separately from structural match nodes.
- Round robin: in two legs, reverse nominal sides; every unordered pair plays
  once per leg. Standings rules specify points, draws and an ordered list of
  tie-breakers. Never silently use seed to decide a qualification tie unless
  chosen. If rank is tied at a qualifying boundary, return `unresolved_tie`.
- Swiss v1 profile: prefer equal scores, avoid repeat opponents and repeat byes;
  disabled repeats are hard constraints. Where no complete pairing exists
  under proven constraints, return `pairing_infeasible`; if the search budget
  expires, return `pairing_budget_exceeded`, which is not evidence of
  infeasibility. No silent constraint relaxation or claim of FIDE compliance.
  Tie-break order, bye points and permitted deviations belong to the profile.

## API and implementation

Keep the current demo endpoint. Design a new versioned API separately:

- `POST /v2/plans` creates a plan with participants, stage configuration and a
  rules-profile version. Returns stable match IDs, dependencies and pending
  sources, not persisted tournament state.
- `POST /v2/evaluate` takes the plan inputs plus a completed-results snapshot;
  returns standings, resolved slots and playable matches. Identical normalized
  inputs and profile version yield identical outputs.
- `POST /v2/swiss/pairings` validates the snapshot and pairs the next eligible
  round only. Incomplete prior round, stale snapshot, unsupported options,
  infeasible rules and a resource limit are distinct outcomes. The caller
  handles compare-and-swap before saving an update.

Model match sources as tagged values: `seed`, `winner_of`, `loser_of`,
`stage_rank`, `bye`. Model conditional activation separately (e.g. reset
condition), so clients never infer topology from display coordinates. Reject
duplicate IDs, self-matches, cyclic or dangling dependencies and results for
unresolved matches. Return stable machine-readable errors. Publish the
OpenAPI contract with synthetic fixtures and explicit request/output limits.
The round-robin output grows quadratically; cap total matches and do not assume
the current single-elimination response limit is appropriate for every format.

Rattle owns algorithms, rules, graph construction and invariants. The HTTP
adapter handles parsing, bounds, process timeouts and I/O; no pairing rules.
Keep existing CLI smoke tests. The proof target is the pure core, not the
whole service: start with seed uniqueness and topology, then round-robin pair
coverage and the legality of emitted Swiss pairs. A valid Swiss pairing is
not itself a proof of score-optimality, nor does the prototype prove anything
about an existing tournament platform.

## Implementation order and exit criteria

1. **Native Rattle gate.** Bootstrap the pinned compiler on suitable x86-64
   Linux. Build the current prototype, run the existing fixtures against its
   actual executable and record compiler output and verdict separately. Add
   OpenAPI and the common match model without breaking `/v1`.
2. **Static formats.** Add round robin and bronze play-off, then double
   elimination. Test odd rosters, bye cascades, reset on and off, and upper- and
   lower-bracket paths. For strict DE with N entrants, verify that completed
   valid runs have 2N−2 matches without reset or 2N−1 with reset.
3. **Dynamic formats.** Add Swiss and standings. Test odd rounds, withdrawn
   teams, ties, forbidden rematches, unavoidable dead ends and budget expiry.
   Use bounded search with deterministic tie order; document the supported
   participant and round limits from measurements.
4. **Composition.** Add groups/Swiss → playoffs, qualification cutoffs,
   cross-group placement constraints and unresolved ties. A stage must not
   fabricate qualifiers or generate a playable match before its inputs resolve.
5. **Compatibility and demo.** Use synthetic fixtures, property tests and
   replayed results. For an existing caller, run shadow comparisons without
   applying the output, document permissible layout differences and only
   then consider switching on a test environment. No live cutover in this
   plan.

Out of scope for the first release: general visual bracket layout, tournament
administration, calendar scheduling and a public hosted API. Ship the demo as
CLI plus local HTTP service before adding hosting.

References for scheduling terminology: [FIDE basic Swiss rules](https://handbook.fide.com/chapter/C0401202507) and [round-robin Berger tables](https://handbook.fide.com/chapter/C02Annex1). These are reference points, not a compliance claim.
