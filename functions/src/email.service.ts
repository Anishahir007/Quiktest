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

// ==================== Send Bulk Email Function ====================
export const sendBulkEmail = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 300, // 5 minutes for bulk emails
    memory: "1GiB",
  },
  async (request) => {
    try {
      console.log("📧 Bulk email function called with data:", {
        storeId: request.data?.storeId,
        recipients: request.data?.recipients?.length,
        hasSubject: !!request.data?.subject,
        hasBody: !!request.data?.body
      });

      const { storeId, recipients, subject, body, storeName, campaignType, products, discount } = request.data || {};

      // Validate required inputs
      if (!storeId || typeof storeId !== "string") {
        console.error("❌ Missing or invalid storeId:", storeId);
        throw new Error("Missing or invalid storeId");
      }

      if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
        console.error("❌ Missing or invalid recipients:", recipients);
        throw new Error("Missing or invalid recipients array");
      }

      if (!subject || !body) {
        throw new Error("Missing subject or body");
      }
      
      console.log('📧 Campaign type:', campaignType, 'Products:', products?.length, 'Has discount:', !!discount);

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
        console.error(`❌ Store email or app password not configured for storeId: ${storeId}`);
        throw new Error("Store email or app password not configured. Please configure in Settings > Customisation.");
      }

      console.log(`✅ Email settings found for store: ${storeId}, sending to: ${recipients.length} recipients`);
      
      // Get store details (brandName, companyName)
      const storeQuery = await getDb().collection("stores").where("slug", "==", storeId).limit(1).get();
      let actualStoreName = storeName || "Your Store";
      
      if (!storeQuery.empty) {
        const storeData = storeQuery.docs[0].data();
        actualStoreName = storeData?.brandName || storeData?.companyName || storeData?.name || storeName || "Your Store";
        console.log(`📧 Store brand name from Firestore: ${actualStoreName}`);
      }

      // Create email transport with store's credentials
      const transport = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: storeEmail,
          pass: appPassword,
        },
      });

      // Send emails to all recipients
      const results = [];
      let successCount = 0;
      let failCount = 0;

      for (const recipient of recipients) {
        try {
          // Generate HTML email with full details
          const htmlBody = generateEmailHTML({
            recipientName: recipient.name,
            storeName: actualStoreName,
            message: body,
            campaignType,
            products,
            discount
          });
          
          const mailOptions = {
            from: `${actualStoreName} <${storeEmail}>`,
            to: recipient.email,
            subject: subject,
            text: body,
            html: htmlBody,
            replyTo: storeEmail,
          };

          const info = await transport.sendMail(mailOptions);
          console.log(`✅ Email sent to ${recipient.email}:`, info.messageId);
          successCount++;
          results.push({ email: recipient.email, success: true, messageId: info.messageId });
        } catch (error: any) {
          console.error(`❌ Failed to send to ${recipient.email}:`, error.message);
          failCount++;
          results.push({ email: recipient.email, success: false, error: error.message });
        }
      }

      console.log(`📊 Bulk email results: ${successCount} sent, ${failCount} failed`);

      return {
        success: true,
        sent: successCount,
        failed: failCount,
        results: results
      };
    } catch (error: any) {
      console.error("❌ Error in bulk email function:", {
        message: error.message,
        code: error.code,
        stack: error.stack
      });
      
      throw new Error(error.message || "Failed to send bulk emails");
    }
  }
);

