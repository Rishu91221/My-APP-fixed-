//! Live HTTP e2e — run with:
//!   E2E_BASE_URL=http://127.0.0.1:8080 cargo test --test e2e_http -- --ignored --nocapture
//! Requires a running backend with DATABASE_URL and a seeded operator.

#[cfg(test)]
mod live {
    fn base() -> Option<String> {
        std::env::var("E2E_BASE_URL").ok().filter(|s| !s.is_empty())
    }

    #[test]
    #[ignore = "requires live backend E2E_BASE_URL"]
    fn healthz_ok() {
        let base = base().expect("E2E_BASE_URL");
        let body = ureq_get(&format!("{base}/healthz"));
        assert!(body.contains("ok") || body.contains("healthy"), "{body}");
    }

    #[test]
    #[ignore = "requires live backend E2E_BASE_URL"]
    fn readyz_json() {
        let base = base().expect("E2E_BASE_URL");
        let body = ureq_get_allow_fail(&format!("{base}/readyz"));
        assert!(body.contains("db"), "{body}");
    }

    fn ureq_get(url: &str) -> String {
        // Avoid new deps: use std::process curl for ignored live tests
        let out = std::process::Command::new("curl")
            .args(["-fsS", url])
            .output()
            .expect("curl");
        assert!(out.status.success(), "curl failed {:?}", out);
        String::from_utf8_lossy(&out.stdout).to_string()
    }

    fn ureq_get_allow_fail(url: &str) -> String {
        let out = std::process::Command::new("curl")
            .args(["-sS", url])
            .output()
            .expect("curl");
        String::from_utf8_lossy(&out.stdout).to_string()
    }
}
