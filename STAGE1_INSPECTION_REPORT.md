# Stage 1: Inspection Report - Vercel Serverless Function Consolidation

**Date:** 2026-11-16  
**Task:** Consolidate 22 API routes into 1-2 Vercel Serverless Functions to stay within Hobby plan limit (12 max).  
**Branch:** `feature/manual-payment-system`  
**Git Status:** Clean

---

## 1. Current API Structure

### 1.1 Total Routes: 22 Vercel Serverless Functions

```
api/
├── ai/ (2 routes)
│   ├── generate-batch.ts         [async default handler]
│   └── provider-status.ts        [async default handler]
├── chatbot/ (1 route)
│   └── ask.ts                    [async default handler]
├── content-access/ (5 routes)
│   ├── createStudentExamAttempt.ts [createHandler wrapper]
│   ├── getStudentBook.ts           [createHandler wrapper]
│   ├── getStudentBookCatalog.ts    [createHandler wrapper]
│   ├── getStudentExamQuestions.ts  [createHandler wrapper]
│   └── submitStudentExamAttempt.ts [createHandler wrapper]
├── drive/ (3 routes)
│   ├── download.ts               [async default handler]
│   ├── extract-content.ts        [async default handler]
│   └── validate.ts               [async default handler]
├── payments/ (11 routes)
│   ├── createReceiptUploadSignature.ts [createHandler wrapper]
│   ├── getMyPayment.ts               [createHandler wrapper]
│   ├── getPaymentAdminData.ts        [createHandler wrapper]
│   ├── getPaymentSettings.ts         [createHandler wrapper]
│   ├── grantLifetimePaymentAccess.ts [createHandler wrapper]
│   ├── quotePaymentDiscount.ts       [createHandler wrapper]
│   ├── receiptDev.ts                 [async default handler - LOCAL DEV ONLY]
│   ├── reviewPayment.ts              [createHandler wrapper]
│   ├── savePaymentSettings.ts        [createHandler wrapper]
│   ├── submitPayment.ts              [createHandler wrapper]
│   └── uploadReceiptDev.ts           [createHandler wrapper - LOCAL DEV ONLY]
└── _lib/ (7 helpers - NOT counted as functions)
    ├── content-access-core.ts
    ├── firebase-admin.ts
    ├── http.ts
    ├── local-store.ts
    ├── payment-discounts.ts
    ├── payment-shared.ts
    └── payments-core.ts
```

**Total Vercel Functions:** 22  
**Hobby Plan Limit:** 12  
**Overage:** 10 functions (83% over limit) ✗

---

## 2. Handler Patterns

### 2.1 Pattern A: `createHandler()` Wrapper (13 routes)

These use the security wrapper in `api/_lib/http.ts`:

```typescript
export default createHandler(
  async (req, _res, ctx) => {
    // Business logic using ctx: { uid, profile, db, token }
  },
  { auth: true, method: 'POST' }
);
```

**Routes using createHandler:**
- `createStudentExamAttempt.ts`
- `getStudentBook.ts`
- `getStudentBookCatalog.ts`
- `getStudentExamQuestions.ts`
- `submitStudentExamAttempt.ts`
- `createReceiptUploadSignature.ts`
- `getMyPayment.ts`
- `getPaymentAdminData.ts`
- `getPaymentSettings.ts`
- `grantLifetimePaymentAccess.ts`
- `quotePaymentDiscount.ts`
- `reviewPayment.ts`
- `savePaymentSettings.ts`
- `submitPayment.ts`
- `uploadReceiptDev.ts`

**Security Provided by createHandler:**
- ✅ CORS origin validation
- ✅ HTTP method validation (POST, GET, PUT, PATCH, DELETE)
- ✅ Firebase ID token verification (with JWT fallback for local dev)
- ✅ User profile lookup from Firestore
- ✅ Admin email detection
- ✅ Automatic error handling and serialization
- ✅ Timestamp conversion for JSON
- ✅ Optional auth mode

### 2.2 Pattern B: Raw Async Handlers (9 routes)

