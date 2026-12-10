//! Deadman lifecycle against a real Postgres: arm, heartbeat, and recover.
//! Set TEST_DATABASE_URL to run; without it the test is skipped.
//! It resets deadman_state row 1, so point it at a disposable database only.
//! Destruct is not covered here: execute_destruct_sequence needs a full AppState.

use platform_backend::deadman::{
    arm_deadman_switch, disarm_with_shares, export_arm_shares, record_heartbeat, recover_with_shares,
};
use sqlx::postgres::PgPoolOptions;

#[tokio::test]
async fn deadman_arm_heartbeat_recover_lifecycle() {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("TEST_DATABASE_URL not set; skipping deadman lifecycle test");
        return;
    };
    let pool = PgPoolOptions::new().max_connections(4).connect(&url).await.expect("connect");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrations");
    sqlx::query("UPDATE deadman_state SET armed = FALSE, triggered = FALSE WHERE id = 1")
        .execute(&pool)
        .await
        .expect("reset");

    // Arm with a 2-of-3 threshold.
    let master_key = [5_u8; 32];
    let total = arm_deadman_switch(&pool, &master_key, 2, 3, 3600).await.expect("arm");
    assert_eq!(total, 3);
    let armed: bool = sqlx::query_scalar("SELECT armed FROM deadman_state WHERE id = 1")
        .fetch_one(&pool)
        .await
        .expect("read armed");
    assert!(armed, "arming must set armed = TRUE");

    let shares = export_arm_shares(&pool, &master_key).await.expect("export shares");
    assert_eq!(shares.len(), 3);

    // Heartbeat must succeed while armed.
    record_heartbeat(&pool).await.expect("heartbeat");

    // Below threshold: one share must not recover the switch.
    let recovered = recover_with_shares(&pool, &shares[..1]).await;
    assert!(
        recovered.is_err(),
        "fewer shares than threshold must be refused"
    );
    let still_armed: bool = sqlx::query_scalar("SELECT armed FROM deadman_state WHERE id = 1")
        .fetch_one(&pool)
        .await
        .expect("read armed after refusal");
    assert!(still_armed, "refused recovery must leave the switch armed");

    // At threshold: two valid shares recover and disarm.
    let recovered = recover_with_shares(&pool, &shares[..2]).await.expect("recover with quorum");
    assert!(recovered, "a quorum of valid shares must recover");
    let armed_after: bool = sqlx::query_scalar("SELECT armed FROM deadman_state WHERE id = 1")
        .fetch_one(&pool)
        .await
        .expect("read armed after recovery");
    assert!(!armed_after, "successful recovery must disarm the switch");

    // Disarming an already disarmed switch must be rejected.
    assert!(disarm_with_shares(&pool, &shares[..2]).await.is_err());
}
