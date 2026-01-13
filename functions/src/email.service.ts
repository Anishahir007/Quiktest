import { onCall } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import nodemailer from "nodemailer";

// Firebase Admin is already initialized in index.ts
const db = getFirestore();

// ==================== Send Invoice Email Function ====================
export const sendInvoiceEmail = onCall(
  {
    region: "us-central1", // Using default region to match deployed function
    timeoutSeconds: 60,
    memory: "512MiB",
  },
  async (request) => {
    try {
      const { storeId, customerEmail, subject, body, pdfBase64, fileName } = request.data;

      // Validate inputs
      if (!storeId || typeof storeId !== "string") {
        throw new Error("Missing or invalid storeId");
      }

      if (!customerEmail || typeof customerEmail !== "string") {
        throw new Error("Missing or invalid customerEmail");
      }

      if (!pdfBase64 || typeof pdfBase64 !== "string") {
        throw new Error("Missing or invalid PDF data");
      }

      // Get store email settings from Firestore
      const customisationRef = db.collection(`stores/${storeId}/settings`).doc("customisation");
      const customisationSnap = await customisationRef.get();

      if (!customisationSnap.exists) {
        throw new Error("Store customisation settings not found");
      }

      const customisationData = customisationSnap.data();
      const storeEmail = customisationData?.storeEmail || "";
      const appPassword = customisationData?.appPassword || "";

      if (!storeEmail || !appPassword) {
        throw new Error("Store email or app password not configured. Please configure in Settings > Customisation.");
      }

      // Create email transport with store's credentials
      const transport = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: storeEmail,
          pass: appPassword,
        },
      });

      // Convert base64 to buffer
      const pdfBuffer = Buffer.from(pdfBase64, "base64");

      // Get store name for email sender
      const storeRef = db.collection("stores").doc(storeId);
      const storeSnap = await storeRef.get();
      const storeName = storeSnap.exists ? (storeSnap.data()?.name || "Store") : "Store";

      // Prepare email
      const mailOptions = {
        from: `${storeName} <${storeEmail}>`,
        to: customerEmail,
        subject: subject || "Invoice",
        text: body || "",
        html: body ? body.replace(/\n/g, "<br>") : "",
        attachments: [
          {
            filename: fileName || "invoice.pdf",
            content: pdfBuffer,
            contentType: "application/pdf",
          },
        ],
        replyTo: storeEmail,
      };

      // Send email
      const info = await transport.sendMail(mailOptions);
      console.log("Email sent successfully:", info.messageId);

      return { success: true, messageId: info.messageId };
    } catch (error: any) {
      console.error("Error sending email:", error);
      throw new Error(error.message || "Failed to send email");
    }
  }
);
