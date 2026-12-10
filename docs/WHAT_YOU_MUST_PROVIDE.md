# What you must provide (operator / customer side)

These product surfaces are implemented in the platform. They cannot activate against Google or your fleet without credentials and business setup that only you can supply.

## 1. Managed Google Play / Android Management API (EMM)

- Google Cloud project with **Android Management API** enabled  
- Service account JSON with permission to call `androidmanagement.googleapis.com`  
- Completed **Android Enterprise** enrollment → `enterprises/LC…` (or similar) enterprise id  
- Decision: use Android Management API **or** classic EMM Play iframe (ESA)  
- Upload via API: `POST /api/v1/emm/config` with `org_id` + `enterprise_id` (and encrypted SA blob in production secrets pipeline)

Without this, enrollment-token **plans** are generated and audited, but Google will not issue tokens.

## 2. Zero-touch enrollment

- Zero-touch **customer id** from partner/reseller portal  
- Service account for **Android Device Provisioning Partner API**  
- Devices purchased through zero-touch–capable resellers  
- Default DPC = your agent package name  
- `POST /api/v1/zerotouch/config` with `org_id` + `customer_id`

## 3. Work profile

- For **personal devices**: use Android Enterprise work-profile provisioning (QR / AMF)  
- For **company-owned**: Fully Managed / Dedicated via Device Owner (already supported)  
- Platform reports mode via `work_profile_status`  
- You must choose enrollment mode per fleet segment

## 4. Geofencing

- Define fences: `POST /api/v1/geofences`  
- Bind devices: `POST /api/v1/geofences/:id/bind`  
- Ensure devices grant location permission and report location (or call evaluate with lat/lon)  
- Optional on-device: capability `geofence_check` with `fences` array in payload

## 5. Multi-tenant

- Create orgs: `POST /api/v1/tenants` `{ "slug", "name" }`  
- Map operators → orgs (membership table; wire your admin UI / SQL)  
- Pass `org_id` when configuring EMM/zero-touch and when isolating devices in your ops process

## 6. Dual-control approvals

- Request: `POST /api/v1/approvals`  
- Second admin: `POST /api/v1/approvals/:id/decide` `{ "approve": true }`  
- Requester **cannot** approve their own request  
- Wire destructive UI actions to create an approval first when policy requires it

## 7. Security CI

- Workflow: `.github/workflows/security-ci.yml` (`cargo audit`, `npm audit`)  
- You must: enable GitHub Actions on the repo, fix findings, add Android `lint` on a runner with SDK  
- Independent pen-test: engage a vendor; track findings outside this zip

## Database

Apply migrations in order, including:

- `017_enterprise_mdm_integrity.sql`  
- `018_enterprise_product_gaps.sql`
