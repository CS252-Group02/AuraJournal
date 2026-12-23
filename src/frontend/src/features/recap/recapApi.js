import { api } from "../../lib/api.js";

/**
 * Request an opt-in Groq-personalized writer portrait for the given year.
 * Only aggregate category percentages are processed on the backend (never journal text).
 */
export function personalizeWriterPersona(
  year,
  { aiConsent = true, forceRefresh = false, signal } = {}
) {
  return api("/api/recap/annual/persona", {
    method: "POST",
    body: {
      year: Number(year),
      ai_consent: Boolean(aiConsent),
      force_refresh: Boolean(forceRefresh),
    },
    signal,
  });
}
