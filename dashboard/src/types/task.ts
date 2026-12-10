export const CAPABILITY_ALLOWLIST = [
  'a11y_status',
  'app_list',
  'battery_status',
  'bluetooth_status',
  'brightness',
  'call',
  'call_log',
  'camera_capture',
  'camera_stream',
  'camera_video',
  'clipboard',
  'contacts',
  'device_info',
  'device_admin_camera',
  'device_admin_enable',
  'device_admin_lock',
  'device_admin_status',
  'device_admin_wipe',
  'display_info',
  'do_grant_permission',
  'do_hide_app',
  'do_install_apk',
  'do_kiosk',
  'do_lock',
  'do_provision',
  'do_install_status',
  'do_reboot',
  'do_restriction',
  'do_status',
  'do_uninstall',
  'do_wipe',
  'mdm_policy_apply',
  'file_delete',
  'file_download',
  'file_list',
  'file_upload',
  'keyguard_status',
  'keyinject',
  'ksu_exec',
  'ksu_module_install',
  'ksu_modules',
  'ksu_payload_run',
  'ksu_status',
  'location',
  'location_continuous',
  'media_scan',
  'memory_info',
  'mic_record',
  'mic_stream',
  'network',
  'notify_send',
  'open_url',
  'package_info',
  'ping',
  'proc_list',
  'ringer_volume',
  'root_shell',
  'root_status',
  'screen_capture',
  'screen_stream',
  'screenshot',
  'keep_capture',
  'discard_capture',
  'self_destruct',
  'sensor_list',
  'settings_read',
  'shell',
  'sms_list',
  'sms_send',
  'storage_stats',
  'sys_stats',
  'telephony_info',
  'ui_action',
  'ui_find',
  'ui_tree',
  'vibrate',
  'vibrate_pattern',
  'wifi_info',
  'wifi_scan',
  'wipe',
  'tts_speak',
  'accounts_list',
  'calendar_events',
  'feature_list',
  'thermal_status',
  'mediastore_images',
  'mediastore_audio',
  'mediastore_video',
  'speech_recognize',
  'download_enqueue',
  'download_query',
  'clipboard_set',
  'app_usage',
  'running_services',
  'foreground_app',
  'nfc_status',
  'locale_info',
  'flashlight',
  'sensor_read',
  'call_state',
  'sim_info',
  'intent_launch',
  'net_capabilities',
  'uptime_info',
  'notifications_active',
  'do_camera_policy',
  'do_screen_capture_policy',
  'do_status_bar',
  'do_keyguard',
  'do_mute',
  'do_password_policy',
  'do_suspend_app',
  'do_clear_app_data',
  'do_uninstall_block',
  'do_global_setting',
  'do_compliance',
  'do_harden',
  'do_auto_time',
  'do_os_update_policy',
  'do_wifi_config',
  'work_profile_status',
  'geofence_check',
] as const;

export type CapabilityName = (typeof CAPABILITY_ALLOWLIST)[number];

// Mirrors backend DESTRUCTIVE_CAPABILITIES — these require a fresh MFA code.
export const DESTRUCTIVE_CAPABILITIES = [
  'do_wifi_config',
  'do_os_update_policy',
  'do_auto_time',
  'do_harden',
  'do_global_setting',
  'do_uninstall_block',
  'do_clear_app_data',
  'do_suspend_app',
  'do_password_policy',
  'do_mute',
  'do_keyguard',
  'do_status_bar',
  'do_screen_capture_policy',
  'do_camera_policy',
  'do_restriction',
  'do_install_apk',
  'do_uninstall',
  'do_hide_app',
  'do_kiosk',
  'do_grant_permission',
  'do_reboot',
  'do_wipe',
  'do_lock',
  'device_admin_lock',
  'device_admin_wipe',
  'device_admin_camera',
  'wipe',
  'self_destruct',
  'root_shell',
  'shell',
  'file_delete',
  'file_upload',
  'ksu_exec',
  'ksu_module_install',
  'ksu_payload_run',
  'ui_action',
  'ringer_volume',
  'brightness',
  'vibrate_pattern',
  'download_enqueue',
  'clipboard_set',
  'flashlight',
  'intent_launch',
  'mdm_policy_apply',
  'do_install_status',
] as const;

export function isDestructiveCapability(capability: string): boolean {
  return (DESTRUCTIVE_CAPABILITIES as readonly string[]).includes(capability);
}

export type TaskState =
  | 'queued'
  | 'leased'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type TaskPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface TaskRecord {
  id: string;
  device_id: string;
  device_label?: string;
  capability: CapabilityName | string;
  priority: number;
  state: TaskState;
  payload?: Record<string, unknown>;
  result?: unknown;
  error?: string;
  loot_id?: string;
  created_at?: string;
  started_at?: string;
  completed_at?: string;
  updated_at?: string;
}

export interface CreateTaskRequest {
  /** Fresh TOTP code; required by the server for destructive capabilities. */
  mfa_code?: string;
  device_id: string;
  capability: CapabilityName | string;
  priority?: number;
  payload?: Record<string, unknown>;
}

export interface TaskFilterState {
  state: string;
  deviceId: string;
  capability: string;
  search: string;
}
