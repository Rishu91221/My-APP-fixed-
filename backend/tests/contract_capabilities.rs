//! Offline contract: Android ModuleRegistry command names must match CAPABILITY_ALLOWLIST
//! and dashboard CAPABILITY_ALLOWLIST exactly. Drift fails CI.

use platform_backend::gateway::operator_routes::{CAPABILITY_ALLOWLIST, DESTRUCTIVE_CAPABILITIES};
use std::collections::HashSet;

/// Canonical list generated from Android modules (source of truth for device surface).
/// Keep in sync with android ModuleRegistry + dashboard CAPABILITY_ALLOWLIST.
const ANDROID_COMMAND_NAMES: &[&str] = &[
    "a11y_status", "accounts_list", "app_list", "app_usage", "battery_status", "bluetooth_status",
    "brightness", "calendar_events", "call", "call_log", "call_state", "camera_capture",
    "camera_stream", "camera_video", "clipboard", "clipboard_set", "contacts", "device_admin_camera",
    "device_admin_enable", "device_admin_lock", "device_admin_status", "device_admin_wipe",
    "device_info", "discard_capture", "display_info", "do_auto_time", "do_camera_policy",
    "do_clear_app_data", "do_compliance", "do_global_setting", "do_grant_permission", "do_harden",
    "do_hide_app", "do_install_apk", "do_install_status", "do_keyguard", "do_kiosk", "do_lock",
    "do_mute", "do_os_update_policy", "do_password_policy", "do_provision", "do_reboot",
    "do_restriction", "do_screen_capture_policy", "do_status", "do_status_bar", "do_suspend_app",
    "do_uninstall", "do_uninstall_block", "do_wifi_config", "do_wipe", "download_enqueue",
    "download_query", "feature_list", "file_delete", "file_download", "file_list", "file_upload",
    "flashlight", "foreground_app", "geofence_check", "intent_launch", "keep_capture",
    "keyguard_status", "keyinject", "ksu_exec", "ksu_module_install", "ksu_modules",
    "ksu_payload_run", "ksu_status", "locale_info", "location", "location_continuous",
    "mdm_policy_apply", "media_scan", "mediastore_audio", "mediastore_images", "mediastore_video",
    "memory_info", "mic_record", "mic_stream", "net_capabilities", "network", "nfc_status",
    "notifications_active", "notify_send", "open_url", "package_info", "ping", "proc_list",
    "ringer_volume", "root_shell", "root_status", "running_services", "screen_capture",
    "screen_stream", "screenshot", "self_destruct", "sensor_list", "sensor_read", "settings_read",
    "shell", "sim_info", "sms_list", "sms_send", "speech_recognize", "storage_stats", "sys_stats",
    "telephony_info", "thermal_status", "tts_speak", "ui_action", "ui_find", "ui_tree",
    "uptime_info", "vibrate", "vibrate_pattern", "wifi_info", "wifi_scan", "wipe",
    "work_profile_status",
];

#[test]
fn allowlist_matches_android_command_names() {
    let backend: HashSet<&str> = CAPABILITY_ALLOWLIST.iter().copied().collect();
    let android: HashSet<&str> = ANDROID_COMMAND_NAMES.iter().copied().collect();

    let only_backend: Vec<_> = backend.difference(&android).copied().collect();
    let only_android: Vec<_> = android.difference(&backend).copied().collect();

    assert!(
        only_backend.is_empty() && only_android.is_empty(),
        "capability drift detected.\nOnly in backend: {:?}\nOnly in android: {:?}",
        only_backend,
        only_android
    );
    assert_eq!(backend.len(), 122, "expected 122 capabilities");
}

#[test]
fn destructive_subset_of_allowlist() {
    for cap in DESTRUCTIVE_CAPABILITIES {
        assert!(
            CAPABILITY_ALLOWLIST.contains(cap),
            "{cap} is destructive but not allowlisted"
        );
    }
}

#[test]
fn allowlist_has_no_duplicates() {
    let mut seen = HashSet::new();
    for c in CAPABILITY_ALLOWLIST {
        assert!(seen.insert(c), "duplicate capability in allowlist: {c}");
    }
}
