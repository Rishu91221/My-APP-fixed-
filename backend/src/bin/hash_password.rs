use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};
use std::env;

fn main() {
    let password = env::args().nth(1).unwrap_or_else(|| {
        eprintln!("Usage: hash_password <password>");
        std::process::exit(1);
    });

    let mut salt = [0u8; 16];
    OsRng.fill_bytes(&mut salt);

    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(password.as_bytes());
    let digest = hasher.finalize();

    println!("sha256${}${}", hex::encode(salt), hex::encode(digest));
}
