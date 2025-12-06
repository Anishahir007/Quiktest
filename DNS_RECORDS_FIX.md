# 🔧 DNS Records Fix Guide

## ❌ Current Issues in GoDaddy:

### Issue 1: Wrong IP Address
- **GoDaddy में**: `190.36.158.100` ❌
- **सही IP**: `199.36.158.100` ✅

### Issue 2: Wrong Store Slug
- **GoDaddy में**: `test-200.quiklog.co.` ❌
- **सही Slug**: `test-290.quiklog.co` ✅

---

## ✅ सही DNS Records (GoDaddy में Update करें):

### 1. A Record (Main Domain)
```
Type: A
Name: @ (या blank)
Data: 199.36.158.100  ← यह fix करें (190 नहीं, 199 होना चाहिए)
TTL: 1 Hour
```

**Action**: GoDaddy में existing A record को edit करें और IP को `199.36.158.100` करें

---

### 2. CNAME Record (WWW Subdomain)
```
Type: CNAME
Name: www
Data: test-290.quiklog.co  ← यह fix करें (test-200 नहीं, test-290 होना चाहिए)
TTL: 1 Hour
```

**Action**: GoDaddy में existing CNAME record को edit करें और value को `test-290.quiklog.co` करें

---

## 📝 Step-by-Step Fix Instructions:

### GoDaddy में A Record Fix करें:

1. GoDaddy DNS page पर जाएं
2. **A Record** row में **Edit** (pencil icon) click करें
3. **Data** field में:
   - ❌ Remove: `190.36.158.100`
   - ✅ Add: `199.36.158.100`
4. **Save** करें

### GoDaddy में CNAME Record Fix करें:

1. GoDaddy DNS page पर जाएं
2. **CNAME Record** row (www वाला) में **Edit** (pencil icon) click करें
3. **Data** field में:
   - ❌ Remove: `test-200.quiklog.co.`
   - ✅ Add: `test-290.quiklog.co` (बिना trailing dot)
4. **Save** करें

---

## ⏱️ After Fixing:

1. **Wait 5-30 minutes** for DNS propagation
2. Admin panel में **"Check Status"** button click करें
3. Browser में `https://logicalinfosoft.com` test करें

---

## ✅ Final Correct DNS Records:

```
A Record:
@ → 199.36.158.100

CNAME Record:
www → test-290.quiklog.co
```

---

**Note**: अगर domain अभी भी काम नहीं कर रहा, तो:
- DNS propagation के लिए 24-48 hours wait करें
- Browser cache clear करें
- Incognito mode में test करें

