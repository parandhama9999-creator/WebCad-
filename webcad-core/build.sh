#!/bin/sh
# Builds the Rust core to WebAssembly and copies it next to the web app.
# Needs: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")"
cargo test --release
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/cadora_core.wasm ../webcad/wasm/cadora_core.wasm
ls -l ../webcad/wasm/cadora_core.wasm
