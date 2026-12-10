use sha2::{Digest, Sha256};

fn hash_pair(left: &str, right: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"merkle-node-v1:");
    hasher.update(left.as_bytes());
    hasher.update(b":");
    hasher.update(right.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn compute_merkle_root(leaves: &[String]) -> String {
    if leaves.is_empty() {
        return "0".repeat(64);
    }
    let mut level: Vec<String> = leaves.to_vec();
    while level.len() > 1 {
        let mut next = Vec::with_capacity((level.len() + 1) / 2);
        let mut i = 0;
        while i < level.len() {
            let left = &level[i];
            let right = if i + 1 < level.len() {
                &level[i + 1]
            } else {
                left
            };
            next.push(hash_pair(left, right));
            i += 2;
        }
        level = next;
    }
    level[0].clone()
}

/// Same proof as `build_inclusion_proof`, with each sibling's side ("left" or "right") attached.
pub fn build_inclusion_proof_nodes(leaves: &[String], index: usize) -> Vec<serde_json::Value> {
    let hashes = build_inclusion_proof(leaves, index);
    let mut idx = index;
    hashes
        .into_iter()
        .map(|hash| {
            let position = if idx % 2 == 0 { "right" } else { "left" };
            idx /= 2;
            serde_json::json!({ "position": position, "hash": hash })
        })
        .collect()
}

pub fn build_inclusion_proof(leaves: &[String], mut index: usize) -> Vec<String> {
    if leaves.is_empty() || index >= leaves.len() {
        return Vec::new();
    }
    let mut proof = Vec::new();
    let mut level: Vec<String> = leaves.to_vec();
    while level.len() > 1 {
        let sibling_idx = if index % 2 == 0 {
            if index + 1 < level.len() {
                index + 1
            } else {
                index
            }
        } else {
            index - 1
        };
        proof.push(level[sibling_idx].clone());

        let mut next = Vec::with_capacity((level.len() + 1) / 2);
        let mut i = 0;
        while i < level.len() {
            let left = &level[i];
            let right = if i + 1 < level.len() {
                &level[i + 1]
            } else {
                left
            };
            next.push(hash_pair(left, right));
            i += 2;
        }
        level = next;
        index /= 2;
    }
    proof
}
