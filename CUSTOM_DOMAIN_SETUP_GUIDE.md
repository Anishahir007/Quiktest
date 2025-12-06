# 🌐 Custom Domain Connection Guide (Hindi/English)

## 📋 Overview
यह guide आपको बताएगी कि अपने store के लिए custom domain कैसे connect करें।

---

## 🎯 Step 1: Admin Panel में Domain Settings खोलें

1. **Admin Panel** में login करें
2. **Settings** → **Domain** पर जाएं
3. आपको दो options दिखेंगे:
   - **Default Subdomain**: `https://quiklog.co/your-store-slug` (automatically available)
   - **Custom Domain**: अपना custom domain connect करें

---

## 🔧 Step 2: Custom Domain Add करें

### 2.1 Domain Input
1. **"Custom Domain"** field में अपना domain enter करें
   - Example: `mystore.com` या `shop.mystore.com`
   - ❌ **Don't add** `http://` या `https://` - सिर्फ domain name
   - ✅ **Correct**: `mystore.com`
   - ❌ **Wrong**: `https://mystore.com`

### 2.2 Connect Domain Button Click करें
- **"Connect Domain"** button पर click करें
- System automatically DNS records generate करेगा

---

## 🔗 Step 3: DNS Records Configure करें

### 3.1 DNS Records जो Add करने होंगे:

#### **Option A: A Record (Recommended)**
```
Type: A
Name: @ (या blank)
Value: 199.36.158.100
TTL: 3600 (या default)
```

#### **Option B: CNAME Record**
```
Type: CNAME
Name: @ (या blank)
Value: your-store-slug.quiklog.co
TTL: 3600
```

#### **WWW Subdomain के लिए (Optional):**
```
Type: CNAME
Name: www
Value: your-store-slug.quiklog.co
TTL: 3600
```

---

## 🌍 Step 4: Domain Provider में DNS Settings Update करें

### Popular Domain Providers के लिए Instructions:

#### **🔷 GoDaddy:**
1. GoDaddy account में login करें
2. **My Products** → **DNS** पर जाएं
3. **Records** section में:
   - **A Record** add करें: `@` → `199.36.158.100`
   - **CNAME** add करें: `www` → `your-store-slug.quiklog.co`
4. **Save** करें

#### **🔷 Namecheap:**
1. Namecheap account में login करें
2. **Domain List** → अपना domain select करें
3. **Advanced DNS** tab पर जाएं
4. **Host Records** में:
   - **A Record**: `@` → `199.36.158.100`
   - **CNAME Record**: `www` → `your-store-slug.quiklog.co`
5. **Save All Changes** करें

#### **🔷 Cloudflare:**
1. Cloudflare dashboard में login करें
2. अपना domain select करें
3. **DNS** → **Records** पर जाएं
4. **Add record**:
   - **Type**: A
   - **Name**: `@`
   - **IPv4 address**: `199.36.158.100`
   - **Proxy status**: DNS only (gray cloud)
5. **Save** करें

#### **🔷 Google Domains:**
1. Google Domains में login करें
2. अपना domain select करें
3. **DNS** section में:
   - **Custom resource records** में:
     - **A Record**: `@` → `199.36.158.100`
     - **CNAME**: `www` → `your-store-slug.quiklog.co`
4. **Save** करें

---

## ⏱️ Step 5: DNS Propagation Wait करें

1. DNS changes **5-30 minutes** में propagate होते हैं
2. कभी-कभी **24-48 hours** भी लग सकते हैं
3. **"Check Status"** button से verify करें

---

## ✅ Step 6: Domain Verification

### 6.1 Admin Panel में Check करें:
1. **Settings** → **Domain** पर वापस जाएं
2. **"Check Status"** button click करें
3. Status check होगा:
   - ✅ **Connected**: Domain successfully connected
   - ⏳ **Verifying**: Still checking...
   - ❌ **Error**: DNS not configured yet

### 6.2 Browser में Test करें:
1. अपना custom domain browser में open करें
2. Example: `https://mystore.com`
3. अगर storefront load होता है, तो ✅ **Success!**

---

## 🔍 Troubleshooting

### ❌ Problem: Domain not connecting

**Solutions:**
1. ✅ DNS records correctly add किए गए हैं या नहीं check करें
2. ✅ TTL value कम करें (300 seconds) for faster propagation
3. ✅ DNS propagation tool use करें: `https://www.whatsmydns.net`
4. ✅ Domain provider में **24-48 hours** wait करें

### ❌ Problem: SSL Certificate Error

**Solutions:**
1. ✅ Firebase Hosting automatically SSL provide करता है
2. ✅ DNS properly configured होने के बाद SSL activate होगा
3. ✅ **24-48 hours** wait करें for SSL activation

### ❌ Problem: "Domain not reachable"

**Solutions:**
1. ✅ DNS records verify करें
2. ✅ Domain provider में changes save किए गए हैं या नहीं check करें
3. ✅ Browser cache clear करें
4. ✅ Incognito/Private mode में test करें

---

## 📱 Technical Details

### How It Works:

1. **Admin Panel** में domain add करने पर:
   - Cloud Function call होती है: `mapCustomDomain`
   - DNS records generate होते हैं
   - Firestore में domain settings save होते हैं

2. **DNS Configuration:**
   - A Record: Domain को Firebase Hosting IP पर point करता है
   - CNAME: WWW subdomain को store subdomain पर point करता है

3. **Firebase Hosting:**
   - Automatically SSL certificate provide करता है
   - Domain mapping handle करता है

### Firestore Structure:
```
stores/{storeId}/settings/domain
{
  customDomain: "mystore.com",
  subdomain: "your-store-slug",
  verified: true,
  mappedAt: Timestamp,
  status: "connected",
  dnsRecords: [...]
}
```

---

## 🎯 Quick Checklist

- [ ] Domain name admin panel में add किया
- [ ] "Connect Domain" button click किया
- [ ] DNS records note किए
- [ ] Domain provider में A Record add किया
- [ ] (Optional) WWW CNAME add किया
- [ ] DNS changes save किए
- [ ] 5-30 minutes wait किया
- [ ] "Check Status" button से verify किया
- [ ] Browser में domain test किया
- [ ] SSL certificate active हो गया

---

## 📞 Support

अगर आपको कोई problem आ रही है:
1. DNS records double-check करें
2. Domain provider support से contact करें
3. Firebase Console में domain status check करें

---

## 🔐 Security Notes

- ✅ Always use **HTTPS** (Firebase automatically provides SSL)
- ✅ Domain verification के बाद ही production में use करें
- ✅ DNS records correctly configure करें to avoid security issues

---

**Last Updated**: 2024
**Version**: 1.0