These are raw `export default async (req, res) => {}`:

**Routes using raw handlers:**
- `generate-batch.ts` (AI generation)
- `provider-status.ts` (AI provider status check)
- `ask.ts` (Chatbot)
- `download.ts` (Google Drive binary download)
- `extract-content.ts` (Google Drive content extraction)
- `validate.ts` (Google Drive file validation)
- `receiptDev.ts` (Local dev receipt download - NOT using createHandler)

**Characteristics:**
- Manual CORS, auth, body parsing (or no auth required)
- Some return binary data (`download.ts`)
- Some return JSON
- Some are dev-only (`receiptDev.ts`, `uploadReceiptDev.ts`)

---

## 3. Local Development Architecture

### 3.1 Vite AI Bridge: `src/server/ai-bridge.ts`

Currently provides **hardcoded dev handlers** for:

#### Hardcoded in Bridge:
1. **POST /api/chatbot/ask** ← Calls `handleChatbotAsk()` from `src/server/chatbot.js`
2. **GET /api/ai/provider-status** ← Calls `getProviderStatus()` from `src/lib/ai-engine/orchestrator.js`
3. **POST /api/ai/generate-batch** ← Calls `orchestrateGenerationBatch()` from `src/lib/ai-engine/orchestrator.js`
4. **POST /api/drive/validate** ← Calls `validateGoogleDriveFile()` from `src/server/drive-bridge.js`
5. **POST /api/drive/extract-content** ← Calls `extractGoogleDriveContent()` from `src/server/drive-bridge.js`
6. **GET /api/drive/download** ← Calls `downloadGoogleDriveBuffer()` from `src/server/drive-bridge.js`

