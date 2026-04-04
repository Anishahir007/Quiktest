import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenerativeAI } from "@google/generative-ai";

/** Secret name in GCP (not the key). Create with: firebase functions:secrets:set GEMINI_API_KEY */
const geminiApiKey = defineSecret("GEMINI_API_KEY");

/**
 * Proxies Gemini generateContent so the API key stays server-side.
 * Client sends the same `contents` / `generationConfig` shape as @google/generative-ai.
 */
export const geminiGenerateContent = onCall(
  {
    region: "us-central1",
    secrets: [geminiApiKey],
    timeoutSeconds: 120,
    memory: "1GiB",
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Sign in required to use AI features."
      );
    }

    const data = request.data || {};
    const model =
      typeof data.model === "string" && data.model.trim()
        ? String(data.model).trim()
        : "gemini-2.5-pro";

    const contents = data.contents;
    if (!contents || !Array.isArray(contents)) {
      throw new HttpsError(
        "invalid-argument",
        "Missing or invalid `contents` array."
      );
    }

    const generationConfig =
      data.generationConfig &&
      typeof data.generationConfig === "object" &&
      !Array.isArray(data.generationConfig)
        ? data.generationConfig
        : undefined;

    const approxSize = JSON.stringify({ contents, generationConfig }).length;
    if (approxSize > 9_500_000) {
      throw new HttpsError("invalid-argument", "Request payload too large.");
    }

    try {
      const genAI = new GoogleGenerativeAI(geminiApiKey.value());
      const m = genAI.getGenerativeModel({ model });
      const result = await m.generateContent(
        generationConfig
          ? {
              contents: contents as any,
              generationConfig: generationConfig as any,
            }
          : { contents: contents as any }
      );
      const text = result.response.text();
      return { text: text ?? "" };
    } catch (err: any) {
      console.error("geminiGenerateContent error", err);
      const msg =
        typeof err?.message === "string" ? err.message : "Gemini request failed";
      throw new HttpsError("internal", msg);
    }
  }
);