// ==================== Email HTML Template Generator ====================
function generateEmailHTML(data: {
  recipientName: string;
  storeName: string;
  message: string;
  campaignType?: string;
  products?: Array<{ name: string; price: number; image?: string }>;
  discount?: { code: string; value: number; type: string; validUntil?: string } | null;
}): string {
  const { recipientName, storeName, message, campaignType, products, discount } = data;

  // Build products HTML with improved design
  let productsHTML = '';
  if (products && products.length > 0) {
    productsHTML = `
      <div style="margin: 35px 0;">
        <h2 style="color: #1f2937; font-size: 22px; margin: 0 0 25px 0; font-weight: 700; text-align: center;">
          ${campaignType === 'new_product' ? '🎉 New Arrivals' : '✨ Featured Products'}
        </h2>
        <table cellpadding="0" cellspacing="0" border="0" width="100%">
          ${products.map(product => `
            <tr>
              <td style="padding-bottom: 20px;">
                <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background: linear-gradient(135deg, #f8f9fa 0%, #ffffff 100%); border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08);">
                  <tr>
                    ${product.image ? `
                      <td style="width: 120px; padding: 20px;">
                        <img src="${product.image}" alt="${product.name}" style="width: 100px; height: 100px; object-fit: cover; border-radius: 10px; display: block; border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.1);">
                      </td>
                    ` : ''}
                    <td style="padding: 20px; vertical-align: middle;">
                      <h3 style="margin: 0 0 8px 0; color: #1f2937; font-size: 18px; font-weight: 600; line-height: 1.4;">${product.name}</h3>
                      <p style="margin: 0; color: #4f46e5; font-size: 24px; font-weight: 700;">₹${product.price.toFixed(2)}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          `).join('')}
        </table>
      </div>
    `;
  }

  // Build discount HTML with stunning design
  let discountHTML = '';
  if (discount && discount.code) {
    const discountText = discount.type === 'percentage' 
      ? `${discount.value}% OFF` 
      : `₹${discount.value} OFF`;
    
    const validUntilText = discount.validUntil 
      ? `<p style="margin: 15px 0 0 0; color: rgba(255,255,255,0.95); font-size: 14px; font-weight: 500;">⏰ Valid until: ${new Date(discount.validUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>`
      : '';

    discountHTML = `
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin: 40px 0;">
        <tr>
          <td style="padding: 35px 30px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 16px; text-align: center; box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);">
            <h2 style="color: white; font-size: 26px; margin: 0 0 20px 0; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.1);">🎁 Special Discount for You!</h2>
            <table cellpadding="0" cellspacing="0" border="0" style="margin: 20px auto; background: white; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.15);">
              <tr>
                <td style="padding: 20px 40px;">
                  <p style="margin: 0 0 8px 0; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 2px; font-weight: 600;">Use Coupon Code</p>
                  <p style="margin: 0; color: #4f46e5; font-size: 32px; font-weight: 800; letter-spacing: 3px; font-family: 'Courier New', monospace;">${discount.code}</p>
                </td>
              </tr>
            </table>
            <div style="margin: 25px 0 0 0; padding: 15px 25px; background: rgba(255,255,255,0.2); border-radius: 50px; display: inline-block; backdrop-filter: blur(10px);">
              <p style="margin: 0; color: white; font-size: 22px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.1);">Get ${discountText}</p>
            </div>
            ${validUntilText}
          </td>
        </tr>
      </table>
    `;
  }

  // Build complete email HTML with professional design
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${storeName}</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background: linear-gradient(to bottom, #f3f4f6 0%, #e5e7eb 100%);">
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background: linear-gradient(to bottom, #f3f4f6 0%, #e5e7eb 100%); padding: 40px 20px;">
        <tr>
          <td align="center">
            <table cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.15);">
              <!-- Header -->
              <tr>
                <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 50px 40px; text-align: center;">
                  <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 800; text-shadow: 0 2px 10px rgba(0,0,0,0.2); letter-spacing: 1px;">${storeName}</h1>
                  <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0; font-size: 14px; letter-spacing: 2px; text-transform: uppercase;">Premium Quality Products</p>
                </td>
              </tr>

              <!-- Content -->
              <tr>
                <td style="padding: 45px 40px;">
                  <!-- Greeting -->
                  <p style="color: #1f2937; font-size: 18px; line-height: 1.6; margin: 0 0 25px 0; font-weight: 600;">
                    Hi <span style="color: #4f46e5;">${recipientName}</span> 👋
                  </p>

                  <!-- Message -->
                  <div style="color: #4b5563; font-size: 16px; line-height: 1.8; margin: 25px 0; padding: 20px; background: #f9fafb; border-left: 4px solid #4f46e5; border-radius: 8px;">
                    ${message.replace(/\n/g, '<br>')}
                  </div>

                  <!-- Products Section -->
                  ${productsHTML}

                  <!-- Discount Section -->
                  ${discountHTML}

                  <!-- CTA Button -->
                  ${discount || products?.length ? `
                    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin: 45px 0;">
                      <tr>
                        <td align="center">
                          <a href="https://yourstore.com" style="display: inline-block; background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%); color: white; padding: 18px 50px; text-decoration: none; border-radius: 50px; font-weight: 700; font-size: 17px; box-shadow: 0 10px 25px rgba(79, 70, 229, 0.3); text-transform: uppercase; letter-spacing: 1px;">
                            🛍️ Shop Now
                          </a>
                        </td>
                      </tr>
                    </table>
                  ` : ''}

                  <!-- Divider -->
                  <div style="height: 1px; background: linear-gradient(to right, transparent, #e5e7eb, transparent); margin: 40px 0;"></div>

                  <!-- Closing -->
                  <p style="color: #6b7280; font-size: 15px; line-height: 1.7; margin: 0; text-align: center;">
                    Thank you for being a valued customer! 🙏<br>
                    <strong style="color: #1f2937; font-size: 16px;">${storeName}</strong>
                  </p>
                </td>
              </tr>

              <!-- Footer -->
              <tr>
                <td style="background: linear-gradient(135deg, #1f2937 0%, #374151 100%); padding: 35px 40px; text-align: center;">
                  <p style="color: rgba(255,255,255,0.9); font-size: 13px; margin: 0 0 10px 0; font-weight: 600;">
                    © ${new Date().getFullYear()} ${storeName}. All rights reserved.
                  </p>
                  <p style="color: rgba(255,255,255,0.6); font-size: 12px; margin: 0; line-height: 1.6;">
                    You received this email because you are a valued customer of ${storeName}.<br>
                    We respect your inbox and only send important updates.
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}
