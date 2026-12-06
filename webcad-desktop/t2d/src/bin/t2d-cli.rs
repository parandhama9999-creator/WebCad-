// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
//! CLI used by the JS/Rust parity test: reads DSL from stdin, prints the build JSON.

use std::io::Read;

fn main() {
    let mut input = String::new();
    if let Err(e) = std::io::stdin().read_to_string(&mut input) {
        eprintln!("could not read stdin: {e}");
        std::process::exit(2);
    }
    let out = webcad_t2d::build::build(&input);
    match serde_json::to_string(&out.to_json()) {
        Ok(s) => println!("{s}"),
        Err(e) => {
            eprintln!("could not encode the result: {e}");
            std::process::exit(2);
        }
    }
}
