# Category I — Fuzzing

## Prerequisites
```bash
cargo install cargo-fuzz
rustup toolchain install nightly
```

## Targets
| Target | Area |
|--------|------|
| `fuzz_canonical_json` | I-1 / I-3 audit JSON canonicalization |
| `fuzz_ratchet` | I-2 Double Ratchet message parsing |
| `fuzz_share_split` | I-1 deadman share parsing |

```bash
cd fuzz
cargo +nightly fuzz run fuzz_canonical_json -- -max_total_time=60
```
