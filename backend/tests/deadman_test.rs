use platform_backend::deadman::{combine_shares, split_secret};

#[test]
fn test_shamir_split_and_reconstruct() {
    let secret = b"0123456789abcdef0123456789abcdef";
    let shares = split_secret(secret, 3, 5).unwrap();
    assert_eq!(shares.len(), 5);

    let subset = vec![shares[0].clone(), shares[2].clone(), shares[4].clone()];
    let recovered = combine_shares(&subset).unwrap();
    assert_eq!(recovered, secret);
}
