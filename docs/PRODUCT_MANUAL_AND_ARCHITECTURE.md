# Platform Product Manual & Architecture Guide

**Audience:** Operators, administrators, managers, and non-technical staff  
**Goal:** Explain what the system is, how it is built, and how to use every major function safely.

---

## 1. What this product is (plain language)

This product is an **enterprise device management and operations platform**.

Think of it as a **control center** for company mobile devices (primarily Android), with three parts that always work together:

1. **Dashboard (web)** — the screen people use in a browser to see devices, send commands, view results, manage policies, and review audit history.  
2. **Backend (server)** — the brain and record-keeper. It stores devices, tasks, policies, audit logs, and enforces security rules.  
3. **Agent (app on the phone)** — a managed app on each device that receives approved commands and reports results.

Nothing useful happens if only one piece is running.  
**Dashboard → Server → Device agent → Server → Dashboard** is the normal path.

The platform combines:

- **MDM / Device Owner controls** (lock, wipe, kiosk, restrictions, app install)  
- **Operations tools** (screen capture with consent, diagnostics, inventory)  
- **Security & accountability** (login, MFA for dangerous actions, hash-chained audit log)

---

## 2. Big-picture architecture (non-technical)

```
┌─────────────────────┐
│  Operator browser   │  Dashboard (TypeScript / React)
└──────────┬──────────┘
           │ HTTPS (login, tasks, policies, audit)
┌──────────▼──────────┐
│  Backend server     │  Rust (Axum) + PostgreSQL + Redis + NATS
│  - Auth & roles     │
│  - Task queue       │
│  - Audit chain      │
│  - Policies / MDM   │
└──────────┬──────────┘
           │ Encrypted device channel (enroll + tasks + results)
┌──────────▼──────────┐
│  Android agent      │  Kotlin app on each managed device
│  - Modules (118)    │
│  - Device Owner API │
│  - Accessibility    │
└─────────────────────┘
```



---

## 2A. Visual architecture diagrams

### Diagram A — System context (who talks to whom)

```mermaid
flowchart LR
  subgraph People
    OP[Operators / Admins]
    AUD[Auditors]
  end

  subgraph Cloud["Your infrastructure"]
    DASH[Web Dashboard<br/>React + TypeScript]
    API[Backend API<br/>Rust + Axum]
    PG[(PostgreSQL<br/>devices, tasks, audit)]
    RD[(Redis<br/>sessions / limits)]
    NATS[[NATS<br/>live task notify]]
  end

  subgraph Devices
    AG[Android Agent<br/>Kotlin modules]
  end

  subgraph External
    GGL[Google<br/>Android Management / Zero-touch]
  end

  OP --> DASH
  AUD --> DASH
  DASH -->|HTTPS JWT/MFA| API
  API --> PG
  API --> RD
  API --> NATS
  API <-->|Enroll, tasks, results<br/>encrypted channel| AG
  API -.->|Optional EMM APIs| GGL
  NATS -.->|Push hint| API
```

### Diagram B — Command path (button → phone → result)

```mermaid
sequenceDiagram
  participant U as Operator
  participant D as Dashboard
  participant A as Backend API
  participant DB as PostgreSQL
  participant Q as Task queue / NATS
  participant P as Phone Agent

  U->>D: Choose device + action
  D->>A: POST /api/v1/tasks
  A->>A: AuthZ + MFA if destructive
  A->>DB: Insert task state=queued
  A->>DB: Append audit event
  A->>Q: Notify device
  A-->>D: task_id accepted
  P->>A: Poll / live session
  A->>P: Deliver capability + payload
  P->>P: Run module
  P->>A: Result ok/error
  A->>DB: Store result + audit
  D->>A: Fetch task / device detail
  A-->>D: Result for viewers
  D-->>U: Image / table / JSON
```

### Diagram C — Security & accountability layers

```mermaid
flowchart TB
  subgraph Identity
    LOGIN[Login + password]
    MFA[MFA TOTP]
    RBAC[Role: Admin / Operator / Auditor]
  end

  subgraph Control
    ALLOW[Capability allowlist]
    DEST[Destructive step-up]
    DUAL[Dual-control approvals]
  end

  subgraph Evidence
    AUDIT[Hash-chained audit log]
    MERK[Merkle anchors]
    INC[Security incidents]
  end

  subgraph DeviceTrust
    ENROLL[Device enrollment identity]
    KEYS[Keystore / session keys]
    DO[Device Owner state]
  end

  LOGIN --> MFA --> RBAC
  RBAC --> ALLOW --> DEST
  DEST --> DUAL
  ALLOW --> AUDIT
  DUAL --> AUDIT
  AUDIT --> MERK
  AUDIT --> INC
  ENROLL --> KEYS --> DO
```

