import { onRequest } from "firebase-functions/v2/https";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2/options";
import { google } from "googleapis";
import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

initializeApp();
const db = getFirestore();

// 🏗 Global config
setGlobalOptions({
  region: "asia-south1",
  memory: "512MiB",
  timeoutSeconds: 120,
  secrets: ["domain-mapper-key"],
});

const PROJECT_ID = "quicklog-f7374";
const REGION = "asia-east1"; // ✅ Cloud Run domain mapping supported region
const SERVICE_NAME = "storefront-proxy";

const app = express();
app.use(cors({ origin: true }));
app.use(bodyParser.json());

// ✅ Utility: Get authorized Google client
async function getAuthClient() {
  const key = process.env["domain-mapper-key"];
  if (!key) throw new Error("Missing domain-mapper-key secret");

  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(key),
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });

  const client = await auth.getClient();
  google.options({ auth: client as any });
}

// ✅ 1️⃣ Create / Map a new custom domain
app.post("/mapCustomDomain", async (req, res) => {
  try {
    const { domain, storeId } = req.body || {};
    if (!domain || typeof domain !== "string") {
      console.warn("❌ Missing domain in body:", req.body);
      return res.status(400).json({ success: false, message: "Missing or invalid domain name" });
    }

    console.log(`🚀 Attempting to map domain: ${domain}`);

    await getAuthClient();
    const run = google.run("v1");
    const siteVerification = google.siteVerification("v1");

    // 🧠 Try getting DNS TXT verification token first
    try {
      const verifyToken = await siteVerification.webResource.getToken({
        requestBody: {
          verificationMethod: "DNS_TXT",
          site: { type: "INET_DOMAIN", identifier: domain },
        },
      });

      const txtValue = verifyToken.data.token;
      console.log("🧾 TXT verification required for domain:", domain, txtValue);

      return res.json({
        success: false,
        actionRequired: true,
        verificationRecord: {
          type: "TXT",
          name: domain,
          value: txtValue,
        },
        message: `Add this TXT record to verify your domain ownership.`,
      });
    } catch (verifyErr: any) {
      console.log("✅ Domain verification skipped or already verified:", verifyErr.message);
    }

    // 🌐 Proceed to domain mapping
    const parent = `projects/${PROJECT_ID}/locations/${REGION}`;
    const domainMapping = {
      apiVersion: "domains.cloudrun.com/v1",
      kind: "DomainMapping",
      metadata: { name: domain, namespace: PROJECT_ID },
      spec: { routeName: SERVICE_NAME, certificateMode: "AUTOMATIC" },
    };

    const response = await run.projects.locations.domainmappings.create({
      parent,
      requestBody: domainMapping as any,
    });

    console.log("✅ Domain mapping response:", response.data);

    // Save domain info to Firestore
    if (storeId) {
      await db.collection("customDomains").doc(domain).set({
        storeId,
        active: false,
        verified: false,
        createdAt: new Date(),
      });
    }

    return res.json({
      success: true,
      message: `✅ Domain mapping started for ${domain}`,
      operation: response.data?.metadata?.name || domain,
      dnsRecords: [],
    });
  } catch (err: any) {
    console.error("❌ Domain mapping error:", err.message || err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to create domain mapping",
    });
  }
});

// ✅ 2️⃣ Check domain verification and mapping status
app.get("/checkDomainStatus", async (req, res) => {
  try {
    const domain = typeof req.query["domain"] === "string" ? req.query["domain"] : null;
    if (!domain) return res.status(400).json({ success: false, message: "Missing domain" });

    await getAuthClient();
    const run = google.run("v1");
    const name = `projects/${PROJECT_ID}/locations/${REGION}/domainmappings/${domain}`;

    const response = await run.projects.locations.domainmappings.get({ name });
    const conditions = response.data?.status?.conditions || [];

    const ready = conditions.some((c: any) => c.type === "Ready" && c.status === "True");

    // 🧾 Update Firestore if ready
    if (ready) {
      await db.collection("customDomains").doc(domain).set(
        {
          verified: true,
          active: true,
          updatedAt: new Date(),
        },
        { merge: true }
      );
    }

    return res.json({
      success: true,
      domain,
      ready,
      status: conditions,
    });
  } catch (err: any) {
    console.error("❌ Status check error:", err.message || err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to check domain status",
    });
  }
});

// ✅ 3️⃣ Optional health route
app.get("/", (req, res) => {
  res.send("✅ Domain mapping function is live!");
});

export const mapCustomDomain = onRequest(app);

export const updateUserAuth = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }

  const uid = String(request.data?.uid || "").trim();
  const email = typeof request.data?.email === "string" ? request.data.email.trim().toLowerCase() : "";
  const password = typeof request.data?.password === "string" ? request.data.password.trim() : "";

  if (!uid) {
    throw new HttpsError("invalid-argument", "Missing uid.");
  }
  if (!email && !password) {
    throw new HttpsError("invalid-argument", "Provide email and/or password.");
  }
  if (password && password.length < 6) {
    throw new HttpsError("invalid-argument", "Password must be at least 6 characters.");
  }

  try {
    const updates: { email?: string; password?: string } = {};
    if (email) updates.email = email;
    if (password) updates.password = password;

    await getAuth().updateUser(uid, updates);
    return { success: true };
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code.includes("email-already-exists")) {
      throw new HttpsError("already-exists", "Email is already in use.");
    }
    if (code.includes("user-not-found")) {
      throw new HttpsError("not-found", "Auth user not found.");
    }
    throw new HttpsError("internal", err?.message || "Failed to update auth credentials.");
  }
});

// Export email service functions
export { sendInvoiceEmail, sendBulkEmail } from "./email.service";
export { geminiGenerateContent } from "./gemini";
