use sha2::{Digest, Sha256};

use platform_backend::audit::merkle::{build_inclusion_proof, compute_merkle_root};

fn verify_proof(leaf: &str, mut index: usize, proof: &[String], expected_root: &str) -> bool {
    let mut current = leaf.to_string();
    for sibling in proof {
        let (left, right) = if index % 2 == 0 {
            (current.as_str(), sibling.as_str())
        } else {
            (sibling.as_str(), current.as_str())
        };
        let mut hasher = Sha256::new();
        hasher.update(b"merkle-node-v1:");
        hasher.update(left.as_bytes());
        hasher.update(b":");
        hasher.update(right.as_bytes());
        current = hex::encode(hasher.finalize());
        index /= 2;
    }
    current == expected_root
}

#[test]
fn test_merkle_root_and_proofs() {
    let leaves: Vec<String> = (0..5)
        .map(|i| hex::encode(Sha256::digest(format!("audit-entry-{i}").as_bytes())))
        .collect();
    let root = compute_merkle_root(&leaves);
    assert_eq!(root.len(), 64);

    for (idx, leaf) in leaves.iter().enumerate() {
        let proof = build_inclusion_proof(&leaves, idx);
        assert!(verify_proof(leaf, idx, &proof, &root));
    }
}