### Diagram D — Android agent internals

```mermaid
flowchart TB
  NET[Network layer<br/>enroll / tasks / results]
  REG[Module Registry<br/>118 capabilities]
  DOH[Device Owner Helper<br/>DPM policies]
  A11Y[Accessibility<br/>UI tree / gestures]
  MED[MediaProjection<br/>screen capture]
  NET --> REG
  REG --> DOH
  REG --> A11Y
  REG --> MED
  REG --> INV[Inventory modules<br/>battery, wifi, apps…]
  REG --> COMMS[SMS / call / contacts]
  REG --> FILES[Files / shell]
```

### Diagram E — Device Owner enrollment paths

```mermaid
flowchart LR
  NEW[New or factory-reset phone]
  NEW --> QR[QR enterprise enrollment]
  NEW --> ZT[Zero-touch first boot]
  NEW --> ADB[adb device-owner<br/>lab only]
  QR --> DO[Device Owner active]
  ZT --> DO
  ADB --> DO
  DO --> MDM[MDM console policies<br/>kiosk / harden / wipe]
  SIDE[Normal sideload APK] --> AGENT[Agent runs]
  AGENT -.->|Limited| BASIC[Basic tasks only]
  AGENT -->|After DO| MDM
```

### Diagram F — Data at rest vs in motion

```mermaid
flowchart LR
  subgraph InMotion["In motion"]
    TLS[TLS HTTPS]
    DEVCH[Device channel encryption]
  end

  subgraph AtRest["At rest"]
    PG2[(DB rows)]
    LOOT[Loot objects encrypted]
    KEYM[Master key / DEK wrap]
  end

  DASH2[Dashboard] -->|TLS| API2[API]
  API2 -->|TLS + device crypto| PHONE[Agent]
  API2 --> PG2
  API2 --> LOOT
  KEYM --> LOOT
  KEYM --> PG2
```

---

### What each technology does (simple)

| Piece | Role in everyday words |
|-------|-------------------------|
| **Dashboard** | The office console people click in |
| **Backend API** | Receives clicks, checks permission, writes permanent records, queues work |
| **PostgreSQL** | Long-term memory (devices, tasks, audit, policies) |
| **Redis** | Short-term speed (sessions, rate limits, caches) |
| **NATS** | Fast internal messaging so live devices get tasks quickly |
| **Android agent** | The worker on the phone that actually performs the action |

---

## 3. Security model you must understand

### 3.1 People are not all equal

Administrators have **roles**:

| Role | Typical use |
|------|-------------|
| **Admin** | Full control, including dangerous operations |
| **Operator** | Day-to-day device tasks and viewing |
| **Auditor** | Read audit history; not for controlling devices |
| **Break-glass** | Emergency only; heavily logged |

### 3.2 Dangerous actions need extra proof

Actions such as **wipe**, **shell**, **root**, **factory-style MDM wipe**, and similar require:

- A role that is allowed to do them, **and**  
- Often a **fresh MFA code** (code from an authenticator app)

### 3.3 Dual-control (two-person rule)

For highly sensitive work, one person **requests** approval and a **different** person must **approve**.  
The requester **cannot approve their own request**.

### 3.4 The audit log is the “black box”

Every important action should leave a trail:

- Who did it  
- What they tried to do  
- Which device  
- When  
- Whether it was accepted / queued / failed  

The audit log is **append-only** (it is not meant to be silently edited or deleted).  
Entries are **hash-chained** (each entry depends on the previous one), so gaps or edits can be detected.

### 3.5 Device Owner is not automatic

Installing the agent APK **does not** make the phone a fully managed Device Owner device.

**Device Owner** is a special Android state, usually obtained by:

- QR enterprise enrollment on a **new / factory-reset** device, or  
- Zero-touch (carrier/reseller program), or  
- Special setup (`adb`) on an unprovisioned device  

