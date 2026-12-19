# Rattle Bracket Service

An experimental single-elimination bracket generator. The algorithm and JSON
serialization are implemented in Rattle (`src/main.rt`, Rust dialect). The
dependency-free Node.js adapter only validates HTTP requests and calls the
generator binary. No external service, database, or game account is needed.

## API

`GET /v1/brackets?teams=6` returns the complete, deterministic match tree.
Seed 1 is the highest-ranked entrant. `rounds` is ordered from first round to
final. A first-round input is `{"seed":n}` or `null` (bye); later inputs are
`{"winnerOf":matchId}`. The higher seeds receive byes. A bye is an input, not a
played match. Match ID 1 is the final. The API accepts 2–256 teams. No
double elimination, result reporting, or database is included.

## Build and run

1. On x86-64 Linux, bootstrap
   [Anthropic Rattle](https://github.com/anthropics/rattle/blob/main/rattle/README.md#building-from-source)
   at commit `3237c1496bb7566637d2bacf51c67d8c984d4e56`. Its source bootstrap is
   documented at 4–6 hours on 12 cores with 32 GiB of RAM. Use the upstream
   instructions and an isolated machine; Rattle is a research preview.
2. With the upstream repository checked out as a sibling named `rattle`:

   ```sh
   bazel build //:bracket
   ./bazel-bin/bracket 6
   node --test test.mjs
   node server.mjs
   curl 'http://127.0.0.1:8080/v1/brackets?teams=6'
   ```

   Use Node.js 22+ for the HTTP adapter and tests. The adapter listens on
   loopback only. `PORT` overrides the port; `BRACKET_BIN` overrides the binary
   path. The endpoint is a local demo, not an Internet-facing deployment.

## Development check with rustc

The Rattle Rust dialect lets us exercise the same implementation with ordinary
Rust by dropping only the dialect attribute. This checks behavior and HTTP
integration, not the Rattle compiler, formal proofs, or its emitted binary.

```sh
mkdir -p build
sed '1d' src/main.rt > build/main.rs
rustc --edition=2024 build/main.rs -o build/bracket
BRACKET_BIN=./build/bracket node --test test.mjs
```
