//! The registry puts loan tokens on the network itself, so the tests need the token as a built contract.
use std::{env, path::Path, process::Command};

fn main() {
    let contracts = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    for part in ["loan-token", "shared", "Cargo.lock"] {
        println!("cargo:rerun-if-changed={}", contracts.join(part).display());
    }
    // A folder of its own, because cargo already holds the lock on the usual one.
    let target = contracts.join("target/for-tests");
    let done = Command::new(env::var("CARGO").unwrap())
        .current_dir(contracts)
        .args(["build", "--release", "--target", "wasm32v1-none", "-p", "loan-token", "--target-dir"])
        .arg(&target)
        // `stellar contract build` sets this. It only affects how the contract describes itself.
        .env("SOROBAN_SDK_BUILD_SYSTEM_SUPPORTS_SPEC_SHAKING_V2", "1")
        .env_remove("CARGO_ENCODED_RUSTFLAGS")
        .status()
        .expect("cargo runs");
    assert!(done.success(), "The loan token didn't build. Run: rustup target add wasm32v1-none");
    println!("cargo:rustc-env=LOAN_TOKEN={}", target.join("wasm32v1-none/release/loan_token.wasm").display());
}