Until Device Owner is active, many MDM buttons will correctly answer: **not_device_owner**.

---

## 4. Main screens in the dashboard

Exact labels may vary slightly by version; navigation is in the left sidebar.

| Screen | Purpose |
|--------|---------|
| **Dashboard / Overview** | Fleet summary |
| **Devices** | List of enrolled devices |
| **Device Detail** | One device: status, live tools, command results, quote/responsibility banner |
| **Device Owner** | Full MDM console (enrollment, security, apps, policies, lock/wipe) |
| **Tasks** | History of commands sent to devices |
| **Loot Vault** | Encrypted artifacts (files/media) collected under policy |
| **Audit Chain** | Searchable security history |
| **Deadman** | Emergency “dead man’s switch” controls (advanced) |
| **APK Builder** | Build/customize agent packages (if enabled) |
| **Settings** | Operator account / console settings |

---

## 5. Everyday operator manual

### 5.1 Sign in

1. Open the dashboard URL provided by your IT team.  
2. Sign in with email and password.  
3. If MFA is enabled, enter the authenticator code.  
4. If login fails, do not share passwords in chat; contact an Admin.

### 5.2 Find a device

1. Open **Devices**.  
2. Search or scroll to the device.  
3. Open **Device Detail**.  
4. Confirm status is healthy (online / enrolled), not revoked.

### 5.3 Send a command (task)

1. On **Device Detail**, use the **action panel** categories (Surveillance, System, Accessibility, Control, etc.).  
2. Choose an action (example: Battery, Wi-Fi Info, Screenshot).  
3. Fill any fields.  
4. Submit.  
5. The server creates a **task** with a unique ID.  
6. When the device is online, it runs the task and returns a **result**.  
7. View the result on the same page (images/audio play in viewers; lists show as tables).

**Important:** “Task created” does **not** always mean “action succeeded on the phone.”  
Always read the **result** (`ok: true/false` and any error text).

### 5.4 Read results correctly

- **Green / ok: true** — module reported success.  
- **ok: false** — read `error` and `hint`. Common cases:  
  - `not_device_owner` — MDM privilege missing  
  - `permission_denied` — Android permission not granted  
  - `missing_media_projection_consent` — user must approve screen capture on the phone  
  - `accessibility_not_attached` — Accessibility service not enabled  

### 5.5 Media (photos, audio)

- Screenshots and captures appear as **images** when the payload is valid.  
- Audio appears with a **player**.  
- Loot Vault: use **Decrypt** then the media viewer. Large files may be partial previews—use **Download Full**.

### 5.6 Accessibility / UI automation

Requires the **Platform accessibility service** enabled in Android Settings on the device.

| Action | Meaning |
|--------|---------|
| **A11y Status** | Is the service connected? |
| **UI Tree Dump** | Map of on-screen elements (visual tree in dashboard) |
| **Find UI Nodes** | Search by text or id |
| **UI Action** | Tap, swipe, type, Back/Home, click by text |

Use responsibly. Every action is attributable to the logged-in operator.

---

## 6. Device Owner / MDM console manual

Open **Device Owner** from the sidebar, or use **Device Owner console** on Device Detail.

### 6.1 Select the target device

Choose the device at the top of the page. Always confirm you have the **correct** device before lock/wipe.

### 6.2 Overview

- **Status** — Is this phone Device Owner, Profile Owner, or neither?  
- **Compliance** — Snapshot of security posture.  
- **Harden profiles**  
  - **Enterprise** — baseline lockdown (factory reset blocked, safe boot blocked, etc.)  
  - **Kiosk** — stronger UI lockdown  
  - **Strict** — includes camera off and stronger password rules  

Hardening does **not** factory-wipe the device.

### 6.3 Enrollment

Used when preparing **new** devices:

1. Optional: APK URL, Wi-Fi SSID/password for QR payload.  
2. **Generate QR payload** — for enterprise QR enrollment.  
3. **Start managed provisioning** — only works in supported setup states.  
4. Follow Android on-screen enterprise setup on the device.

### 6.4 Security policies

Examples:

- Password quality and minimum length  
- Camera on/off  
- Screen capture on/off  
- Status bar on/off  
- Mute  
- Force automatic time  

### 6.5 Application management

