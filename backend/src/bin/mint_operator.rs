use sqlx::PgPool;
use std::env;

use platform_backend::config::AppConfig;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    let cfg = AppConfig::from_env()?;

    let mut email = None;
    let mut password = None;
    let mut role = "admin".to_string();

    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--email" => email = args.next(),
            "--password" => password = args.next(),
            "--role" => {
                if let Some(r) = args.next() {
                    role = r;
                }
            }
            _ => {}
        }
    }

    let email = email.ok_or("Usage: mint_operator --email <email> --password <pass> [--role admin|operator|auditor]")?;
    let password = password.ok_or("Missing --password")?;
    let pw_hash = platform_backend::auth::handlers::hash_password(&password)
        .map_err(|e| format!("password hash failed: {e:?}"))?;

    let pool = PgPool::connect(&cfg.database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;

    let id: uuid::Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO operators (email, role, password_hash, mfa_enabled, active)
        VALUES ($1, $2, $3, FALSE, TRUE)
        ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password_hash = EXCLUDED.password_hash, active = TRUE
        RETURNING id
        "#,
    )
    .bind(&email)
    .bind(&role)
    .bind(&pw_hash)
    .fetch_one(&pool)
    .await?;

    println!("Provisioned operator {email} (id={id}, role={role})");
    Ok(())
}
