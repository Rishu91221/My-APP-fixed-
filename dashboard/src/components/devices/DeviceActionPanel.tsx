import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  Download,
  Clipboard,
  Code2,
  ExternalLink,
  FolderOpen,
  Image,
  KeyRound,
  LayoutGrid,
  List,
  MapPin,
  MessageSquare,
  Mic,
  Play,
  Network,
  Phone,
  Radio,
  Send,
  Settings,
  Shield,
  Smartphone,
  Terminal,
  Trash2,
  Upload,
  Vibrate,
  Wifi,
  Zap,
} from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';
import { TypeToConfirm } from '@/components/common/TypeToConfirm';
import { isDestructiveCapability } from '@/types/task';

export interface DeviceActionPanelProps {
  deviceId: string;
  disabled?: boolean;
  onError?: (message: string) => void;
}

type CategoryId = 'surveillance' | 'comms' | 'files' | 'system' | 'ui' | 'control' | 'ksu' | 'admin';

interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'textarea';
  placeholder?: string;
  defaultValue?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
}

interface ActionDef {
  id: string;
  capability: string;
  label: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  fields?: FieldDef[];
  basePayload?: Record<string, unknown>;
}

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'surveillance', label: 'Surveillance' },
  { id: 'comms', label: 'Comms' },
  { id: 'files', label: 'Files' },
  { id: 'system', label: 'System' },
  { id: 'ui', label: 'Accessibility / UI' },
  { id: 'control', label: 'Control' },
  { id: 'ksu', label: 'KernelSU' },
  { id: 'admin', label: 'Device Admin' },
];

