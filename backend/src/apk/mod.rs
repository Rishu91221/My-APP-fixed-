//! Dashboard-driven agent APK builder.
//! Dispatches a GitHub Actions workflow to build and sign the APK, polls
//! step progress into `log_tail`, downloads/extracts the artifact zip, and
//! serves the resulting APK for download.

use chrono::{DateTime, Utc};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::{BufReader, BufWriter};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::error::{ApiError, AppResult};

const GH_API: &str = "https://api.github.com";
const GH_POLL_EVERY: Duration = Duration::from_secs(5);
const GH_MAX_WAIT: Duration = Duration::from_secs(45 * 60);
const MAX_LOG_TAIL_BYTES: usize = 32 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ApkBuildState {
    Queued,
    Running,
    Succeeded,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkBuildRequest {
    /// C2 / API base URL baked into the APK (e.g. https://c2.example.com)
    pub server_url: String,
    /// Visible app label / res app_name
    #[serde(default = "default_app_name")]
    pub app_name: String,
    /// Optional reverse-DNS applicationId override
    #[serde(default)]
    pub application_id: Option<String>,
    /// Optional TLS cert SHA-256 pin (hex, no colons)
    #[serde(default)]
    pub cert_sha256: Option<String>,
    #[serde(default = "default_version_name")]
    pub version_name: String,
    #[serde(default = "default_version_code")]
    pub version_code: i32,
    /// debug | release
    #[serde(default = "default_build_type")]
    pub build_type: String,
}

fn default_app_name() -> String {
    "System Service".into()
}
fn default_version_name() -> String {
    "1.0.0".into()
}
fn default_version_code() -> i32 {
    1
}
fn default_build_type() -> String {
    "debug".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkBuildJob {
    pub id: Uuid,
    pub state: ApkBuildState,
    pub request: ApkBuildRequest,
    pub created_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub log_tail: String,
    pub apk_path: Option<String>,
    pub apk_sha256: Option<String>,
    pub signed: bool,
    pub signer: Option<String>,
    pub error: Option<String>,
    pub created_by: String,
}

#[derive(Clone, Default)]
pub struct ApkBuildRegistry {
    inner: Arc<RwLock<Vec<ApkBuildJob>>>,
}

impl ApkBuildRegistry {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(RwLock::new(Vec::new())),
        }
    }

    pub async fn list(&self) -> Vec<ApkBuildJob> {
        let guard = self.inner.read().await;
        let mut jobs = guard.clone();
        jobs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        jobs
    }

    pub async fn get(&self, id: Uuid) -> Option<ApkBuildJob> {
        self.inner.read().await.iter().find(|j| j.id == id).cloned()
    }

    async fn upsert(&self, job: ApkBuildJob) {
        let mut guard = self.inner.write().await;
        if let Some(slot) = guard.iter_mut().find(|j| j.id == job.id) {
            *slot = job;
        } else {
            guard.push(job);
            // retain last 50 builds in memory
            if guard.len() > 50 {
                let drain = guard.len() - 50;
                guard.drain(0..drain);
            }
        }
    }
}

fn cap_log_tail(mut log: String) -> String {
    if log.len() > MAX_LOG_TAIL_BYTES {
        let mut idx = log.len() - MAX_LOG_TAIL_BYTES;
        while !log.is_char_boundary(idx) && idx < log.len() {
            idx += 1;
        }
        log = log.split_off(idx);
    }
    log
}

fn builds_output_dir() -> PathBuf {
    if let Ok(p) = std::env::var("APK_BUILD_OUTPUT_DIR") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    std::env::temp_dir().join("platform_apk_builds")
}

struct GhConfig {
    token: String,
    repo: String,
    workflow: String,
    git_ref: String,
}

fn gh_config() -> Result<GhConfig, String> {
    let need = |k: &str| {
        std::env::var(k).map_err(|_| format!("env var {k} is not set on the API host"))
    };
    Ok(GhConfig {
        token: need("GH_DISPATCH_TOKEN")?,
        repo: need("GH_REPO")?,
        workflow: std::env::var("GH_WORKFLOW").unwrap_or_else(|_| "build-apk.yml".into()),
        git_ref: std::env::var("GH_REF").unwrap_or_else(|_| "main".into()),
    })
}