- Silent install (APK path on device)  
- Uninstall / hide / suspend  
- Block uninstall  
- Clear app data  
- Grant runtime permission  
- Kiosk allowed packages  

### 6.6 Restrictions & settings

User restrictions examples:

- no factory reset  
- no safe boot  
- no debugging features  
- no unknown sources  
- no USB file transfer  

Also: set global/secure settings when DO is active.

### 6.7 Lock / reboot / wipe

| Action | Effect |
|--------|--------|
| **Lock now** | Locks the screen immediately |
| **Reboot** | Restarts the device |
| **Factory wipe (DO)** | Erases the device — **irreversible** |

Treat wipe as a formal incident procedure. Use dual-control when your policy requires it.

---

## 7. Geofencing (fleet)

**Purpose:** Know when a device leaves an allowed geographic circle.

### Operator steps

1. Create a fence (name, latitude, longitude, radius in meters, exit action).  
2. Bind one or more devices to that fence.  
3. Ensure the device can report location (permission granted).  
4. Evaluation records **inside/outside** events.  
5. Exit can open a **security incident** (alert).

Non-technical tip: get coordinates from any maps tool; radius 100–500 m is typical for a building; larger for a city zone.

---

## 8. Organizations (multi-tenant)

Large companies may separate fleets by **organization**.

- Create org with a short **slug** (example: `retail-west`) and display **name**.  
- Assign operators and devices to the correct org in operations practice.  
- EMM and zero-touch settings are stored **per organization**.

If you only have one company fleet, use the default organization.

---

## 9. Approvals (two-person rule)

1. Operator A submits an **approval request** describing the action.  
2. Operator B (different person) **approves** or **rejects**.  
3. Only after enough approvals is the action considered authorized to execute.  
4. Expired requests must be re-created.

---

## 10. Managed Google Play & zero-touch (what staff need to know)

These connect your console to **Google’s enterprise programs**.

### Managed Google Play / Android Management

**You must obtain from Google / your IT:**

- A Google Cloud project  
- Android Management API enabled  
- A service account  
- An **enterprise ID** after Android Enterprise enrollment  

Then administrators register that enterprise on the backend (`/api/v1/emm/config`).  
Until credentials exist, the system can only **prepare plans** and log intent—not mint real Google tokens.

### Zero-touch

For phones that **auto-enroll on first boot** when purchased through participating resellers:

- Zero-touch **customer ID**  
- Provisioning API access  
- Your agent set as the default DPC  

Register via zero-touch config API. Details: `docs/WHAT_YOU_MUST_PROVIDE.md`.

---

## 11. Capability catalog (what the agent can do)

There are **118** synchronized capabilities across Android, server allowlist, and dashboard types.

### Device Owner / MDM (`do_*`)

`do_status`, `do_compliance`, `do_provision`, `do_harden`, `do_restriction`, `do_install_apk`, `do_uninstall`, `do_hide_app`, `do_suspend_app`, `do_clear_app_data`, `do_uninstall_block`, `do_grant_permission`, `do_kiosk`, `do_lock`, `do_reboot`, `do_wipe`, `do_password_policy`, `do_camera_policy`, `do_screen_capture_policy`, `do_status_bar`, `do_keyguard`, `do_mute`, `do_auto_time`, `do_global_setting`, `do_os_update_policy`, `do_wifi_config`, …

### Accessibility

`a11y_status`, `ui_tree`, `ui_find`, `ui_action`

### Inventory & diagnostics (examples)

`device_info`, `battery_status`, `storage_stats`, `memory_info`, `display_info`, `wifi_info`, `bluetooth_status`, `telephony_info`, `sensor_list`, `sensor_read`, `app_list`, `app_usage`, `running_services`, `foreground_app`, `package_info`, `locale_info`, `uptime_info`, `thermal_status`, `net_capabilities`, `notifications_active`, `work_profile_status`, `geofence_check`, …

### Communications & media (examples)

`sms_list`, `sms_send`, `call`, `call_log`, `contacts`, `camera_capture`, `mic_record`, `screenshot`, `screen_capture`, `screen_stream`, `mediastore_images`, `mediastore_audio`, `mediastore_video`, …

### Files & system

`file_list`, `file_download`, `file_upload`, `file_delete`, `shell`, `root_shell`, `settings_read`, …

Not every capability is available on every phone (permissions, Android version, Device Owner state).

