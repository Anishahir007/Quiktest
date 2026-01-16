import { onCall } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import nodemailer from "nodemailer";

// Firebase Admin is already initialized in index.ts
// Lazy load Firestore to avoid initialization timeout
let db: ReturnType<typeof getFirestore> | null = null;
function getDb() {
  if (!db) {
    db = getFirestore();
  }
  return db;
}

// ==================== Send Invoice Email Function ====================
export const sendInvoiceEmail = onCall(
  {
    region: "us-central1", // Using default region to match deployed function
    timeoutSeconds: 60,
    memory: "512MiB",
  },
  async (request) => {
    try {
      console.log("📧 Email function called with data:", {
        storeId: request.data?.storeId,
        customerEmail: request.data?.customerEmail,
        hasSubject: !!request.data?.subject,
        hasBody: !!request.data?.body,
        hasPdf: !!request.data?.pdfBase64
      });

      const { storeId, customerEmail, subject, body, pdfBase64, fileName } = request.data || {};

      // Validate required inputs
      if (!storeId || typeof storeId !== "string") {
        console.error("❌ Missing or invalid storeId:", storeId);
        throw new Error("Missing or invalid storeId");
      }

      if (!customerEmail || typeof customerEmail !== "string") {
        console.error("❌ Missing or invalid customerEmail:", customerEmail);
        throw new Error("Missing or invalid customerEmail");
      }

      // PDF is optional (for welcome emails, abandoned cart emails, etc.)
      const hasPdf = pdfBase64 && typeof pdfBase64 === "string" && pdfBase64.length > 0;

      // Get store email settings from Firestore
      const customisationRef = getDb().collection(`stores/${storeId}/settings`).doc("customisation");
      const customisationSnap = await customisationRef.get();

      if (!customisationSnap.exists) {
        console.error(`❌ Store customisation settings not found for storeId: ${storeId}`);
        throw new Error("Store customisation settings not found");
      }

      const customisationData = customisationSnap.data();
      const storeEmail = customisationData?.storeEmail || "";
      const appPassword = customisationData?.appPassword || "";

      if (!storeEmail || !appPassword) {
        console.error(`❌ Store email or app password not configured for storeId: ${storeId}`, {
          hasStoreEmail: !!storeEmail,
          hasAppPassword: !!appPassword
        });
        throw new Error("Store email or app password not configured. Please configure in Settings > Customisation.");
      }

      console.log(`✅ Email settings found for store: ${storeId}, sending to: ${customerEmail}`);

      // Create email transport with store's credentials
      const transport = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: storeEmail,
          pass: appPassword,
        },
      });

      // Get store name for email sender
      const storeRef = getDb().collection("stores").doc(storeId);
      const storeSnap = await storeRef.get();
      const storeName = storeSnap.exists ? (storeSnap.data()?.name || "Store") : "Store";

      // Prepare email
      const mailOptions: any = {
        from: `${storeName} <${storeEmail}>`,
        to: customerEmail,
        subject: subject || "Email from Store",
        text: body || "",
        html: body ? body.replace(/\n/g, "<br>") : "",
        replyTo: storeEmail,
      };

      // Add PDF attachment only if provided
      if (hasPdf) {
        const pdfBuffer = Buffer.from(pdfBase64, "base64");
        mailOptions.attachments = [
          {
            filename: fileName || "invoice.pdf",
            content: pdfBuffer,
            contentType: "application/pdf",
          },
        ];
      }

      // Send email
      console.log("📤 Attempting to send email...");
      const info = await transport.sendMail(mailOptions);
      console.log("✅ Email sent successfully:", info.messageId);

      return { success: true, messageId: info.messageId };
    } catch (error: any) {
      console.error("❌ Error sending email:", {
        message: error.message,
        code: error.code,
        stack: error.stack,
        data: request.data
      });
      
      // Return a more user-friendly error message
      const errorMessage = error.message || "Failed to send email";
      throw new Error(errorMessage);
    }
  }
);