const ACTIONS: Record<CategoryId, ActionDef[]> = {
  surveillance: [
    {
      id: 'screenshot',
      capability: 'screenshot',
      label: 'Screenshot',
      description: 'Capture current screen once',
      icon: Image,
    },
    {
      id: 'camera_capture',
      capability: 'camera_capture',
      label: 'Camera Snap',
      description: 'Single photo from camera',
      icon: Camera,
      fields: [
        {
          key: 'facing',
          label: 'Facing',
          type: 'select',
          defaultValue: 'back',
          options: [
            { value: 'back', label: 'Back' },
            { value: 'front', label: 'Front' },
          ],
        },
        {
          key: 'quality',
          label: 'Quality (1–100)',
          type: 'number',
          defaultValue: '80',
          placeholder: '80',
        },
      ],
    },
    {
      id: 'screen_capture',
      capability: 'screen_capture',
      label: 'Screen Capture',
      description: 'Single high-quality screen JPEG',
      icon: Image,
      fields: [
        {
          key: 'quality',
          label: 'Quality (20–95)',
          type: 'number',
          defaultValue: '80',
        },
      ],
    },
    {
      id: 'camera_video',
      capability: 'camera_video',
      label: 'Camera Video',
      description: 'Record a short video clip',
      icon: Camera,
      fields: [
        {
          key: 'duration_sec',
          label: 'Duration (sec)',
          type: 'number',
          defaultValue: '8',
        },
        {
          key: 'facing',
          label: 'Facing',
          type: 'select',
          defaultValue: 'back',
          options: [
            { value: 'back', label: 'Back' },
            { value: 'front', label: 'Front' },
          ],
        },
      ],
      basePayload: { upload: true },
    },
    {
      id: 'mic_record',
      capability: 'mic_record',
      label: 'Mic Record',
      description: 'Record audio for N seconds',
      icon: Mic,
      fields: [
        {
          key: 'duration_sec',
          label: 'Duration (sec)',
          type: 'number',
          defaultValue: '10',
          placeholder: '10',
        },
      ],
      basePayload: { upload: true },
    },
    {
      id: 'location',
      capability: 'location',
      label: 'Location Fix',
      description: 'One-shot GPS / network location',
      icon: MapPin,
      fields: [
        {
          key: 'timeout_ms',
          label: 'Timeout (ms)',
          type: 'number',
          defaultValue: '15000',
        },
      ],
    },
    {
      id: 'location_continuous',
      capability: 'location_continuous',
      label: 'Location Continuous',
      description: 'Start or stop continuous location',
      icon: MapPin,
      fields: [
        {
          key: 'start',
          label: 'Mode',
          type: 'select',
          defaultValue: 'true',
          options: [
            { value: 'true', label: 'Start' },
            { value: 'false', label: 'Stop' },
          ],
        },
        {
          key: 'interval_ms',
          label: 'Interval (ms)',
          type: 'number',
          defaultValue: '5000',
        },
      ],
    },
  ],
  comms: [
    {
      id: 'sms_list',
      capability: 'sms_list',
      label: 'SMS Inbox',
      description: 'List recent SMS messages',
      icon: MessageSquare,
    },
    {
      id: 'sms_send',
      capability: 'sms_send',
      label: 'Send SMS',
      description: 'Send a text message',
      icon: Send,
      fields: [
        { key: 'address', label: 'Phone number', type: 'text', placeholder: '+15551234567', required: true },
        { key: 'body', label: 'Message body', type: 'textarea', placeholder: 'Message text…', required: true },
      ],
    },
    {
      id: 'call_log',
      capability: 'call_log',
      label: 'Call Log',
      description: 'Recent call history',
      icon: Phone,
    },
    {
      id: 'call',
      capability: 'call',
      label: 'Place Call',
      description: 'Dial a number',
      icon: Phone,
      fields: [
        { key: 'number', label: 'Phone number', type: 'text', placeholder: '+15551234567', required: true },
      ],
    },
    {
      id: 'contacts',
      capability: 'contacts',
      label: 'Contacts',
      description: 'Read device contacts',
      icon: List,
    },
    {
      id: 'notify_send',
      capability: 'notify_send',
      label: 'Push Notification',
      description: 'Show a local notification',
      icon: Radio,
      fields: [
        { key: 'title', label: 'Title', type: 'text', placeholder: 'Title', required: true },
        { key: 'message', label: 'Message', type: 'textarea', placeholder: 'Body…', required: true },
      ],
    },
  ],
  files: [
    {
      id: 'file_list',
      capability: 'file_list',
      label: 'List Directory',
      description: 'List files at path',
      icon: FolderOpen,
      fields: [
        { key: 'path', label: 'Path', type: 'text', placeholder: '/sdcard', defaultValue: '/sdcard', required: true },
      ],
    },
    {
      id: 'file_download',
      capability: 'file_download',
      label: 'Download File',
      description: 'Fetch file contents (chunked)',
      icon: Upload,
      fields: [
        { key: 'path', label: 'File path', type: 'text', placeholder: '/sdcard/file.txt', required: true },
        { key: 'max_bytes', label: 'Max bytes', type: 'number', defaultValue: '1048576' },
      ],
    },
    {
      id: 'file_delete',
      capability: 'file_delete',
      label: 'Delete File',
      description: 'Delete a file or empty directory',
      icon: Trash2,
      fields: [
        { key: 'path', label: 'Path', type: 'text', placeholder: '/sdcard/file.txt', required: true },
        {
          key: 'recursive',
          label: 'Recursive',
          type: 'select',
          defaultValue: 'false',
          options: [
            { value: 'false', label: 'No' },
            { value: 'true', label: 'Yes' },
          ],
        },
      ],
    },
    {
      id: 'file_upload',
      capability: 'file_upload',
      label: 'Upload File',
      description: 'Write base64 data to device path (destructive)',
      icon: Upload,
      fields: [
        { key: 'path', label: 'Destination path', type: 'text', placeholder: '/sdcard/out.bin', required: true },
        { key: 'data_b64', label: 'Data (base64)', type: 'textarea', placeholder: 'base64 payload…', required: true },
        {
          key: 'append',
          label: 'Append',
          type: 'select',
          defaultValue: 'false',
          options: [
            { value: 'false', label: 'Overwrite' },
            { value: 'true', label: 'Append' },
          ],
        },
      ],
    },
    {
      id: 'media_scan',
      capability: 'media_scan',
      label: 'Media Scan',
      description: 'List images / video / audio',
      icon: Image,
      fields: [
        {
          key: 'kind',
          label: 'Kind',
          type: 'select',
          defaultValue: 'images',
          options: [
            { value: 'images', label: 'Images' },
            { value: 'video', label: 'Video' },
            { value: 'audio', label: 'Audio' },
          ],
        },
        { key: 'limit', label: 'Limit', type: 'number', defaultValue: '50' },
      ],
    },
    {
      id: 'clipboard',
      capability: 'clipboard',
      label: 'Clipboard',
      description: 'Read current clipboard text',
      icon: Clipboard,
    },
    {
      id: 'clipboard_set',
      capability: 'clipboard_set',
      label: 'Set Clipboard',
      description: 'Write text to clipboard',
      icon: Clipboard,
      fields: [
        { key: 'text', label: 'Text', type: 'textarea', required: true },
        { key: 'label', label: 'Label', type: 'text', defaultValue: 'platform' },
      ],
    },
    {
      id: 'mediastore_images',
      capability: 'mediastore_images',
      label: 'Gallery Images',
      description: 'Recent images from MediaStore',
      icon: Image,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '40' }],
    },
    {
      id: 'mediastore_audio',
      capability: 'mediastore_audio',
      label: 'MediaStore Audio',
      description: 'Audio library listing',
      icon: Mic,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '40' }],
    },
    {
      id: 'mediastore_video',
      capability: 'mediastore_video',
      label: 'MediaStore Video',
      description: 'Video library listing',
      icon: Play,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '30' }],
    },
    {
      id: 'speech_recognize',
      capability: 'speech_recognize',
      label: 'Speech Recognize',
      description: 'One-shot speech-to-text on device',
      icon: Mic,
      fields: [
        { key: 'locale', label: 'Locale', type: 'text', defaultValue: 'en-US' },
        { key: 'timeout_sec', label: 'Timeout sec', type: 'number', defaultValue: '12' },
      ],
    },
    {
      id: 'notifications_active',
      capability: 'notifications_active',
      label: 'Active Notifications',
      description: 'Currently posted notifications',
      icon: MessageSquare,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '50' }],
    },

  ],
  system: [
    {
      id: 'device_info',
      capability: 'device_info',
      label: 'Device Info',
      description: 'Model, OS, identifiers',
      icon: Smartphone,
    },
    {
      id: 'sys_stats',
      capability: 'sys_stats',
      label: 'System Stats',
      description: 'CPU, memory, battery, storage',
      icon: Activity,
    },
    {
      id: 'app_list',
      capability: 'app_list',
      label: 'Installed Apps',
      description: 'Package list',
      icon: LayoutGrid,
    },
    {
      id: 'proc_list',
      capability: 'proc_list',
      label: 'Process List',
      description: 'Running processes',
      icon: List,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '150' }],
    },
    {
      id: 'network',
      capability: 'network',
      label: 'Network Info',
      description: 'Interfaces & connectivity',
      icon: Network,
    },
    {
      id: 'wifi_scan',
      capability: 'wifi_scan',
      label: 'Wi-Fi Scan',
      description: 'Nearby access points',
      icon: Wifi,
    },
    {
      id: 'settings_read',
      capability: 'settings_read',
      label: 'Read Setting',
      description: 'System / Secure / Global key',
      icon: Settings,
      fields: [
        {
          key: 'scope',
          label: 'Scope',
          type: 'select',
          defaultValue: 'global',
          options: [
            { value: 'system', label: 'System' },
            { value: 'secure', label: 'Secure' },
            { value: 'global', label: 'Global' },
          ],
        },
        { key: 'key', label: 'Key', type: 'text', placeholder: 'adb_enabled', required: true },
      ],
    },
    {
      id: 'battery_status',
      capability: 'battery_status',
      label: 'Battery',
      description: 'Level, charging, health, temp',
      icon: Zap,
    },
    {
      id: 'storage_stats',
      capability: 'storage_stats',
      label: 'Storage',
      description: 'Internal / external space',
      icon: FolderOpen,
    },
    {
      id: 'memory_info',
      capability: 'memory_info',
      label: 'Memory',
      description: 'RAM and process heap',
      icon: Activity,
    },
    {
      id: 'display_info',
      capability: 'display_info',
      label: 'Display',
      description: 'Resolution, density, brightness',
      icon: Smartphone,
    },
    {
      id: 'wifi_info',
      capability: 'wifi_info',
      label: 'Wi-Fi Info',
      description: 'SSID, RSSI, IP, link speed',
      icon: Wifi,
    },
    {
      id: 'bluetooth_status',
      capability: 'bluetooth_status',
      label: 'Bluetooth',
      description: 'Adapter state + bonded devices',
      icon: Radio,
    },
    {
      id: 'telephony_info',
      capability: 'telephony_info',
      label: 'Telephony',
      description: 'Operator, SIM, network type',
      icon: Phone,
    },
    {
      id: 'keyguard_status',
      capability: 'keyguard_status',
      label: 'Keyguard',
      description: 'Lock screen state',
      icon: KeyRound,
    },
    {
      id: 'sensor_list',
      capability: 'sensor_list',
      label: 'Sensors',
      description: 'List hardware sensors',
      icon: Activity,
    },
    {
      id: 'package_info',
      capability: 'package_info',
      label: 'Package Info',
      description: 'Details for one package',
      icon: LayoutGrid,
      fields: [
        { key: 'package', label: 'Package', type: 'text', placeholder: 'com.android.chrome', required: true },
      ],
    },
    {
      id: 'ringer_volume',
      capability: 'ringer_volume',
      label: 'Ringer / Volume',
      description: 'Read or set ringer mode & volumes',
      icon: Settings,
      fields: [
        {
          key: 'set_mode',
          label: 'Set mode (optional)',
          type: 'select',
          defaultValue: '',
          options: [
            { value: '', label: '(no change)' },
            { value: 'normal', label: 'Normal' },
            { value: 'vibrate', label: 'Vibrate' },
            { value: 'silent', label: 'Silent' },
          ],
        },
        {
          key: 'stream',
          label: 'Stream',
          type: 'select',
          defaultValue: 'music',
          options: [
            { value: 'music', label: 'Music' },
            { value: 'ring', label: 'Ring' },
            { value: 'alarm', label: 'Alarm' },
            { value: 'notification', label: 'Notification' },
          ],
        },
        { key: 'set_volume', label: 'Set volume (optional)', type: 'number', placeholder: '0–max' },
      ],
    },
    {
      id: 'brightness',
      capability: 'brightness',
      label: 'Brightness',
      description: 'Read / set screen brightness 0–255',
      icon: Settings,
      fields: [
        { key: 'value', label: 'Value 0–255 (optional)', type: 'number', placeholder: '128' },
      ],
    },
    {
      id: 'app_usage',
      capability: 'app_usage',
      label: 'App Usage',
      description: 'Foreground time by package',
      icon: Activity,
      fields: [
        { key: 'days', label: 'Days', type: 'number', defaultValue: '1' },
        { key: 'limit', label: 'Limit', type: 'number', defaultValue: '40' },
      ],
    },
    {
      id: 'running_services',
      capability: 'running_services',
      label: 'Running Services',
      description: 'ActivityManager services',
      icon: List,
      fields: [{ key: 'limit', label: 'Limit', type: 'number', defaultValue: '50' }],
    },
    {
      id: 'foreground_app',
      capability: 'foreground_app',
      label: 'Foreground App',
      description: 'Current top package',
      icon: Smartphone,
    },
    {
      id: 'nfc_status',
      capability: 'nfc_status',
      label: 'NFC Status',
      description: 'NFC support and enabled state',
      icon: Radio,
    },
    {
      id: 'locale_info',
      capability: 'locale_info',
      label: 'Locale / Timezone',
      description: 'Locales, timezone, 24h clock',
      icon: Settings,
    },
    {
      id: 'sensor_read',
      capability: 'sensor_read',
      label: 'Read Sensor',
      description: 'One-shot sensor sample',
      icon: Activity,
      fields: [
        {
          key: 'type',
          label: 'Sensor',
          type: 'select',
          defaultValue: 'accelerometer',
          options: [
            { value: 'accelerometer', label: 'Accelerometer' },
            { value: 'gyroscope', label: 'Gyroscope' },
            { value: 'light', label: 'Light' },
            { value: 'proximity', label: 'Proximity' },
            { value: 'magnetic', label: 'Magnetometer' },
            { value: 'pressure', label: 'Pressure' },
            { value: 'rotation', label: 'Rotation vector' },
          ],
        },
      ],
    },
    {
      id: 'call_state',
      capability: 'call_state',
      label: 'Call State',
      description: 'Idle / ringing / offhook',
      icon: Phone,
    },
    {
      id: 'sim_info',
      capability: 'sim_info',
      label: 'SIM Info',
      description: 'SIM and subscription details',
      icon: Smartphone,
    },
    {
      id: 'net_capabilities',
      capability: 'net_capabilities',
      label: 'Network Capabilities',
      description: 'Transports, validated, bandwidth',
      icon: Network,
    },
    {
      id: 'uptime_info',
      capability: 'uptime_info',
      label: 'Uptime',
      description: 'Elapsed realtime / uptime clocks',
      icon: Activity,
    },
    {
      id: 'download_query',
      capability: 'download_query',
      label: 'Download Query',
      description: 'List DownloadManager jobs',
      icon: Download,
      fields: [
        { key: 'download_id', label: 'ID (optional)', type: 'number' },
        { key: 'limit', label: 'Limit', type: 'number', defaultValue: '30' },
      ],
    },
    {
      id: 'download_enqueue',
      capability: 'download_enqueue',
      label: 'Download Enqueue',
      description: 'Start a system download',
      icon: Download,
      fields: [
        { key: 'url', label: 'URL', type: 'text', required: true },
        { key: 'filename', label: 'Filename', type: 'text' },
        { key: 'title', label: 'Title', type: 'text' },
      ],
    },
    {
      id: 'thermal_status',
      capability: 'thermal_status',
      label: 'Thermal Status',
      description: 'Device thermal throttling level',
      icon: Activity,
    },
    {
      id: 'feature_list',
      capability: 'feature_list',
      label: 'System Features',
      description: 'PackageManager feature list',
      icon: List,
    },
    {
      id: 'accounts_list',
      capability: 'accounts_list',
      label: 'Accounts',
      description: 'Device accounts (needs permission)',
      icon: Smartphone,
      fields: [{ key: 'type', label: 'Type filter (optional)', type: 'text', placeholder: 'com.google' }],
    },
    {
      id: 'calendar_events',
      capability: 'calendar_events',
      label: 'Calendar Events',
      description: 'Upcoming events (needs READ_CALENDAR)',
      icon: List,
      fields: [
        { key: 'limit', label: 'Limit', type: 'number', defaultValue: '30' },
        { key: 'window_days', label: 'Window days', type: 'number', defaultValue: '14' },
      ],
    },
    {
      id: 'tts_speak',
      capability: 'tts_speak',
      label: 'Text-to-Speech',
      description: 'Speak text on device',
      icon: Radio,
      fields: [
        { key: 'text', label: 'Text', type: 'textarea', placeholder: 'Hello from operator', required: true },
        { key: 'locale', label: 'Locale (optional)', type: 'text', placeholder: 'en-US' },
      ],
    },
    {
      id: 'do_install_status',
      capability: 'do_install_status',
      label: 'DO Install Status',
      description: 'PackageInstaller session status',
      icon: Download,
      fields: [{ key: 'session_id', label: 'Session ID', type: 'number', required: true }],
    },
    {
      id: 'mdm_policy_apply',
      capability: 'mdm_policy_apply',
      label: 'Apply Signed Policy',
      description: 'Ed25519-verified MDM policy apply',
      icon: Shield,
      fields: [
        { key: 'assignment_id', label: 'Assignment ID', type: 'text', required: true },
        { key: 'policy_id', label: 'Policy ID', type: 'text', required: true },
        { key: 'version', label: 'Version', type: 'number', required: true },
        { key: 'policy_name', label: 'Policy name', type: 'text', required: true },
        { key: 'org_id', label: 'Org ID', type: 'text', required: true },
        { key: 'canonical_body', label: 'Canonical body', type: 'textarea', required: true },
        { key: 'body_sha256', label: 'Body SHA-256', type: 'text', required: true },
        { key: 'signature_hex', label: 'Signature hex', type: 'textarea', required: true },
      ],
    },
    {
      id: 'shell',
      capability: 'shell',
      label: 'Shell',
      description: 'Run shell command (non-root)',
      icon: Terminal,
      fields: [
        { key: 'cmd', label: 'Command', type: 'text', placeholder: 'getprop ro.build.version.release', required: true },
        { key: 'timeout_sec', label: 'Timeout (sec)', type: 'number', defaultValue: '30' },
      ],
    },
    {
      id: 'root_shell',
      capability: 'root_shell',
      label: 'Root Shell',
      description: 'Run command as root (if available)',
      icon: Code2,
      fields: [
        { key: 'cmd', label: 'Command', type: 'text', placeholder: 'id', required: true },
        { key: 'timeout_sec', label: 'Timeout (sec)', type: 'number', defaultValue: '30' },
      ],
    },
  ],
  ui: [
    {
      id: 'a11y_status',
      capability: 'a11y_status',
      label: 'A11y Status',
      description: 'Is accessibility service attached?',
      icon: Shield,
    },
    {
      id: 'ui_tree',
      capability: 'ui_tree',
      label: 'UI Tree Dump',
      description: 'Accessibility node tree for visual inspection',
      icon: LayoutGrid,
      fields: [
        { key: 'max_depth', label: 'Max depth', type: 'number', defaultValue: '12' },
        { key: 'max_nodes', label: 'Max nodes', type: 'number', defaultValue: '400' },
      ],
    },
    {
      id: 'ui_find',
      capability: 'ui_find',
      label: 'Find UI Nodes',
      description: 'Search by text / viewId / class',
      icon: List,
      fields: [
        { key: 'text', label: 'Text contains', type: 'text', placeholder: 'Login' },
        { key: 'view_id', label: 'View ID', type: 'text', placeholder: 'com.app:id/btn' },
        { key: 'class', label: 'Class contains', type: 'text', placeholder: 'Button' },
        { key: 'limit', label: 'Limit', type: 'number', defaultValue: '30' },
      ],
    },
    {
      id: 'ui_action',
      capability: 'ui_action',
      label: 'UI Action / Gesture',
      description: 'Tap, swipe, global actions, click by text',
      icon: Play,
      fields: [
        {
          key: 'action',
          label: 'Action',
          type: 'select',
          defaultValue: 'tap',
          options: [
            { value: 'tap', label: 'Tap (x,y)' },
            { value: 'long_press', label: 'Long press (x,y)' },
            { value: 'swipe', label: 'Swipe' },
            { value: 'click', label: 'Click node by text/id' },
            { value: 'type', label: 'Type into focused field' },
            { value: 'back', label: 'Global: Back' },
            { value: 'home', label: 'Global: Home' },
            { value: 'recents', label: 'Global: Recents' },
            { value: 'notifications', label: 'Global: Notifications' },
            { value: 'lock', label: 'Global: Lock' },
            { value: 'take_screenshot', label: 'Global: Screenshot' },
          ],
        },
        { key: 'x', label: 'X', type: 'number', placeholder: '540' },
        { key: 'y', label: 'Y', type: 'number', placeholder: '1200' },
        { key: 'x1', label: 'X1 (swipe)', type: 'number' },
        { key: 'y1', label: 'Y1 (swipe)', type: 'number' },
        { key: 'x2', label: 'X2 (swipe)', type: 'number' },
        { key: 'y2', label: 'Y2 (swipe)', type: 'number' },
        { key: 'text', label: 'Text / type payload', type: 'text' },
        { key: 'view_id', label: 'View ID', type: 'text' },
        { key: 'duration_ms', label: 'Duration ms', type: 'number', defaultValue: '60' },
      ],
    },
    {
      id: 'vibrate_pattern',
      capability: 'vibrate_pattern',
      label: 'Vibrate Pattern',
      description: 'One-shot or waveform vibration',
      icon: Vibrate,
      fields: [
        { key: 'duration_ms', label: 'Duration ms', type: 'number', defaultValue: '200' },
      ],
    },
  ],
  control: [
    {
      id: 'flashlight',
      capability: 'flashlight',
      label: 'Flashlight',
      description: 'Torch on/off (Camera2)',
      icon: Zap,
      fields: [
        {
          key: 'enable',
          label: 'Enable',
          type: 'select',
          defaultValue: 'true',
          options: [
            { value: 'true', label: 'On' },
            { value: 'false', label: 'Off' },
          ],
        },
      ],
    },
    {
      id: 'intent_launch',
      capability: 'intent_launch',
      label: 'Launch Intent',
      description: 'Start activity by URL or package',
      icon: ExternalLink,
      fields: [
        { key: 'url', label: 'URL / deep link', type: 'text', placeholder: 'https://example.com' },
        { key: 'package', label: 'Package', type: 'text', placeholder: 'com.android.chrome' },
        { key: 'action', label: 'Action', type: 'text', defaultValue: 'android.intent.action.VIEW' },
      ],
    },
    {
      id: 'ping',
      capability: 'ping',
      label: 'Heartbeat Ping',
      description: 'Liveness check',
      icon: Radio,
    },
    {
      id: 'open_url',
      capability: 'open_url',
      label: 'Open URL',
      description: 'Open link in browser',
      icon: ExternalLink,
      fields: [
        { key: 'url', label: 'URL', type: 'text', placeholder: 'https://example.com', required: true },
      ],
    },
    {
      id: 'keyinject',
      capability: 'keyinject',
      label: 'Key Inject',
      description: 'Type text or global action',
      icon: KeyRound,
      fields: [
        { key: 'text', label: 'Text to type', type: 'text', placeholder: 'optional text' },
        {
          key: 'action',
          label: 'Action',
          type: 'select',
          defaultValue: 'type',
          options: [
            { value: 'type', label: 'Type text' },
            { value: 'global', label: 'Global action' },
          ],
        },
        {
          key: 'global_action_id',
          label: 'Global action ID',
          type: 'number',
          placeholder: '1 = BACK, 2 = HOME…',
        },
      ],
    },
    {
      id: 'vibrate',
      capability: 'vibrate',
      label: 'Vibrate',
      description: 'Vibrate device',
      icon: Vibrate,
      fields: [
        { key: 'duration_ms', label: 'Duration (ms)', type: 'number', defaultValue: '500' },
      ],
    },
    {
      id: 'wipe',
      capability: 'wipe',
      label: 'Wipe Data',
      description: 'Destructive wipe of agent data',
      icon: Trash2,
    },
    {
      id: 'self_destruct',
      capability: 'self_destruct',
      label: 'Self Destruct',
      description: 'Uninstall / self-remove agent',
      icon: AlertTriangle,
      fields: [
        {
          key: 'purge_local',
          label: 'Purge local data',
          type: 'select',
          defaultValue: 'true',
          options: [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ],
        },
        {
          key: 'uninstall_ui',
          label: 'Show uninstall UI',
          type: 'select',
          defaultValue: 'true',
          options: [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ],
        },
      ],
    },
  ],
  ksu: [
    {
      id: 'root_status',
      capability: 'root_status',
      label: 'Full Root Readiness',
      description: 'KernelSU + Magisk + su candidates + device/boot fingerprint',
      icon: Shield,
    },
    {
      id: 'ksu_status',
      capability: 'ksu_status',
      label: 'Device + KSU Probe',
      description: 'Model, kernel, boot slot, KSU version, live job progress',
      icon: Shield,
    },
    {
      id: 'ksu_modules',
      capability: 'ksu_modules',
      label: 'List Modules',
      description: 'Installed KernelSU / Magisk-style modules',
      icon: LayoutGrid,
    },
    {
      id: 'ksu_exec',
      capability: 'ksu_exec',
      label: 'KSU Root Exec',
      description: 'Run command via KernelSU su',
      icon: Terminal,
      fields: [
        { key: 'cmd', label: 'Command', type: 'text', placeholder: 'id; getenforce', required: true },
        { key: 'timeout_sec', label: 'Timeout (sec)', type: 'number', defaultValue: '20' },
      ],
    },
    {
      id: 'ksu_module_install',
      capability: 'ksu_module_install',
      label: 'Install Module from URL',
      description: 'Download module ZIP (dashboard link) and install under /data/adb/modules_update',
      icon: Download,
      fields: [
        { key: 'url', label: 'Module ZIP URL', type: 'text', placeholder: 'https://…/module.zip', required: true },
        { key: 'module_id', label: 'Module ID override (optional)', type: 'text', placeholder: 'my_module' },
        { key: 'max_mb', label: 'Max size (MB)', type: 'number', defaultValue: '80' },
      ],
    },
    {
      id: 'ksu_payload_run',
      capability: 'ksu_payload_run',
      label: 'Download + Run Payload',
      description: 'If device-specific payload is missing locally: paste link, agent downloads and executes',
      icon: Play,
      fields: [
        { key: 'url', label: 'Payload URL', type: 'text', placeholder: 'https://…/payload.sh', required: true },
        {
          key: 'action',
          label: 'Action',
          type: 'select',
          defaultValue: 'exec',
          options: [
            { value: 'exec', label: 'Download and execute' },
            { value: 'save_only', label: 'Download only' },
          ],
        },
        { key: 'args', label: 'Args (optional)', type: 'text', placeholder: '--flag' },
        { key: 'timeout_sec', label: 'Timeout (sec)', type: 'number', defaultValue: '120' },
        { key: 'max_mb', label: 'Max size (MB)', type: 'number', defaultValue: '80' },
      ],
    },
  ],
  admin: [
    {
      id: 'device_admin_status',
      capability: 'device_admin_status',
      label: 'Admin Status',
      description: 'Is Device Admin active? Owner/profile level?',
      icon: Shield,
    },
    {
      id: 'device_admin_enable',
      capability: 'device_admin_enable',
      label: 'Request Admin (on device)',
      description: 'Opens system dialog — user taps Activate (no ADB/provisioning)',
      icon: Shield,
    },
    {
      id: 'device_admin_lock',
      capability: 'device_admin_lock',
      label: 'Force Lock',
      description: 'lockNow() via Device Admin',
      icon: Smartphone,
    },
    {
      id: 'device_admin_camera',
      capability: 'device_admin_camera',
      label: 'Camera Policy',
      description: 'Disable/enable camera via Device Admin policy',
      icon: Camera,
      fields: [
        {
          key: 'disabled',
          label: 'Disable camera',
          type: 'select',
          defaultValue: 'true',
          options: [
            { value: 'true', label: 'Disable' },
            { value: 'false', label: 'Enable' },
          ],
        },
      ],
    },
    {
      id: 'device_admin_wipe',
      capability: 'device_admin_wipe',
      label: 'Factory Wipe',
      description: 'Device Admin wipeData — irreversible',
      icon: Shield,
      fields: [
        { key: 'reason', label: 'Reason', type: 'text', defaultValue: 'operator_wipe' },
      ],
    },
  ],
};

