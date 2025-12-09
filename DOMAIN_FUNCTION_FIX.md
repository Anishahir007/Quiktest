# Domain Function Fix - 404 Error Resolution

## 🔴 Problem
```
POST https://asia-south1-quicklog-f7374.cloudfunctions.net/mapCustomDomain 404 (Not Found)
Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

## ✅ Solution Applied

### 1. Fixed Express Route
**Before:**
```typescript
app.post("/mapCustomDomain", async (req, res) => {
```

**After:**
```typescript
app.post("/", async (req, res) => {
```

**Reason:** When using `onRequest(app)` with Express, the function name (`mapCustomDomain`) becomes the base path. So:
- Function URL: `https://.../mapCustomDomain`
- Express route `/` = `https://.../mapCustomDomain/` ✅
- Express route `/mapCustomDomain` = `https://.../mapCustomDomain/mapCustomDomain` ❌

### 2. Improved Error Handling
Added better error handling in `domain.component.ts` to:
- Check HTTP status codes
- Validate JSON responses
- Show clearer error messages

### 3. Added Health Check Route
Changed health check from GET `/` to GET `/health` to avoid conflicts.

## 🚀 Deployment Steps

### Step 1: Build the Function
```bash
cd functions
npm run build
```

### Step 2: Deploy the Function
```bash
# From functions directory
firebase deploy --only functions:mapCustomDomain

# OR deploy all functions
firebase deploy --only functions
```

### Step 3: Verify Deployment
```bash
# Check function logs
firebase functions:log --only mapCustomDomain

# Test health endpoint
curl https://asia-south1-quicklog-f7374.cloudfunctions.net/mapCustomDomain/health
```

## 📝 Changes Made

### `functions/src/index.ts`
1. ✅ Changed POST route from `/mapCustomDomain` to `/`
2. ✅ Changed GET route from `/checkDomainStatus` to `/checkStatus`
3. ✅ Changed health route from GET `/` to GET `/health`

### `src/app/store/settings/domain/domain.component.ts`
1. ✅ Added HTTP status check
2. ✅ Added content-type validation
3. ✅ Added `storeId` to request body
4. ✅ Improved error messages

## ⚠️ Important Notes

1. **Function Must Be Deployed**: The 404 error means the function is not deployed or the route is wrong. After fixing the route, you MUST redeploy.

2. **Region Mismatch**: 
   - Function region: `asia-south1` (in setGlobalOptions)
   - Cloud Run region: `asia-east1` (in REGION constant)
   - Make sure both are correct for your setup

3. **Secrets**: Make sure `domain-mapper-key` secret is set:
   ```bash
   firebase functions:secrets:set domain-mapper-key
   ```

## 🧪 Testing After Deployment

1. **Test Health Endpoint:**
   ```bash
   curl https://asia-south1-quicklog-f7374.cloudfunctions.net/mapCustomDomain/health
   ```

2. **Test Domain Mapping:**
   ```bash
   curl -X POST https://asia-south1-quicklog-f7374.cloudfunctions.net/mapCustomDomain \
     -H "Content-Type: application/json" \
     -d '{"domain":"test.example.com","storeId":"test-store"}'
   ```

## 🔍 Troubleshooting

### If still getting 404:
1. Check function is deployed: `firebase functions:list`
2. Check function URL matches exactly
3. Check region is correct: `asia-south1`

### If getting 500 error:
1. Check function logs: `firebase functions:log`
2. Verify secrets are set: `firebase functions:secrets:access domain-mapper-key`
3. Check Google Cloud permissions

### If getting CORS error:
- CORS is already enabled in the Express app with `cors({ origin: true })`

---

**After deploying, the function should work correctly!** ✅