fn gh_get(client: &reqwest::Client, cfg: &GhConfig, url: &str) -> reqwest::RequestBuilder {
    client
        .get(url)
        .bearer_auth(&cfg.token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
}

async fn gh_json(client: &reqwest::Client, cfg: &GhConfig, url: &str) -> Result<Value, String> {
    gh_get(client, cfg, url)
        .send()
        .await
        .map_err(|e| format!("GitHub request failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("GitHub returned an error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("GitHub response unreadable: {e}"))
}

/// Finds the workflow run whose run-name (display_title) matches the build title.
async fn find_run_id(
    client: &reqwest::Client,
    cfg: &GhConfig,
    title: &str,
) -> Result<Option<u64>, String> {
    let url = format!(
        "{GH_API}/repos/{}/actions/workflows/{}/runs?event=workflow_dispatch&per_page=100",
        cfg.repo, cfg.workflow
    );
    let v = gh_json(client, cfg, &url).await?;
    Ok(v["workflow_runs"].as_array().and_then(|runs| {
        runs.iter()
            .find(|r| r["display_title"].as_str() == Some(title))
            .and_then(|r| r["id"].as_u64())
    }))
}

/// Turns the run's job steps into a readable progress log.
fn render_steps(jobs: &Value) -> String {
    let mut out = String::new();
    if let Some(steps) = jobs["jobs"].get(0).and_then(|j| j["steps"].as_array()) {
        for s in steps {
            let name = s["name"].as_str().unwrap_or("?");
            let mark = match (s["status"].as_str(), s["conclusion"].as_str()) {
                (Some("completed"), Some("success")) => "[done]   ",
                (Some("completed"), _) => "[failed] ",
                (Some("in_progress"), _) => "[running]",
                _ => "[queued] ",
            };
            out.push_str(&format!("{mark} {name}\n"));
        }
    }
    cap_log_tail(out)
}

/// Streams the HTTP response body straight to `zip_path` without buffering the whole archive in RAM.
async fn download_to_file(
    client: &reqwest::Client,
    cfg: &GhConfig,
    download_url: &str,
    zip_path: &Path,
) -> Result<(), String> {
    let resp = gh_get(client, cfg, download_url)
        .send()
        .await
        .map_err(|e| format!("artifact download failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("artifact download rejected: {e}"))?;

    let file = tokio::fs::File::create(zip_path)
        .await
        .map_err(|e| format!("create temp artifact zip: {e}"))?;
    let mut writer = tokio::io::BufWriter::with_capacity(64 * 1024, file);
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let data = chunk.map_err(|e| format!("artifact stream error: {e}"))?;
        writer
            .write_all(&data)
            .await
            .map_err(|e| format!("write temp artifact zip: {e}"))?;
    }

    writer
        .flush()
        .await
        .map_err(|e| format!("flush temp artifact zip: {e}"))?;
    Ok(())
}

/// Extracts entries from `zip_path` into `dest` using streaming I/O so large APKs are not buffered in RAM.
fn extract_zip_from_file(zip_path: &Path, dest: &Path) -> Result<Vec<PathBuf>, String> {
    let zip_file = std::fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let reader = BufReader::with_capacity(64 * 1024, zip_file);
    let mut zip = zip::ZipArchive::new(reader).map_err(|e| e.to_string())?;
    let mut written = Vec::new();

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_dir() {
            continue;
        }
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| "artifact contains an unsafe or invalid path".to_string())?;
        let name = enclosed
            .file_name()
            .ok_or_else(|| "artifact contains an invalid entry".to_string())?;
        let out_path = dest.join(name);
        let out_file = std::fs::File::create(&out_path).map_err(|e| e.to_string())?;
        let mut writer = BufWriter::with_capacity(64 * 1024, out_file);
        std::io::copy(&mut entry, &mut writer).map_err(|e| e.to_string())?;
        std::io::Write::flush(&mut writer).map_err(|e| e.to_string())?;
        written.push(out_path);
    }

    Ok(written)
}

pub async fn enqueue_build(
    registry: &ApkBuildRegistry,
    req: ApkBuildRequest,
    created_by: String,
) -> AppResult<ApkBuildJob> {
    let build_type = req.build_type.to_lowercase();
    if build_type != "debug" && build_type != "release" {
        return Err(ApiError::BadRequest(
            "build_type must be debug or release".into(),
        ));
    }
    if req.server_url.trim().is_empty() {
        return Err(ApiError::BadRequest("server_url is required".into()));
    }
    if req.version_code < 1 {
        return Err(ApiError::BadRequest("version_code must be >= 1".into()));
    }
    gh_config().map_err(ApiError::Config)?;

    let id = Uuid::new_v4();
    let out_dir = builds_output_dir().join(id.to_string());
    std::fs::create_dir_all(&out_dir)
        .map_err(|e| ApiError::Internal(format!("create build dir: {e}")))?;

    let job = ApkBuildJob {
        id,
        state: ApkBuildState::Queued,
        request: req.clone(),
        created_at: Utc::now(),
        started_at: None,
        finished_at: None,
        log_tail: String::new(),
        apk_path: None,
        apk_sha256: None,
        signed: false,
        signer: None,
        error: None,
        created_by,
    };
    registry.upsert(job.clone()).await;

    let spawn_registry = registry.clone();
    tokio::spawn(async move {
        run_build_job(spawn_registry, job, out_dir, req).await;
    });

    registry
        .get(id)
        .await
        .ok_or_else(|| ApiError::Internal("job vanished".into()))
}

async fn run_build_job(
    registry: ApkBuildRegistry,
    mut job: ApkBuildJob,
    out_dir: PathBuf,
    req: ApkBuildRequest,
) {
    job.state = ApkBuildState::Running;
    job.started_at = Some(Utc::now());
    registry.upsert(job.clone()).await;

    if let Err(e) = dispatch_and_wait(&registry, &mut job, &out_dir, &req).await {
        job.state = ApkBuildState::Failed;
        job.error = Some(e);
    }

    job.finished_at = Some(Utc::now());
    registry.upsert(job).await;
}

async fn dispatch_and_wait(
    registry: &ApkBuildRegistry,
    job: &mut ApkBuildJob,
    out_dir: &Path,
    req: &ApkBuildRequest,
) -> Result<(), String> {
    let cfg = gh_config()?;
    let client = reqwest::Client::builder()
        .user_agent("platform-backend")
        .build()
        .map_err(|e| e.to_string())?;

    let build_id = job.id.to_string();
    let run_title = format!("build-{build_id}");
    let build_type = req.build_type.to_lowercase();

    // 1. Dispatch the workflow. GitHub returns 204 with no body.
    let inputs = serde_json::json!({
        "build_id": build_id,
        "server_url": req.server_url.trim().trim_end_matches('/'),
        "app_name": req.app_name,
        "application_id": req.application_id.clone().unwrap_or_else(|| "com.platform.agent".into()),
        "cert_sha256": req.cert_sha256.clone().unwrap_or_default(),
        "version_name": req.version_name,
        "version_code": req.version_code.to_string(),
        "build_type": build_type,
    });
    let dispatch_url = format!(
        "{GH_API}/repos/{}/actions/workflows/{}/dispatches",
        cfg.repo, cfg.workflow
    );
    client
        .post(&dispatch_url)
        .bearer_auth(&cfg.token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .json(&serde_json::json!({ "ref": cfg.git_ref, "inputs": inputs }))
        .send()
        .await
        .map_err(|e| format!("dispatch failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("GitHub rejected the dispatch: {e}"))?;

    // 2. Find the run GitHub created for this build (retry while it appears).
    let mut run_id = None;
    for _ in 0..30 {
        tokio::time::sleep(Duration::from_secs(2)).await;
        if let Some(id) = find_run_id(&client, &cfg, &run_title).await? {
            run_id = Some(id);
            break;
        }
    }
    let run_id = run_id.ok_or("dispatched, but the GitHub run did not appear")?;

    // 3. Poll until the run completes, mirroring its steps into log_tail.
    let started = Instant::now();
    let run_url = format!("{GH_API}/repos/{}/actions/runs/{run_id}", cfg.repo);
    let html_url;
    loop {
        let run = gh_json(&client, &cfg, &run_url).await?;
        let jobs = gh_json(&client, &cfg, &format!("{run_url}/jobs")).await?;
        job.log_tail = render_steps(&jobs);
        registry.upsert(job.clone()).await;

        if run["status"].as_str() == Some("completed") {
            html_url = run["html_url"].as_str().unwrap_or("").to_string();
            let conclusion = run["conclusion"].as_str().unwrap_or("unknown");
            if conclusion != "success" {
                return Err(format!("GitHub build {conclusion}. Logs: {html_url}"));
            }
            break;
        }
        if started.elapsed() > GH_MAX_WAIT {
            return Err("timed out waiting for the GitHub build".into());
        }
        tokio::time::sleep(GH_POLL_EVERY).await;
    }

    // 4. Stream the artifact zip to disk and extract it without buffering whole files in RAM.
    let arts = gh_json(&client, &cfg, &format!("{run_url}/artifacts")).await?;
    let want = format!("apk-{build_id}");
    let download_url = arts["artifacts"]
        .as_array()
        .and_then(|a| a.iter().find(|x| x["name"].as_str() == Some(want.as_str())))
        .and_then(|x| x["archive_download_url"].as_str())
        .ok_or("artifact not found on the GitHub run")?
        .to_string();

    std::fs::create_dir_all(out_dir).map_err(|e| e.to_string())?;
    let zip_path = out_dir.join("artifact.zip");
    download_to_file(&client, &cfg, &download_url, &zip_path).await?;

    let extract_res = extract_zip_from_file(&zip_path, out_dir);
    let _ = std::fs::remove_file(&zip_path);
    let files = extract_res?;

    // 5. Read metadata and locate the APK.
    let meta: Value = files
        .iter()
        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("json"))
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or(Value::Null);

    let apk_path = files
        .iter()
        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("apk"))
        .ok_or("artifact contains no APK")?;

    let signed = meta["signed"].as_bool().unwrap_or(false);
    if build_type == "release" && !signed {
        job.apk_path = Some(apk_path.display().to_string());
        job.apk_sha256 = sha256_file(apk_path);
        return Err(
            "release APK was produced but is not signed. Check the GitHub signing secrets.".into(),
        );
    }

    job.apk_path = Some(apk_path.display().to_string());
    job.apk_sha256 = sha256_file(apk_path);
    job.signed = signed || build_type == "debug";
    job.signer = meta["signer"]
        .as_str()
        .map(str::to_string)
        .or_else(|| (build_type == "debug").then(|| "android-debug".to_string()));
    job.state = ApkBuildState::Succeeded;
    job.error = None;
    let mut updated_log = job.log_tail.clone();
    updated_log.push_str(&format!("\nAPK ready. Run: {html_url}\n"));
    job.log_tail = cap_log_tail(updated_log);
    Ok(())
}

fn sha256_file(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut hasher = Sha256::new();
    std::io::copy(&mut reader, &mut hasher).ok()?;
    Some(format!("{:x}", hasher.finalize()))
}

pub fn resolve_download_path(job: &ApkBuildJob) -> AppResult<PathBuf> {
    let path = job
        .apk_path
        .as_ref()
        .ok_or_else(|| ApiError::BadRequest("APK not ready".into()))?;
    let p = PathBuf::from(path);
    if !p.exists() {
        return Err(ApiError::NotFound("APK file missing on disk".into()));
    }
    Ok(p)
}

pub async fn ensure_apk_ready(
    registry: &ApkBuildRegistry,
    id: Uuid,
) -> AppResult<ApkBuildJob> {
    if let Some(job) = registry.get(id).await {
        if let Ok(path) = resolve_download_path(&job) {
            if path.exists() && job.state == ApkBuildState::Succeeded {
                return Ok(job);
            }
        }
    }

    let cfg = gh_config().map_err(ApiError::Config)?;
    let client = reqwest::Client::builder()
        .user_agent("platform-backend")
        .build()
        .map_err(|e| ApiError::Internal(format!("http client: {e}")))?;

    let run_title = format!("build-{id}");
    let run_id = find_run_id(&client, &cfg, &run_title)
        .await
        .map_err(ApiError::Internal)?
        .ok_or_else(|| ApiError::NotFound("build not found".into()))?;

    let run_url = format!("{GH_API}/repos/{}/actions/runs/{run_id}", cfg.repo);
    let run = gh_json(&client, &cfg, &run_url)
        .await
        .map_err(ApiError::Internal)?;

    if run["status"].as_str() != Some("completed") {
        return Err(ApiError::BadRequest("APK build is still in progress".into()));
    }
    if run["conclusion"].as_str() != Some("success") {
        return Err(ApiError::BadRequest("APK build did not succeed".into()));
    }

    let arts = gh_json(&client, &cfg, &format!("{run_url}/artifacts"))
        .await
        .map_err(ApiError::Internal)?;
    let want = format!("apk-{id}");
    let download_url = arts["artifacts"]
        .as_array()
        .and_then(|a| a.iter().find(|x| x["name"].as_str() == Some(want.as_str())))
        .and_then(|x| x["archive_download_url"].as_str())
        .ok_or_else(|| ApiError::NotFound("APK artifact not found".into()))?
        .to_string();

    let out_dir = builds_output_dir().join(id.to_string());
    std::fs::create_dir_all(&out_dir)
        .map_err(|e| ApiError::Internal(format!("create build dir: {e}")))?;

    let zip_path = out_dir.join("artifact.zip");
    download_to_file(&client, &cfg, &download_url, &zip_path)
        .await
        .map_err(ApiError::Internal)?;

    let extract_res = extract_zip_from_file(&zip_path, &out_dir);
    let _ = std::fs::remove_file(&zip_path);
    let files = extract_res.map_err(ApiError::Internal)?;

    let apk_path = files
        .iter()
        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("apk"))
        .ok_or_else(|| ApiError::NotFound("artifact contains no APK".into()))?;

    let meta: Value = files
        .iter()
        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("json"))
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or(Value::Null);

    let now = Utc::now();
    let job = match registry.get(id).await {
        Some(mut existing) => {
            existing.state = ApkBuildState::Succeeded;
            existing.finished_at.get_or_insert(now);
            existing.apk_path = Some(apk_path.display().to_string());
            existing.apk_sha256 = existing.apk_sha256.or_else(|| sha256_file(apk_path));
            existing.signed = existing.signed || meta["signed"].as_bool().unwrap_or(false);
            existing.signer = existing
                .signer
                .or_else(|| meta["signer"].as_str().map(str::to_string));
            existing.error = None;
            existing
        }
        None => ApkBuildJob {
            id,
            state: ApkBuildState::Succeeded,
            request: ApkBuildRequest {
                server_url: String::new(),
                app_name: default_app_name(),
                application_id: None,
                cert_sha256: None,
                version_name: default_version_name(),
                version_code: default_version_code(),
                build_type: default_build_type(),
            },
            created_at: now,
            started_at: Some(now),
            finished_at: Some(now),
            log_tail: String::new(),
            apk_path: Some(apk_path.display().to_string()),
            apk_sha256: sha256_file(apk_path),
            signed: meta["signed"].as_bool().unwrap_or(false),
            signer: meta["signer"].as_str().map(str::to_string),
            error: None,
            created_by: "github-artifact".into(),
        },
    };

    registry.upsert(job.clone()).await;
    Ok(job)
}
