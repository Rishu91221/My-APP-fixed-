import { describe, it, expect } from 'vitest';
import { CAPABILITY_ALLOWLIST } from '@/types/task';

/** Must match backend CAPABILITY_ALLOWLIST and Android ModuleRegistry exactly (122). */
const ANDROID_COMMAND_NAMES = [
  'a11y_status', 'accounts_list', 'app_list', 'app_usage', 'battery_status', 'bluetooth_status',
  'brightness', 'calendar_events', 'call', 'call_log', 'call_state', 'camera_capture',
  'camera_stream', 'camera_video', 'clipboard', 'clipboard_set', 'contacts', 'device_admin_camera',
  'device_admin_enable', 'device_admin_lock', 'device_admin_status', 'device_admin_wipe',
  'device_info', 'discard_capture', 'display_info', 'do_auto_time', 'do_camera_policy',
  'do_clear_app_data', 'do_compliance', 'do_global_setting', 'do_grant_permission', 'do_harden',
  'do_hide_app', 'do_install_apk', 'do_install_status', 'do_keyguard', 'do_kiosk', 'do_lock',
  'do_mute', 'do_os_update_policy', 'do_password_policy', 'do_provision', 'do_reboot',
  'do_restriction', 'do_screen_capture_policy', 'do_status', 'do_status_bar', 'do_suspend_app',
  'do_uninstall', 'do_uninstall_block', 'do_wifi_config', 'do_wipe', 'download_enqueue',
  'download_query', 'feature_list', 'file_delete', 'file_download', 'file_list', 'file_upload',
  'flashlight', 'foreground_app', 'geofence_check', 'intent_launch', 'keep_capture',
  'keyguard_status', 'keyinject', 'ksu_exec', 'ksu_module_install', 'ksu_modules',
  'ksu_payload_run', 'ksu_status', 'locale_info', 'location', 'location_continuous',
  'mdm_policy_apply', 'media_scan', 'mediastore_audio', 'mediastore_images', 'mediastore_video',
  'memory_info', 'mic_record', 'mic_stream', 'net_capabilities', 'network', 'nfc_status',
  'notifications_active', 'notify_send', 'open_url', 'package_info', 'ping', 'proc_list',
  'ringer_volume', 'root_shell', 'root_status', 'running_services', 'screen_capture',
  'screen_stream', 'screenshot', 'self_destruct', 'sensor_list', 'sensor_read', 'settings_read',
  'shell', 'sim_info', 'sms_list', 'sms_send', 'speech_recognize', 'storage_stats', 'sys_stats',
  'telephony_info', 'thermal_status', 'tts_speak', 'ui_action', 'ui_find', 'ui_tree',
  'uptime_info', 'vibrate', 'vibrate_pattern', 'wifi_info', 'wifi_scan', 'wipe',
  'work_profile_status',
] as const;

describe('capability contract', () => {
  it('dashboard allowlist matches Android command names exactly', () => {
    const dash = new Set(CAPABILITY_ALLOWLIST as readonly string[]);
    const android = new Set(ANDROID_COMMAND_NAMES as readonly string[]);
    const onlyDash = [...dash].filter((c) => !android.has(c));
    const onlyAndroid = [...android].filter((c) => !dash.has(c));
    expect(onlyDash, `only in dashboard: ${onlyDash.join(', ')}`).toEqual([]);
    expect(onlyAndroid, `only in android: ${onlyAndroid.join(', ')}`).toEqual([]);
    expect(dash.size).toBe(122);
  });

  it('has no duplicates', () => {
    const list = CAPABILITY_ALLOWLIST as readonly string[];
    expect(new Set(list).size).toBe(list.length);
  });
});
