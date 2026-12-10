use aws_config::BehaviorVersion;
use aws_sdk_s3::config::{Credentials, Region};
use aws_sdk_s3::Client as S3Client;
use metrics_exporter_prometheus::PrometheusHandle;
use redis::aio::ConnectionManager;
use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::broadcast;

use crate::apk::ApkBuildRegistry;
use crate::config::AppConfig;
use crate::error::AppResult;
use crate::stream::device_relay::DeviceRegistry;
use crate::stream::frame_hub::RelayFrame;
use crate::task::lease::LeaseManager;

#[derive(Clone)]
pub struct AppState {
    pub config: AppConfig,
    /// Primary write pool (C-6).
    pub db: PgPool,
    /// Read-preferring pool (same URL by default; set DATABASE_READ_URL for a replica).
    pub db_read: PgPool,
    pub redis: ConnectionManager,
    pub nats: async_nats::Client,
    pub s3: S3Client,
    pub leases: LeaseManager,
    pub frame_tx: broadcast::Sender<RelayFrame>,
    pub metrics: PrometheusHandle,
    pub device_registry: Arc<DeviceRegistry>,
    pub apk_builds: ApkBuildRegistry,
}

impl AppState {
    pub async fn initialize(config: AppConfig, metrics: PrometheusHandle) -> AppResult<Self> {
        let max_pool_conns = std::env::var("DB_MAX_CONNECTIONS")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .filter(|&n| n >= 1)
            .unwrap_or(8);

        let db = PgPoolOptions::new()
            .max_connections(max_pool_conns)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&config.database_url)
            .await?;

        let read_url = std::env::var("DATABASE_READ_URL")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| config.database_url.clone());

        let db_read = if read_url == config.database_url {
            db.clone()
        } else {
            PgPoolOptions::new()
                .max_connections(max_pool_conns)
                .acquire_timeout(Duration::from_secs(5))
                .connect(&read_url)
                .await?
        };

        let redis_client = redis::Client::open(config.redis_url.as_str())?;
        let redis = ConnectionManager::new(redis_client)
            .await
            .map_err(|e| crate::error::ApiError::ServiceUnavailable(format!("redis connect error: {e}")))?;

        let nats_url = if config.nats_url.trim().is_empty() {
            "nats://127.0.0.1:4222".to_string()
        } else {
            config.nats_url.clone()
        };

        let nats = if let Ok(creds_path) = std::env::var("NATS_CREDS_PATH") {
            async_nats::ConnectOptions::with_credentials_file(std::path::Path::new(&creds_path))
                .await
                .map_err(|e| crate::error::ApiError::ServiceUnavailable(format!("nats creds file error: {e}")))?
                .connect(&nats_url)
                .await
                .map_err(|e| crate::error::ApiError::ServiceUnavailable(format!("nats connect error: {e}")))?
        } else {
            async_nats::connect(&nats_url)
                .await
                .map_err(|e| crate::error::ApiError::ServiceUnavailable(format!("nats error: {e}")))?
        };

        let creds = Credentials::new(
            config.s3_access_key.clone(),
            config.s3_secret_key.clone(),
            None,
            None,
            "static",
        );

        let s3_cfg = aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new(config.s3_region.clone()))
            .endpoint_url(config.s3_endpoint.clone())
            .credentials_provider(creds)
            .force_path_style(true)
            .build();
        let s3 = S3Client::from_conf(s3_cfg);

        let (frame_tx, _) = broadcast::channel::<RelayFrame>(1024);

        Ok(Self {
            config,
            db,
            db_read,
            redis,
            nats,
            s3,
            leases: LeaseManager::new(),
            frame_tx,
            metrics,
            device_registry: Arc::new(DeviceRegistry::new()),
            apk_builds: ApkBuildRegistry::new(),
        })
    }
}
