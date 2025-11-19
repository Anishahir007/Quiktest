const { onRequest } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');

admin.initializeApp();

// Set global options for all functions
setGlobalOptions({
  region: 'asia-south1',
  maxInstances: 20,
  timeoutSeconds: 120,
  memory: '512MiB'
});

/**
 * Map Custom Domain Function
 * Maps a custom domain to a Firebase Hosting site
 * This function handles domain mapping and DNS record generation
 */
exports.mapCustomDomain = onRequest(async (req, res) => {
  // Enable CORS
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, message: 'Method not allowed' });
    return;
  }

  try {
    const { domain, storeId, subdomain } = req.body;

    if (!domain) {
      res.status(400).json({
        success: false,
        message: 'Domain is required'
      });
      return;
    }

    // Clean domain
    const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');

    // Validate domain format
    const domainRegex = /^([a-z0-9]+(-[a-z0-9]+)*\.)+[a-z]{2,}$/;
    if (!domainRegex.test(cleanDomain)) {
      res.status(400).json({
        success: false,
        message: 'Invalid domain format'
      });
      return;
    }

    // Generate DNS records for domain mapping
    // For Firebase Hosting, you typically need to:
    // 1. Add domain in Firebase Console
    // 2. Configure DNS records as shown below
    const dnsRecords = [
      {
        type: 'A',
        name: cleanDomain,
        value: '199.36.158.100',
        ttl: 3600,
        description: 'Point your domain to Firebase Hosting IP'
      },
      {
        type: 'CNAME',
        name: `www.${cleanDomain}`,
        value: `${subdomain || 'default'}.quiklog.co`,
        ttl: 3600,
        description: 'WWW subdomain CNAME record'
      }
    ];

    // Optional: Save domain mapping to Firestore
    if (storeId) {
      try {
        const db = admin.firestore();
        await db.collection('stores').doc(storeId).collection('settings').doc('domain').set({
          customDomain: cleanDomain,
          subdomain: subdomain || '',
          mappedAt: admin.firestore.FieldValue.serverTimestamp(),
          status: 'pending',
          dnsRecords: dnsRecords
        }, { merge: true });
      } catch (firestoreError) {
        console.warn('Firestore save warning:', firestoreError);
        // Continue even if Firestore save fails
      }
    }

    // Return success with DNS records
    res.status(200).json({
      success: true,
      message: `Domain ${cleanDomain} mapping initiated successfully. Please configure DNS records in your domain provider.`,
      domain: cleanDomain,
      dnsRecords: dnsRecords.map(record => ({
        type: record.type,
        name: record.name,
        rrdata: record.value,
        description: record.description
      })),
      instructions: [
        `1. Go to your domain provider's DNS settings`,
        `2. Add an A record: ${cleanDomain} → 199.36.158.100`,
        `3. (Optional) Add CNAME: www.${cleanDomain} → ${subdomain || 'default'}.quiklog.co`,
        `4. Wait for DNS propagation (usually 5-30 minutes)`,
        `5. Verify domain in Firebase Console`
      ]
    });

  } catch (error) {
    console.error('Error mapping domain:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to map domain: ' + error.message
    });
  }
});