function buildPayload(
  action: ActionDef,
  fieldValues: Record<string, string>
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...(action.basePayload ?? {}) };
  for (const field of action.fields ?? []) {
    const raw = (fieldValues[field.key] ?? field.defaultValue ?? '').trim();
    if (!raw && field.type !== 'select') continue;
    if (field.type === 'select' && (raw === 'true' || raw === 'false')) {
      payload[field.key] = raw === 'true';
      continue;
    }
    if (field.type === 'number') {
      const n = Number(raw);
      if (!Number.isNaN(n)) payload[field.key] = n;
    } else if (raw) {
      payload[field.key] = raw;
    }
  }
  return payload;
}

function fieldsValid(action: ActionDef, fieldValues: Record<string, string>): boolean {
  for (const field of action.fields ?? []) {
    if (!field.required) continue;
    const v = (fieldValues[field.key] ?? field.defaultValue ?? '').trim();
    if (!v) return false;
  }
  return true;
}

export function DeviceActionPanel({ deviceId, disabled = false, onError }: DeviceActionPanelProps) {
  const createTask = useCreateTask();
  const [category, setCategory] = useState<CategoryId>('surveillance');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [mfaCode, setMfaCode] = useState('');
  const [confirmOk, setConfirmOk] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const actions = ACTIONS[category];

  const activeAction = useMemo(
    () => actions.find((a) => a.id === expandedId) ?? null,
    [actions, expandedId]
  );

  const openAction = (action: ActionDef) => {
    if (expandedId === action.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(action.id);
    setConfirmOk(false);
    setMfaCode('');
    const defaults: Record<string, string> = {};
    for (const f of action.fields ?? []) {
      defaults[f.key] = f.defaultValue ?? '';
    }
    setFieldValues(defaults);
  };

  const runAction = async (action: ActionDef) => {
    if (!deviceId || disabled || busyId) return;
    if (!fieldsValid(action, fieldValues)) {
      onError?.('Fill required fields before executing.');
      return;
    }
    const destructive = isDestructiveCapability(action.capability);
    if (destructive && !mfaCode.trim()) {
      onError?.('Fresh MFA code required for destructive actions.');
      return;
    }
    if (destructive && !confirmOk) {
      onError?.('Type the confirmation phrase to proceed.');
      return;
    }

    setBusyId(action.id);
    try {
      await createTask.mutateAsync({
        device_id: deviceId,
        capability: action.capability,
        priority: 5,
        payload: buildPayload(action, fieldValues),
        ...(destructive ? { mfa_code: mfaCode.trim() } : {}),
      });
      setMfaCode('');
      setConfirmOk(false);
      if (!action.fields?.length) {
        setExpandedId(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to dispatch command.';
      onError?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-hidden flex flex-col min-h-[420px]">
      <div className="flex flex-wrap border-b border-[#1E293B] bg-[#0B0F17]/60">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCategory(c.id);
              setExpandedId(null);
            }}
            className={`px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
              category === c.id
                ? 'text-[#38BDF8] border-b-2 border-[#38BDF8] bg-[#38BDF8]/5'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {actions.map((action) => {
          const Icon = action.icon;
          const open = expandedId === action.id;
          const destructive = isDestructiveCapability(action.capability);
          const isBusy = busyId === action.id;

          return (
            <div
              key={action.id}
              className={`rounded-lg border transition-colors ${
                open
                  ? destructive
                    ? 'border-[#F43F5E]/40 bg-[#F43F5E]/5'
                    : 'border-[#38BDF8]/40 bg-[#38BDF8]/5'
                  : 'border-[#1E293B] bg-[#0B0F17] hover:border-[#334155]'
              }`}
            >
              <button
                type="button"
                onClick={() => openAction(action)}
                className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
              >
                <div
                  className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
                    destructive ? 'bg-[#F43F5E]/15 text-[#F43F5E]' : 'bg-[#38BDF8]/10 text-[#38BDF8]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-2">
                    {action.label}
                    {destructive && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#F43F5E]/20 text-[#F43F5E] uppercase">
                        Destructive
                      </span>
                    )}
                  </div>
                  {action.description && (
                    <div className="text-[10px] text-[#64748B] truncate">{action.description}</div>
                  )}
                </div>
                <Zap
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    open ? 'text-[#38BDF8] rotate-45' : 'text-[#475569]'
                  }`}
                />
              </button>

              {open && (
                <div className="px-3 pb-3 space-y-2.5 border-t border-[#1E293B]/80 pt-2.5">
                  {(action.fields ?? []).map((field) => (
                    <div key={field.key}>
                      <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase tracking-wide">
                        {field.label}
                        {field.required ? ' *' : ''}
                      </label>
                      {field.type === 'select' ? (
                        <select
                          value={fieldValues[field.key] ?? field.defaultValue ?? ''}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-xs text-[#F1F5F9]"
                        >
                          {(field.options ?? []).map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'textarea' ? (
                        <textarea
                          rows={2}
                          value={fieldValues[field.key] ?? ''}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-xs text-[#F1F5F9] resize-y"
                        />
                      ) : (
                        <input
                          type={field.type === 'number' ? 'number' : 'text'}
                          value={fieldValues[field.key] ?? ''}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-xs text-[#F1F5F9]"
                        />
                      )}
                    </div>
                  ))}

                  {destructive && (
                    <>
                      <div>
                        <label className="block text-[10px] text-[#F59E0B] mb-1 uppercase tracking-wide">
                          MFA Code *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={8}
                          placeholder="6-digit TOTP"
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value.replace(/\s/g, ''))}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#F59E0B]/50 focus:border-[#F59E0B] focus:outline-none text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <TypeToConfirm
                        phrase="DESTRUCT"
                        label="Type DESTRUCT to confirm"
                        onValidChange={setConfirmOk}
                      />
                    </>
                  )}

                  <button
                    type="button"
                    disabled={
                      disabled ||
                      isBusy ||
                      createTask.isPending ||
                      !fieldsValid(action, fieldValues) ||
                      (destructive && (!mfaCode.trim() || !confirmOk))
                    }
                    onClick={() => void runAction(action)}
                    className={`w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold disabled:opacity-40 transition-colors ${
                      destructive
                        ? 'bg-[#F43F5E] hover:bg-[#E11D48] text-white'
                        : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B0F17]'
                    }`}
                  >
                    {isBusy || createTask.isPending ? (
                      <span>Dispatching…</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Execute {action.label}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {activeAction && (
        <div className="px-3 py-2 border-t border-[#1E293B] bg-[#0B0F17]/80 text-[10px] text-[#64748B] font-mono">
          capability: <span className="text-[#94A3B8]">{activeAction.capability}</span>
        </div>
      )}
    </div>
  );
}