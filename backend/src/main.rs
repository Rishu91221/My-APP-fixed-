use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::task::{AbortHandle, JoinHandle};
use tracing::{error, info, warn};

use platform_backend::audit;
use platform_backend::config::AppConfig;
use platform_backend::deadman;
use platform_backend::error::AppResult;
use platform_backend::gateway::routes;
use platform_backend::shutdown;
use platform_backend::state::AppState;
use platform_backend::stream;
use platform_backend::task::expiry;
use platform_backend::telemetry;
use platform_backend::retention;

#[tokio::main]
async fn main() -> AppResult<()> {
    dotenvy::dotenv().ok();

    // Install the rustls crypto provider exactly ONCE, before any TLS connections (Redis, NATS, AWS).
    // Ignore the error: it only means a provider is already installed by another library.
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();

    telemetry::init_tracing();
    let metrics_handle = telemetry::init_metrics()?;

    let cfg = AppConfig::from_env()?;
    
    // Bind to Render's PORT env var if present, otherwise fallback to BIND_ADDR from .env
    let bind_addr: SocketAddr = if let Ok(port) = std::env::var("PORT") {
        format!("0.0.0.0:{}", port).parse()?
    } else {
        cfg.bind_addr.parse()?
    };

    let state = Arc::new(AppState::initialize(cfg.clone(), metrics_handle).await?);

    sqlx::migrate!("./migrations").run(&state.db).await?;
    info!("Database migrations applied successfully");

    let shutdown = tokio_util::sync::CancellationToken::new();
    let mut aborts: Vec<AbortHandle> = Vec::new();
    let mut watchers: Vec<JoinHandle<()>> = Vec::new();

    let (abort, watcher) = supervise(
        "lease_sweeper",
        tokio::spawn(expiry::run_lease_sweeper(state.clone(), Duration::from_secs(15), shutdown.clone())),
    );
    aborts.push(abort);
    watchers.push(watcher);

    let (abort, watcher) = supervise(
        "audit_anchor",
        tokio::spawn(audit::run_anchor_worker(
            state.clone(),
            Duration::from_secs(cfg.audit_anchor_interval_sec),
            shutdown.clone(),
        )),
    );
    aborts.push(abort);
    watchers.push(watcher);

    let (abort, watcher) = supervise(
        "retention",
        tokio::spawn(retention::run_retention_worker(
            state.clone(),
            Duration::from_secs(3600),
            shutdown.clone(),
        )),
    );
    aborts.push(abort);
    watchers.push(watcher);

    let (abort, watcher) = supervise(
        "deadman_monitor",
        tokio::spawn(deadman::heartbeat::run_deadman_monitor(state.clone(), Duration::from_secs(30), shutdown.clone())),
    );
    aborts.push(abort);
    watchers.push(watcher);

    let (abort, watcher) = supervise(
        "nats_frame_relay",
        tokio::spawn(stream::relay::run_nats_frame_relay(state.clone(), shutdown.clone())),
    );
    aborts.push(abort);
    watchers.push(watcher);

    let app = routes::build_router(state.clone());
    let listener = TcpListener::bind(bind_addr).await?;
    info!("Platform backend listening on {}", bind_addr);

    let served = axum::serve(listener, app)
        .with_graceful_shutdown(shutdown::shutdown_signal())
        .await;

    // Drain background work: signal cancellation, give each task a bounded time to exit, then abort stragglers.
    shutdown.cancel();
    let drain_secs = std::env::var("SHUTDOWN_DRAIN_SECONDS").ok().and_then(|s| s.parse().ok()).unwrap_or(5u64);
    for watcher in watchers {
        let _ = tokio::time::timeout(Duration::from_secs(drain_secs), watcher).await;
    }
    for abort in &aborts {
        abort.abort();
    }

    served?;
    warn!("Server shutdown complete");
    Ok(())
}

/// Logs how a background task ends, including panics that would otherwise go unnoticed.
fn supervise<T: Send + 'static>(name: &'static str, handle: JoinHandle<T>) -> (AbortHandle, JoinHandle<()>) {
    let abort = handle.abort_handle();
    let watcher = tokio::spawn(async move {
        match handle.await {
            Ok(_) => warn!(task = name, "background task exited"),
            Err(e) if e.is_panic() => error!(task = name, "background task panicked"),
            Err(e) => warn!(task = name, error = %e, "background task cancelled"),
        }
    });
    (abort, watcher)
}
