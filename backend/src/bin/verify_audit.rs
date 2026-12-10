use sqlx::PgPool;

use platform_backend::audit::verify;
use platform_backend::config::AppConfig;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    let cfg = AppConfig::from_env()?;
    let pool = PgPool::connect(&cfg.database_url).await?;

    let report = verify::verify_audit_chain(&pool).await?;
    println!("{}", serde_json::to_string_pretty(&report)?);
    if !report.valid {
        std::process::exit(2);
    }
    Ok(())
}
