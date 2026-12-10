//! Audit chain integrity against a real Postgres. Set TEST_DATABASE_URL to run; without it the test is skipped.
//! It truncates audit_log and the Merkle tables, so point it at a disposable database only.

use platform_backend::audit::{record_event, verify::verify_audit_chain};
use serde_json::json;
use sqlx::postgres::PgPoolOptions;

#[tokio::test]
async fn audit_chain_and_anchor_chain_integrity() {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("TEST_DATABASE_URL not set; skipping audit integrity test");
        return;
    };
    let pool = PgPoolOptions::new().max_connections(4).connect(&url).await.expect("connect");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrations");
    sqlx::query("TRUNCATE audit_log, merkle_proofs, merkle_anchors RESTART IDENTITY CASCADE")
        .execute(&pool)
        .await
        .expect("truncate");

    // 1. A hundred events with nested, multi-key details must verify.
    for i in 0..100 {
        record_event(
            &pool,
            "tester",
            "test.event",
            &format!("res:{i}"),
            json!({ "a": 1, "b": { "d": 3, "c": 2 }, "list": [ { "z": 1, "y": 2 }, i ], "unicode": "é" }),
        )
        .await
        .expect("record");
    }
    let report = verify_audit_chain(&pool).await.expect("verify");
    assert!(report.valid, "clean chain must verify");
    assert_eq!(report.checked_entries, 100);
    assert!(report.anchor_chain_valid);

    // 2. Changing one stored value must break the chain at exactly that row.
    sqlx::query("UPDATE audit_log SET details_json = '{\"a\":2,\"b\":{\"c\":2,\"d\":3}}' WHERE seq = 50")
        .execute(&pool)
        .await
        .expect("tamper");
    let report = verify_audit_chain(&pool).await.expect("verify tampered");
    assert!(!report.valid, "tampered details must fail verification");
    assert_eq!(report.broken_at_seq, Some(50));

    // 3. Anchor chain: three linked anchors verify; deleting the middle one must fail the check.
    sqlx::query("TRUNCATE audit_log, merkle_proofs, merkle_anchors RESTART IDENTITY CASCADE")
        .execute(&pool)
        .await
        .expect("truncate for anchor test");
    let mut prev: Option<i64> = None;
    let mut ids = Vec::new();
    for n in 0..3 {
        let id: i64 = sqlx::query_scalar(
            "INSERT INTO merkle_anchors (root_hash, leaf_count, start_seq, end_seq, anchor_ref, prev_anchor_id) \
             VALUES ($1, 1, 1, 1, 'ref', $2) RETURNING id",
        )
        .bind(format!("root-{n}"))
        .bind(prev)
        .fetch_one(&pool)
        .await
        .expect("insert anchor");
        ids.push(id);
        prev = Some(id);
    }
    let report = verify_audit_chain(&pool).await.expect("verify anchors");
    assert!(report.anchor_chain_valid, "intact anchor chain must verify");

    sqlx::query("DELETE FROM merkle_anchors WHERE id = $1")
        .bind(ids[1])
        .execute(&pool)
        .await
        .expect("delete middle anchor");
    let report = verify_audit_chain(&pool).await.expect("verify after deletion");
    assert!(!report.anchor_chain_valid, "deleted anchor must break the anchor chain");
    assert!(!report.valid);

    // 4. Tail truncation: removing the newest rows after anchoring must be detected.
    sqlx::query("TRUNCATE audit_log, merkle_proofs, merkle_anchors RESTART IDENTITY CASCADE")
        .execute(&pool)
        .await
        .expect("truncate for tail test");
    for i in 0..5 {
        record_event(&pool, "tester", "test.tail", &format!("tail:{i}"), json!({ "i": i }))
            .await
            .expect("record tail");
    }
    sqlx::query(
        "INSERT INTO merkle_anchors (root_hash, leaf_count, start_seq, end_seq, anchor_ref, prev_anchor_id) \
         VALUES ('tail-root', 5, 1, 5, 'tail-ref', NULL)",
    )
    .execute(&pool)
    .await
    .expect("insert tail anchor");
    let report = verify_audit_chain(&pool).await.expect("verify before tail truncation");
    assert!(report.valid, "fully anchored log must verify");

    sqlx::query("DELETE FROM audit_log WHERE seq = 5")
        .execute(&pool)
        .await
        .expect("truncate tail row");
    let report = verify_audit_chain(&pool).await.expect("verify after tail truncation");
    assert!(!report.valid, "tail truncation below the newest anchor must fail verification");
    assert_eq!(report.broken_at_seq, Some(5));
}
