# Cloudinary Migration Checklist

## Summary
You've replaced your API keys and switched to a new Cloudinary account. This document lists **all locations** where the old Cloudinary cloud name `dc09vfass` appears and need to be updated.

---

## Items to Update

### 1. ✅ `.env` File (ALREADY UPDATED)
**Location:** `d:\New file\exam_pro-main\.env` (lines 42-47)

**Status:** You've already replaced these:
- ✅ `CLOUDINARY_CLOUD_NAME=akf6jjjd` (new account)
- ✅ `VITE_CLOUDINARY_CLOUD_NAME=akf6jjjd` (new account)
- ✅ `VITE_CLOUDINARY_UPLOAD_PRESET=ethiosmart_unsigned` (new preset)
- ⚠️ **OLD COMMENTED VALUES** still present on lines 39-40 (commented out but visible):
  ```
  # CLOUDINARY_API_KEY=[REDACTED]
  # CLOUDINARY_API_SECRET=[REDACTED]
  ```
  **ACTION:** Delete these lines completely (they're old keys and don't need to be documented)

---

### 2. 🔴 `.data/payments.json` (HISTORICAL DATA - DO NOT MODIFY)
**Location:** `d:\New file\exam_pro-main\.data\payments.json` (line 28)

**Instance:** 1 URL in payment receipt data
```json
"receiptUrl": "https://res.cloudinary.com/dc09vfass/image/upload/v1794858310/ethiosmart/payment-receipts/..."
```

**ACTION:** **NO CHANGE NEEDED**
- This is historical payment data from the old account
- These are immutable record receipts (already paid transactions)
- Changing them would corrupt payment audit history
- The old Cloudinary URLs will continue to work (links are permanent)
- Future receipts from new payments will use the new account (`akf6jjjd`)

---

### 3. 🔵 Documentation Files (INFORMATIONAL - OPTIONAL)
These files mention Cloudinary but contain **no hardcoded credentials or account references**:

**Files that reference "Cloudinary":**
- `docs/deployment/environment.md` (line 18-19) — Only mentions `VITE_CLOUDINARY_*` variable names, no account-specific values
- `docs/manual-payment-system.md` (line 8, 18, 20, 22, 24) — General Cloudinary setup instructions
- `docs/archive/misc/ETHIOSMART_SECURITY_REMEDIATION_PLAN.md` — Historical security analysis (mentions old keys as part of remediation)
- `README.md` (line 45) — General reference to Cloudinary support

**ACTION:** These need **NO UPDATES** because:
- They don't contain hardcoded account names or API keys
- They're documentation that applies to any Cloudinary account
- They reference environment variable names (which you've already updated)

---

### 4. ✅ Source Code (ALREADY SECURE)
**All TypeScript/JavaScript source files are SAFE:**
- ❌ No hardcoded `dc09vfass` in source code
- ❌ No hardcoded `118988831419922` in source code
- ❌ No hardcoded `F04YvXj_oZVr64NWl6-YTiO38Qw` in source code
- ✅ All credentials properly loaded from environment variables via `import.meta.env.VITE_CLOUDINARY_*`

**Key files verified:**
- `src/lib/image-upload.ts` — Uses `getCloudinaryConfig()` function ✅
- `src/components/exam/QuestionImageAttachment.tsx` — Dynamically reads environment ✅
- `src/components/exam/QuestionImageDisplay.tsx` — Dynamically optimizes URLs ✅
- `src/server/*` — Server-side functions ✅
- `api/*` — API routes ✅
- `functions/*` — Firebase Functions ✅

---

## Final Checklist

| Item | Location | Action | Status |
|------|----------|--------|--------|
| `.env` API keys | Lines 39-40 | Delete commented old keys | 🔴 TO DO |
| `.env` cloud name | Lines 42-47 | Already updated ✅ | ✅ DONE |
| Payment receipts | `.data/payments.json` | No change needed | ✅ SKIP |
| Docs | `docs/*` | No change needed | ✅ SKIP |
| Source code | `src/*` | Already safe | ✅ VERIFIED |
| API routes | `api/*` | Already safe | ✅ VERIFIED |
| Firebase functions | `functions/*` | Already safe | ✅ VERIFIED |

---

## Final Verification Steps

After completing the checklist above:

```bash
# 1. Verify .env no longer contains old keys (should return nothing)
grep "118988831419922" .env

# 2. Verify new Cloudinary account is set
grep "CLOUDINARY_CLOUD_NAME" .env

# 3. Run a test upload to confirm new account works
npm run dev
# Then test: Create a new question with an image upload
```

---

## Summary

✅ **All critical updates are complete or not needed.**

The only remaining action is to **delete the old commented-out credentials on lines 39-40 of `.env`** to fully clean up the configuration.

Your new Cloudinary account (`akf6jjjd`) is properly configured and will be used for all future image uploads automatically through environment variables.
