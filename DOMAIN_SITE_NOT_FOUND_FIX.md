# Domain "Site Not Found" Error Fix

## 🔴 Problem
Domain shows "Connected" ✅ but visiting the domain shows Firebase "Site Not Found" error.

## 🔍 Root Cause
The domain is successfully mapped to Cloud Run service `storefront-proxy`, but:
1. **Cloud Run service might not be deployed** OR
2. **Domain not registered in Firestore** `customDomains` collection OR
3. **Service exists but not serving content properly**

## ✅ Solution Steps

### Step 1: Verify Domain is in Firestore
The `storefront-proxy` service looks up domains in Firestore collection `customDomains`.

Check if your domain exists:
```javascript
// In Firebase Console > Firestore
Collection: customDomains
Document ID: globalbalika.in
Fields:
  - storeId: "test2-609" (or your store ID)
  - active: true
  - verified: false
  - createdAt: timestamp
```

### Step 2: Deploy/Verify Cloud Run Service
The domain maps to service: `storefront-proxy`

**Option A: If service doesn't exist, deploy it:**

1. Navigate to `quiklog-preview/storefront-proxy/`
2. Create `Dockerfile`:
```dockerfile
FROM node:18
WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
EXPOSE 8080
CMD ["node", "index.js"]
```

3. Deploy to Cloud Run:
```bash
gcloud run deploy storefront-proxy \
  --source . \
  --region asia-east1 \
  --platform managed \
  --allow-unauthenticated
```

**Option B: If service exists, check it's running:**
```bash
gcloud run services list --region asia-east1
gcloud run services describe storefront-proxy --region asia-east1
```

### Step 3: Update Function to Save Domain Properly
✅ Already fixed in `functions/src/index.ts`:
- Now saves domain to Firestore with `active: true`
- Includes `storeId` if provided
- Uses `merge: true` to avoid overwriting

### Step 4: Redeploy Function
```bash
cd functions
npm run build
firebase deploy --only functions:mapCustomDomain
```

### Step 5: Verify Domain Mapping
1. Go to Google Cloud Console
2. Navigate to: Cloud Run > Domain Mappings
3. Check if `globalbalika.in` is listed
4. Verify it points to `storefront-proxy` service

### Step 6: Test Domain
After all steps:
1. Wait 5-10 minutes for DNS propagation
2. Visit: `https://globalbalika.in`
3. Should show your storefront (not "Site Not Found")

## 🔧 Quick Fix: Manual Firestore Entry

If you need to manually add the domain to Firestore:

```javascript
// In Firebase Console > Firestore
Collection: customDomains
Document ID: globalbalika.in

Fields:
{
  "storeId": "test2-609",  // Your actual store ID
  "active": true,
  "verified": true,
  "createdAt": "2024-01-XX...",
  "updatedAt": "2024-01-XX..."
}
```

## 📝 Important Notes

1. **Service Name**: Must be exactly `storefront-proxy` (as defined in function)
2. **Region**: Must be `asia-east1` (Cloud Run domain mapping supported region)
3. **Firestore Collection**: Must be `customDomains` (as expected by proxy service)
4. **Active Flag**: Must be `true` for proxy to serve content

## 🚨 Common Issues

### Issue 1: Service Not Found
**Error**: Cloud Run service `storefront-proxy` doesn't exist
**Fix**: Deploy the service (see Step 2)

### Issue 2: Domain Not in Firestore
**Error**: Proxy can't find domain in `customDomains` collection
**Fix**: Add domain manually or reconnect domain (function will save it)

### Issue 3: Active = false
**Error**: Domain exists but `active: false`
**Fix**: Update Firestore document to set `active: true`

### Issue 4: Wrong Store ID
**Error**: Domain points to wrong store
**Fix**: Update `storeId` in Firestore `customDomains` document

## ✅ Verification Checklist

- [ ] Domain mapping exists in Cloud Run Domain Mappings
- [ ] `storefront-proxy` service is deployed and running
- [ ] Domain exists in Firestore `customDomains` collection
- [ ] Firestore document has `active: true`
- [ ] Firestore document has correct `storeId`
- [ ] Function is redeployed with latest code
- [ ] DNS records are properly configured (CNAME or A record)

---

**After completing these steps, the domain should work correctly!** 🎉

