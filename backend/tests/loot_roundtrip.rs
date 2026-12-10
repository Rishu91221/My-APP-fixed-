//! Artifact round trip through object storage. Needs S3_TEST_ENDPOINT and S3_TEST_BUCKET (for example a MinIO
//! instance) plus AWS credentials in the environment. Without them the test is skipped.

use aws_config::BehaviorVersion;
use aws_sdk_s3::config::Region;
use aws_sdk_s3::Client;
use platform_backend::artifact::s3;
use sha2::{Digest, Sha256};

#[tokio::test]
async fn artifact_roundtrip_and_dek_isolation() {
    let (Ok(endpoint), Ok(bucket)) = (std::env::var("S3_TEST_ENDPOINT"), std::env::var("S3_TEST_BUCKET")) else {
        eprintln!("S3_TEST_ENDPOINT / S3_TEST_BUCKET not set; skipping loot round-trip test");
        return;
    };
    let shared = aws_config::defaults(BehaviorVersion::latest())
        .region(Region::new("us-east-1"))
        .endpoint_url(endpoint)
        .load()
        .await;
    let client = Client::from_conf(aws_sdk_s3::config::Builder::from(&shared).force_path_style(true).build());

    let master = [7_u8; 32];
    let plaintext = vec![0xAB_u8; 5 * 1024 * 1024];
    let key = format!("tests/loot/{}", uuid::Uuid::new_v4());

    let (sha, wrapped_a) = s3::put_encrypted_artifact(&client, &bucket, &key, &master, &plaintext)
        .await
        .expect("put");
    assert_eq!(sha, hex::encode(Sha256::digest(&plaintext)));

    let back = s3::get_decrypted_artifact(&client, &bucket, &key, &master).await.expect("get");
    assert_eq!(back, plaintext, "round trip must return the original bytes");

    // Compromising a different master key must not open the object.
    assert!(s3::get_decrypted_artifact(&client, &bucket, &key, &[9_u8; 32]).await.is_err());

    // Every object gets a fresh DEK, so identical plaintext wraps differently.
    let key_two = format!("{key}-2");
    let (_, wrapped_b) = s3::put_encrypted_artifact(&client, &bucket, &key_two, &master, &plaintext)
        .await
        .expect("put second");
    assert_ne!(wrapped_a, wrapped_b);

    s3::delete_object(&client, &bucket, &key).await.expect("cleanup");
    s3::delete_object(&client, &bucket, &key_two).await.expect("cleanup");
}
