use sqlx::PgPool;
use std::env;

use platform_backend::config::AppConfig;
use platform_backend::deadman;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    let cfg = AppConfig::from_env()?;

    let mut shares_raw = None;
    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--shares" {
            shares_raw = args.next();
        }
    }

    let raw = shares_raw.ok_or("Usage: recover_deadman --shares 01:hex,02:hex,03:hex")?;
    let shares: Vec<String> = raw.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();

    let pool = PgPool::connect(&cfg.database_url).await?;
    let ok = deadman::recover_with_shares(&pool, &shares).await?;
    println!("Deadman recovery status: {ok}");
    if !ok {
        std::process::exit(1);
    }
    Ok(())
}
