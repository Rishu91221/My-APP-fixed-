use rand::{rngs::OsRng, RngCore};
use sqlx::PgPool;
use std::env;
use uuid::Uuid;

use platform_backend::config::AppConfig;
use platform_backend::crypto::dek;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    let cfg = AppConfig::from_env()?;

    let mut device_id_str = None;
    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--device-id" {
            device_id_str = args.next();
        }
    }
    let device_id: Uuid = device_id_str
        .ok_or("Usage: rotate_dek --device-id <uuid>")?
        .parse()?;

    let pool = PgPool::connect(&cfg.database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;

    let mut raw_dek = [0u8; 32];
    OsRng.fill_bytes(&mut raw_dek);
    let wrapped = dek::wrap_key(&cfg.master_key, &raw_dek)?;

    let current_gen: Option<i32> = sqlx::query_scalar(
        "SELECT COALESCE(MAX(generation), 0) FROM dek_history WHERE device_id = $1",
    )
    .bind(device_id)
    .fetch_one(&pool)
    .await?;

    let next_gen = current_gen.unwrap_or(0) + 1;

    sqlx::query("UPDATE dek_history SET active = FALSE WHERE device_id = $1")
        .bind(device_id)
        .execute(&pool)
        .await?;

    sqlx::query(
        "INSERT INTO dek_history (device_id, generation, wrapped_dek, active) VALUES ($1, $2, $3, TRUE)",
    )
    .bind(device_id)
    .bind(next_gen)
    .bind(&wrapped)
    .execute(&pool)
    .await?;

    println!("Rotated DEK for device {device_id} to generation {next_gen}");
    Ok(())
}
