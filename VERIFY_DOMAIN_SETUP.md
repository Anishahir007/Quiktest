# Verify Domain Setup - Step by Step

## ✅ Service Status
Your `storefront-proxy` service is deployed and running! ✅
- Service: `storefront-proxy`
- Region: `asia-east1`
- URL: `https://storefront-proxy-744606274496.asia-east1.run.app`

## 🔍 Next: Check Firestore

### Step 1: Open Firebase Console
1. Go to: https://console.firebase.google.com
2. Select project: `quicklog-f7374`
3. Navigate to: **Firestore Database**

### Step 2: Check `customDomains` Collection
Look for collection: `customDomains`

**Document to check:**
- Document ID: `globalbalika.in`

**Required Fields:**
```json
{
  "storeId": "test2-609",  // Your store ID (from URL: /stores/test2-609)
  "active": true,           // MUST be true
  "verified": false,        // Can be false initially
  "createdAt": "timestamp"
}
```

### Step 3: If Document Doesn't Exist
The function should create it automatically, but if it doesn't exist:

**Option A: Reconnect Domain**
1. Go to your domain settings page
2. Click "Connect Domain" button again
3. Function will save domain to Firestore

**Option B: Manual Entry**
Create document manually in Firestore:
- Collection: `customDomains`
- Document ID: `globalbalika.in`
- Fields:
  - `storeId`: `test2-609` (string)
  - `active`: `true` (boolean)
  - `verified`: `false` (boolean)
  - `createdAt`: Current timestamp

### Step 4: Verify Domain Mapping
Check Google Cloud Console:
1. Go to: https://console.cloud.google.com
2. Navigate to: **Cloud Run** > **Domain Mappings**
3. Look for: `globalbalika.in`
4. Should point to: `storefront-proxy` service

## 🧪 Test the Setup

### Test 1: Check Proxy Service
```bash
curl https://storefront-proxy-744606274496.asia-east1.run.app
```

### Test 2: Check Domain (after DNS propagation)
```bash
curl -H "Host: globalbalika.in" https://storefront-proxy-744606274496.asia-east1.run.app
```

### Test 3: Visit Domain
Wait 5-10 minutes for DNS propagation, then visit:
```
https://globalbalika.in
```

## 🔧 Troubleshooting

### Issue: Domain still shows "Site Not Found"
**Check:**
1. ✅ Firestore has document `globalbalika.in`
2. ✅ Document has `active: true`
3. ✅ Document has correct `storeId`
4. ✅ Domain mapping exists in Cloud Run
5. ✅ DNS records are correct (CNAME or A record)

### Issue: "Domain not registered" error
**Fix:** Domain not in Firestore or `active: false`
- Add domain to Firestore (see Step 3)
- Set `active: true`

### Issue: Wrong store content showing
**Fix:** Wrong `storeId` in Firestore
- Update `storeId` field in Firestore document

## 📝 Quick Checklist

- [ ] `storefront-proxy` service is deployed ✅ (Already done)
- [ ] Firestore collection `customDomains` exists
- [ ] Document `globalbalika.in` exists in Firestore
- [ ] Document has `active: true`
- [ ] Document has correct `storeId: "test2-609"`
- [ ] Domain mapping exists in Cloud Run
- [ ] DNS records are configured (CNAME or A record)
- [ ] Function is redeployed with latest code

---

**Most likely issue:** Domain not in Firestore or `active: false`

**Quick fix:** Reconnect domain from settings page OR manually add to Firestore