---

## 12. Task lifecycle (so nobody is misled)

| State | Meaning |
|-------|---------|
| **queued** | Accepted by server; waiting for device |
| **leased / dispatched** | Handed to a device session |
| **completed** | Device returned a result payload |
| **failed** | Execution failed |
| **expired** | Device did not finish in time |
| **cancelled** | Operator cancelled before completion |

Success is only when the **device result** says so—not when the button click succeeds.

---

## 13. Audit & incidents

### Audit Chain page

Use this for investigations:

- Filter by time, actor, action  
- Verify chain integrity (admin/tools)  
- Export when your process requires evidence packages  

### Security incidents

Automatic or system-raised events, for example:

- Audit chain verification failure  
- Geofence exit  
- Other integrity alerts  

Incidents have severity, status (open/resolved), and evidence references.

---

## 14. Deployment overview (for IT)

### Typical components to run

1. PostgreSQL (apply all migrations, including `017` and `018`)  
2. Redis  
3. NATS  
4. Backend binary / container  
5. Dashboard static build behind HTTPS  
6. Android agent APK distributed via your enrollment method  

### Configuration secrets (never put in chat or public git)

- Database URL  
- Master encryption keys  
- JWT / session secrets  
- Object storage credentials (if used for loot/APK)  
- Google service accounts (EMM / zero-touch)  

### Agent enrollment (high level)

1. Build or obtain the agent APK.  
2. Enroll device to backend (QR / token / enterprise flow your team configured).  
3. Confirm device appears in **Devices**.  
4. For full MDM, complete **Device Owner** provisioning.  
5. Enable Accessibility / Notification access only if your policy requires those features.

---

## 15. Responsibility banner

On Device Detail you will see:

> “Every signal carries intent. Every action demands responsibility.”  
> — Hrishabh Singh

Treat it as an operating rule: **if you send a command, you own the consequences.**

---

## 16. Common problems & fixes

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| Device offline | Phone asleep / no network / agent stopped | Check network; reopen agent; verify battery optimizations |
| `not_device_owner` | DO not provisioned | Use enrollment section; factory-reset path if required |
| Screenshot error about consent | MediaProjection not granted | Unlock phone; approve capture dialog; retry |
| UI actions fail | Accessibility off | Enable Platform accessibility service |
| Empty gallery / SMS | Runtime permission denied | Grant permissions or use DO grant where allowed |
| MFA error | Wrong/expired code | Use current authenticator code; check device clock |
| Approval stuck | Waiting on second admin | Another admin must decide; requester cannot self-approve |
| Loot shows odd text | Not media or still encrypted | Decrypt; use Download Full; check MIME |

---

## 17. Related technical documents

| Document | Contents |
|----------|----------|
| `docs/ENTERPRISE_MDM_INTEGRITY.md` | Integrity features & honest gaps |
| `docs/WHAT_YOU_MUST_PROVIDE.md` | Google credentials & external setup checklist |
| Backend migrations `001`–`018` | Database evolution |
| `.github/workflows/security-ci.yml` | Automated dependency audit gates |

---

## 18. Glossary

| Term | Meaning |
|------|---------|
| **Agent** | App on the device that runs commands |
| **Task** | One unit of work sent to a device |
| **Capability** | Named command the agent knows how to run |
| **Device Owner (DO)** | Strongest Android management mode for company devices |
| **Work profile** | Separate work space on a personal device |
| **MFA** | Second factor (usually a 6-digit app code) |
| **Audit chain** | Tamper-evident history of actions |
| **Geofence** | Virtual geographic boundary |
| **Kiosk mode** | Device limited to approved app(s) |
| **Loot** | Encrypted artifact stored after a collection task |

---

## 19. Final operating principles

1. **Identify the device** before every sensitive action.  
2. **Prefer least privilege** — do not use wipe/shell when status/info is enough.  
3. **Read the result**, not only the “task created” toast.  
4. **Use dual-control** for destructive change when policy says so.  
5. **Preserve audit evidence** — never attempt to “clean” history.  
6. **Enroll for Device Owner properly** — do not assume sideload = MDM.  
7. **Respect privacy law and company policy** in every surveillance-related capability.

---

*End of product manual. For credentials and Google-side setup, see `WHAT_YOU_MUST_PROVIDE.md`.*