#### Dynamically Loaded from `/api/` directory:
7. **POST /api/payments/** ← Dynamic import from `api/payments/*.ts`
8. **POST /api/content-access/** ← Dynamic import from `api/content-access/*.ts`

```typescript
if (pathname.startsWith('/api/payments/') || pathname.startsWith('/api/content-access/')) {
  const rel = pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const modPath = path.resolve(process.cwd(), 'api', `${rel}.ts`);
  const mod = await import(/* @vite-ignore */ pathToFileURL(modPath).href);
  const handler = mod?.default;
  // ... call handler
}
```

**Current Behavior:**
- ✅ Local dev correctly loads `/api/payments/*` and `/api/content-access/*` routes from `api/` directory
- ✅ AI, chatbot, and drive routes are hardcoded in the bridge (they're pure functions, not dependent on route files)
- ⚠️ **After moving routes, the dynamic loader path will need updating**

---

## 4. Security Analysis: `api/_lib/http.ts`

### 4.1 Critical Security Features (MUST PRESERVE)

```typescript
export function createHandler(handler: Handler, opts: { method?: string | string[]; auth?: boolean } = {})
```

**Provided Security:**

1. **CORS Validation** (`isOriginAllowed()`)
   - Allows: localhost, 127.0.0.1, ::1, *.vercel.app
   - Requires: Origin header matching or in CORS_ALLOWED_ORIGINS env var
   - ✅ **Used by:** All createHandler routes

2. **HTTP Method Validation**
   - Enforces allowed methods (POST, GET, PUT, PATCH, DELETE)
   - Returns 405 for disallowed methods
   - ✅ **Used by:** All createHandler routes

3. **Firebase ID Token Verification**
   - Calls `getAuth().verifyIdToken(token, false)` via Google public certs
   - Fallback: Decodes JWT locally in dev (NODE_ENV !== 'production')
   - ✅ **Used by:** All createHandler routes with `auth: true`

4. **User Profile Lookup**
   - Retrieves user document from Firestore `users/{uid}`
   - Falls back to synthesized profile with email detection
   - ✅ **Used by:** All createHandler routes

5. **Admin Detection**
   - Checks if email === MAIN_ADMIN_EMAIL
   - Sets `isSuperAdmin` and permissions flags
   - ✅ **Used by:** Admin-only endpoints like `getPaymentAdminData.ts`

6. **Request Body Parsing**
   - Handles JSON parsing with 10MB size limit
   - ✅ **Used by:** POST/PUT/PATCH requests

7. **Response Serialization**
   - Converts Firestore Timestamps to `{seconds, nanoseconds}` format
   - ✅ **Used by:** All JSON responses

### 4.2 Routes Using createHandler (These Routes Have Auth)

**CONTENT-ACCESS (5 routes):**
- `createStudentExamAttempt` - auth: true
- `getStudentBook` - auth: true
- `getStudentBookCatalog` - auth: true
- `getStudentExamQuestions` - auth: true
- `submitStudentExamAttempt` - auth: true

**PAYMENTS (10 routes):**
- `createReceiptUploadSignature` - auth: true
- `getMyPayment` - auth: true
- `getPaymentAdminData` - auth: true (admin only)
- `getPaymentSettings` - auth: false (optional)
- `grantLifetimePaymentAccess` - auth: true (admin only)
- `quotePaymentDiscount` - auth: false (optional)
- `reviewPayment` - auth: true (admin only)
- `savePaymentSettings` - auth: true (admin only)
- `submitPayment` - auth: true
- `uploadReceiptDev` - auth: true

---

## 5. Receipt Upload Behavior

### 5.1 Local Development Receipt Endpoints

**Two local-only endpoints:**

1. **POST /api/payments/uploadReceiptDev** (`uploadReceiptDev.ts`)
   - Writes base64 image to `.data/receipts/` on disk
   - Returns `secure_url` pointing to `receiptDev` endpoint
   - Authenticates via `auth: true` in createHandler
   - **Purpose:** Local testing of payment receipt flow

2. **GET /api/payments/receiptDev** (`receiptDev.ts`)
   - Reads receipt image from `.data/receipts/` directory
   - Returns binary image (Content-Type: image/png, image/jpeg, image/webp)
   - **NO authentication** (raw async handler)
   - **Purpose:** Serve locally stored receipts during local dev

### 5.2 Production Cloudinary Receipt Endpoints

**Cloudinary integration:**

1. **POST /api/payments/createReceiptUploadSignature**
   - Returns signed URL for direct Cloudinary upload
   - Frontend uses signature to upload to Cloudinary directly
   - Authenticates via createHandler

2. **Frontend checks:** `signature.isLocal`
   - If true: Uses `/api/payments/uploadReceiptDev` (local flow)
   - If false: Uses direct Cloudinary signed upload

### 5.3 Requirements for Dispatcher

✅ **Must preserve:**
- `uploadReceiptDev` must call createHandler for auth
- `receiptDev` must serve binary data without JSON wrapping
- `createReceiptUploadSignature` must work normally
- Frontend detection of `signature.isLocal` must remain intact

---

## 6. Binary Response Handling

### 6.1 Routes That Return Binary Data

**`api/drive/download.ts`:**
```typescript
res.setHeader('Content-Type', downloaded.contentType);
res.setHeader('Content-Length', downloaded.buffer.length);
res.end(downloaded.buffer);
```

**`api/payments/receiptDev.ts`:**
```typescript
const stream = fs.createReadStream(filePath);
stream.pipe(res);
```

**Requirement:** Dispatcher must pass through Vercel ServerResponse object unchanged so binary data works.

---

## 7. Frontend API Callers

### 7.1 Analyzed Frontend Files

Checked for API calls:

```
src/components/book/MobileVerticalReader.tsx
src/components/chatbot/useChatbot.ts
src/lib/ai-generator-service.ts
src/lib/books.ts
src/lib/firebase-attempts.ts
src/lib/firebase-exams.ts
src/lib/google-drive.ts
src/lib/offline-books.ts
src/lib/payment-access.ts
src/pages/AdminAIGenerator.tsx
src/pages/AdminShortnotesStudio.tsx
src/pages/AdminPayments.tsx
src/pages/StudentPayment.tsx
src/pages/BookReader.tsx
```

### 7.2 All Expected Endpoints

✅ **All endpoints are currently accessible and must remain so:**

**AI (2):**
- `POST /api/ai/generate-batch`
- `GET /api/ai/provider-status`

**Chatbot (1):**
- `POST /api/chatbot/ask`

**Content-Access (5):**
- `POST /api/content-access/createStudentExamAttempt`
- `POST /api/content-access/getStudentBook` (or GET)
- `POST /api/content-access/getStudentBookCatalog` (or GET)
- `POST /api/content-access/getStudentExamQuestions` (or GET)
- `POST /api/content-access/submitStudentExamAttempt`

**Drive (3):**
- `POST /api/drive/validate`
- `POST /api/drive/extract-content`
- `GET /api/drive/download`

**Payments (11):**
- `POST /api/payments/createReceiptUploadSignature`
- `POST /api/payments/getMyPayment`
- `POST /api/payments/getPaymentAdminData`
- `POST /api/payments/getPaymentSettings`
- `POST /api/payments/grantLifetimePaymentAccess`
- `POST /api/payments/quotePaymentDiscount`
- `POST /api/payments/receiptDev` (local dev only, GET)
- `POST /api/payments/reviewPayment`
- `POST /api/payments/savePaymentSettings`
- `POST /api/payments/submitPayment`
- `POST /api/payments/uploadReceiptDev` (local dev only)

---

## 8. Proposed Architecture

### 8.1 New Directory Structure

```
api/
└── dispatcher.ts                    ← Single Vercel Serverless Function

src/server/
└── api-routes/
    ├── ai/
    │   ├── generate-batch.ts
    │   └── provider-status.ts
    ├── chatbot/
    │   └── ask.ts
    ├── content-access/
    │   ├── createStudentExamAttempt.ts
    │   ├── getStudentBook.ts
    │   ├── getStudentBookCatalog.ts
    │   ├── getStudentExamQuestions.ts
    │   └── submitStudentExamAttempt.ts
    ├── drive/
    │   ├── download.ts
    │   ├── extract-content.ts
    │   └── validate.ts
    ├── payments/
    │   ├── createReceiptUploadSignature.ts
    │   ├── getMyPayment.ts
    │   ├── getPaymentAdminData.ts
    │   ├── getPaymentSettings.ts
    │   ├── grantLifetimePaymentAccess.ts
    │   ├── quotePaymentDiscount.ts
    │   ├── receiptDev.ts
    │   ├── reviewPayment.ts
    │   ├── savePaymentSettings.ts
    │   ├── submitPayment.ts
    │   └── uploadReceiptDev.ts
    └── _lib/
        ├── content-access-core.ts
        ├── firebase-admin.ts
        ├── http.ts
        ├── local-store.ts
        ├── payment-discounts.ts
        ├── payment-shared.ts
        └── payments-core.ts
```

### 8.2 Vercel Rewrite Strategy

**Current `vercel.json`:**
```json
{
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/$1" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

**New `vercel.json`:**
```json
{
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/dispatcher?route=$1" }
  ],
  "cleanUrls": true
}
```

**Dispatcher logic:**
```typescript
export default async (req, res) => {
  const route = req.query.route || req.url.split('/').slice(2).join('/');
  // Look up route in registry
  // Call appropriate handler
  // Preserve response type (binary, JSON, etc)
}
```

### 8.3 Local Development: Vite Bridge Updates

**Update `src/server/ai-bridge.ts` paths:**

```typescript
// OLD:
const modPath = path.resolve(process.cwd(), 'api', `${rel}.ts`);

// NEW:
const modPath = path.resolve(process.cwd(), 'src/server/api-routes', `${rel}.ts`);
```

**Keep hardcoded handlers** for AI, chatbot, drive routes (they don't depend on route files).

---

## 9. TypeScript & Build Compatibility

### 9.1 Current Configuration

```json
"type": "module"
```

All relative imports must use `.js` extensions for NodeNext resolution.

### 9.2 TypeScript Check Command (Working)

```powershell
$apiFiles = Get-ChildItem api -Recurse -File -Filter *.ts | ForEach-Object { $_.FullName }
npx tsc --noEmit `
    --target ES2022 `
    --module NodeNext `
    --moduleResolution NodeNext `
    --skipLibCheck `
    --strict false `
    --allowJs `
    --esModuleInterop `
    --types node `
    $apiFiles
```

### 9.3 After Migration

Need to check:
- ✅ All relative imports have `.js` extensions
- ✅ Dispatcher can be bundled by Vercel
- ✅ No server-only modules imported into browser
- ✅ Firebase Admin not duplicated
- ✅ Build succeeds with one Vercel function

---

## 10. Testing Strategy

### 10.1 TypeScript Checks

After relocation, check both old and new paths:

```powershell
# Check dispatcher
npx tsc --noEmit api/dispatcher.ts [--other options]

# Check relocated routes
$routeFiles = Get-ChildItem src/server/api-routes -Recurse -File -Filter *.ts | ForEach-Object { $_.FullName }
npx tsc --noEmit [--options] $routeFiles
```

### 10.2 Build & Payment Tests

```powershell
npm run build
npx vitest run src/lib/api/payment-system.test.ts src/lib/payment-access.test.ts
```

**Expected:**
- Payment system: 13/13 ✓
- Payment access: 18/18 ✓

### 10.3 Function Count Verification

After Vercel deployment, verify:
- ✅ Exactly 1 Serverless Function (or intentionally 2-3 if split needed)
- ✅ All 22 API paths route through dispatcher
- ✅ No intermediate routes counted separately

### 10.4 Functional Tests (Manual)

- [ ] Create exam attempt (content-access)
- [ ] Submit exam (content-access)
- [ ] Read book (content-access)
- [ ] Quote payment discount (payments)
- [ ] Submit payment (payments)
- [ ] Admin: Review payment (payments)
- [ ] Chatbot: Ask question (chatbot)
- [ ] AI: Generate batch (ai)
- [ ] Drive: Validate file (drive)
- [ ] Drive: Extract content (drive)
- [ ] Drive: Download file (drive - binary)
- [ ] Local dev: Upload receipt (payments - local only)
- [ ] Local dev: Fetch receipt (payments - local only, binary)

---

## 11. Risk Assessment

### 11.1 High-Risk Areas

1. **Binary Response Handling** - Must preserve for file downloads
2. **Local Dev Receipt Upload** - Must preserve local filesystem storage
3. **createHandler Security** - Must not bypass CORS, auth, or timestamp serialization
4. **Dispatcher Route Matching** - Must reliably identify route from URL
5. **Relative Imports** - Must add `.js` extensions correctly

### 11.2 Low-Risk Areas

- Hardcoded AI handlers in bridge (they're pure functions)
- JSON response routes (simple pass-through)
- Admin permission checks (using existing email detection)

---

## 12. Summary & Recommendations

### 12.1 Go/No-Go Checklist

✅ **Go:** This architecture is feasible and preserves all functionality.

**Key factors:**
- ✅ All 22 routes can be consolidated into 1 dispatcher
- ✅ Security mechanisms can be preserved through careful relay
- ✅ Binary responses can be handled by passing Vercel ServerResponse
- ✅ Local dev bridge can be updated to point to new paths
- ✅ No breaking changes to frontend API contracts

### 12.2 Recommended Implementation Order

1. **Create dispatcher** with route registry (not yet implemented)
2. **Move all route files** to `src/server/api-routes/`
3. **Update relative imports** to use `.js` extensions
4. **Update vercel.json** rewrite rules
5. **Update src/server/ai-bridge.ts** dynamic loader path
6. **TypeScript verification**
7. **Build and test**
8. **Manual functional testing**
9. **Review all changes**
10. **Approve for deployment**

---

## 13. Next Steps

**Proceed to Stage 2: Implementation** when ready.

Recommendation: **Implement Dispatcher First** so we have a working routing system before moving files.

