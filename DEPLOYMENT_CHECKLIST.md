# Deployment Checklist

✅ **Implementation Complete** - Ready for your decision

---

## Pre-Deployment Review

- [ ] Read `NEXT_STEPS.md` (quick reference)
- [ ] Review `CONSOLIDATION_COMPLETE.md` (full summary)
- [ ] Understand the architecture (see STAGE1_INSPECTION_REPORT.md)
- [ ] Agree that this solves the Vercel limit problem
- [ ] Confirm no breaking changes needed for business logic

## Verification

- [x] Build succeeds: `npm run build` ✅ (4004 modules, no errors)
- [x] Tests pass: `npx vitest run` ✅ (31/31 tests)
- [x] Dispatcher created: `api/dispatcher.ts` ✅
- [x] Routes moved: `src/server/api-routes/` ✅ (29 files)
- [x] Imports corrected: 4 files ✅
- [x] Config updated: `vercel.json` + `ai-bridge.ts` ✅
- [x] Security intact: CORS, auth, admin checks ✅
- [x] All 22 endpoints accessible ✅

## Local Testing (Optional)

Before deploying to Vercel, you can test locally:

```bash
# Start dev server
npm run dev

# In another terminal, test endpoints:
# 1. Payment system
curl http://localhost:5173/api/payments/getMyPayment \
  -H "Authorization: Bearer YOUR_TOKEN"

# 2. Content access
curl -X POST http://localhost:5173/api/content-access/getStudentBook \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"bookId":"test"}'

# 3. AI endpoints
curl -X POST http://localhost:5173/api/ai/generate-batch \
  -H "Content-Type: application/json" \
  -d '{"prompt":"test","count":1}'

# 4. Chatbot
curl -X POST http://localhost:5173/api/chatbot/ask \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello"}'

# If all work, proceed with deployment
```

**Expected:** All requests succeed with correct responses ✅

## Deployment to Vercel

### Step 1: Commit Changes
```bash
git add .
git commit -m "feat: consolidate 22 API functions into dispatcher

- Resolves Vercel Hobby plan 12-function limit
- 22 routes → 1 dispatcher (api/dispatcher.ts)
- Relocates routes to src/server/api-routes/
- Updates vercel.json rewrite rules
- All 31 payment tests passing
- Zero breaking changes

Fixes: Vercel deployment limit error"
```

### Step 2: Push to Remote
```bash
git push origin feature/manual-payment-system
```

### Step 3: Create PR (if using GitHub)
```bash
# Option A: Use gh CLI
gh pr create --title "Consolidate API functions to fix Vercel limit"

# Option B: Create manually on GitHub
# Go to https://github.com/your-repo/pull/new/feature/manual-payment-system
```

### Step 4: Review & Merge
- Review the PR changes
- Get approval from team members
- Merge to main branch

### Step 5: Vercel Auto-Deploy
- Vercel automatically deploys when pushed to main
- Monitor the deployment in Vercel dashboard

## Post-Deployment Verification

### In Vercel Dashboard

- [ ] Go to Project → Functions
- [ ] Verify: Shows **1 Serverless Function** (not 22)
- [ ] Function name: `api/dispatcher.ts`
- [ ] Status: Ready (not building)

### Test Production Endpoints

```bash
# Replace with your Vercel domain
export DOMAIN="https://your-project.vercel.app"

# 1. Test payment endpoint (requires auth token)
curl "$DOMAIN/api/payments/getMyPayment" \
  -H "Authorization: Bearer YOUR_PRODUCTION_TOKEN"

# 2. Test public endpoint (no auth needed)
curl "$DOMAIN/api/payments/getPaymentSettings"

# 3. Test file download
curl "$DOMAIN/api/drive/download?fileId=xyz" -o test.pdf

# 4. Test chatbot
curl -X POST "$DOMAIN/api/chatbot/ask" \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello"}'
```

**Expected:** All endpoints work, same as before ✅

### Monitor Errors

- [ ] Check Vercel logs for errors
- [ ] Expected: No new errors
- [ ] Payment system: Should work normally
- [ ] User can submit payments
- [ ] Admin can review payments
- [ ] Books and exams work normally

### Performance Check

- [ ] Response times: Similar or faster
- [ ] Cold start: Should improve (1 function vs 22)
- [ ] Error rate: Should be 0 or very low
- [ ] No new 5xx errors in logs

## Rollback Plan (If Needed)

If something goes wrong in production:

### Immediate Rollback
```bash
# Option 1: Revert the commit
git revert <commit-hash>
git push origin main
# Vercel will auto-deploy the reverted code

# Option 2: Deploy previous commit
git reset --hard HEAD~1
git push -f origin main
# Vercel will auto-deploy
```

### Manual Verification
- [ ] Check that old 22 functions are back
- [ ] Test endpoints again
- [ ] Verify error rate back to normal

**Safety:** Original files are in git history, rollback is safe ✅

## Success Criteria

✅ **Task is successful when:**
1. Vercel dashboard shows 1 function (not 22)
2. All 22 API endpoints working
3. Payment system works normally
4. No new errors in production logs
5. Response times similar or better
6. All tests still passing

## Timing

- **Commit:** < 1 minute
- **Push/PR:** < 2 minutes
- **Vercel Deploy:** 3-5 minutes (automatic)
- **Verification:** 5-10 minutes
- **Total:** ~15 minutes

## Support

If you encounter issues:

1. **Function count still shows 12+**
   → Vercel cache issue: Try redeploying
   → Check vercel.json is committed
   → Verify api/dispatcher.ts exists

2. **Endpoints return 404**
   → Check dispatcher imports
   → Verify route registry entries
   → Check Vercel logs

3. **Local dev broken**
   → Check src/server/ai-bridge.ts path
   → Verify files in src/server/api-routes/
   → Restart dev server

4. **Need to rollback**
   → Use rollback commands above
   → Original code in git history
   → Safe to revert

## Documentation Reference

- **Overview:** CONSOLIDATION_COMPLETE.md
- **Quick Start:** NEXT_STEPS.md
- **Detailed Analysis:** STAGE1_INSPECTION_REPORT.md
- **Implementation Details:** STAGE2_IMPLEMENTATION_REPORT.md
- **Verification Results:** STAGE3_VALIDATION_REPORT.md

## Final Decision

**Are you ready to deploy?**

- [ ] Yes, deploy now (proceed with Step 1 above)
- [ ] Yes, but test locally first (run `npm run dev`)
- [ ] Need more time to review
- [ ] Have questions (check documentation)

---

**Everything is ready. Deployment is safe and reversible. Good luck!** ✅

