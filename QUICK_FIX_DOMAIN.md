# Quick Fix: Add Domain to customDomains Collection

## 🔴 Current Issue
Domain `globalbalika.in` exists in:
- ✅ `stores/test2-609/settings/domain` (for UI)

But missing in:
- ❌ `customDomains/globalbalika.in` (required for proxy service)

## ✅ Quick Fix: Manual Entry

### Step 1: Open Firebase Console
1. Go to: https://console.firebase.google.com
2. Project: `quicklog-f7374`
3. Navigate to: **Firestore Database**

### Step 2: Create Root-Level Collection
1. Click **"Start collection"** (if `customDomains` doesn't exist)
2. Collection ID: `customDomains`
3. Click **"Next"**

### Step 3: Add Domain Document
1. Document ID: `globalbalika.in` (exact domain name)
2. Add these fields:

| Field | Type | Value |
|-------|------|-------|
| `storeId` | string | `test2-609` |
| `active` | boolean | `true` |
| `verified` | boolean | `false` |
| `createdAt` | timestamp | Current time |
| `updatedAt` | timestamp | Current time |

3. Click **"Save"**

### Step 4: Verify
After adding, the document should look like:
```json
{
  "storeId": "test2-609",
  "active": true,
  "verified": false,
  "createdAt": "2024-12-06T...",
  "updatedAt": "2024-12-06T..."
}
```

### Step 5: Test Domain
Wait 2-3 minutes, then visit:
```
https://globalbalika.in
```

Should now work! ✅

## 🔄 Alternative: Reconnect Domain

If you prefer automatic fix:
1. Go to domain settings page
2. Click **"Connect Domain"** button again
3. Function will automatically save to `customDomains` collection

## 📝 After Function Redeploy

Once you redeploy the updated function:
```bash
cd functions
npm run build
firebase deploy --only functions:mapCustomDomain
```

The function will automatically save domain to BOTH locations:
- ✅ `customDomains/{domain}` (for proxy)
- ✅ `stores/{storeId}/settings/domain` (for UI)

---

**Quick fix: Just add the document manually in Firestore!** 🚀

