/** Consent-form vocabulary shared by Settings → Consent forms, patient capture and the photo gate. */

export const CONSENT_KINDS = {
  photo: { label: "Clinical photography", hint: "Required before any photo can be stored once published." },
  treatment: { label: "Treatment (general)", hint: "Signed once before treatment starts." },
  procedure: { label: "Procedure-specific", hint: "Linked to one service, e.g. laser, PRP, hair transplant." },
  general: { label: "General / data privacy", hint: "Registration, data use, communication." },
} as const;
export type ConsentKind = keyof typeof CONSENT_KINDS;

export const CONSENT_LANGS = { en: "English", hi: "हिन्दी (Hindi)", or: "ଓଡ଼ିଆ (Odia)", mr: "मराठी (Marathi)" } as const;
export type ConsentLang = keyof typeof CONSENT_LANGS;

export const CONSENT_METHODS = {
  signature: "Signed on screen",
  otp: "Confirmed by SMS code",
  witnessed: "Paper form, staff witnessed",
} as const;
export type ConsentMethod = keyof typeof CONSENT_METHODS;

export const SIGNER_RELATIONS = { self: "Patient", parent: "Parent", guardian: "Guardian", spouse: "Spouse", other: "Other" } as const;

export const PHOTO_EXPORT_PURPOSES = {
  patient: "Share with the patient",
  consultation: "Second opinion / referral",
  marketing: "Marketing (patient agreed)",
  conference: "Conference / publication",
  other: "Other",
} as const;
export type PhotoExportPurpose = keyof typeof PHOTO_EXPORT_PURPOSES;

/** Starter text for a new photo consent (editable before publishing). */
export const PHOTO_CONSENT_TEMPLATE = `I consent to photographs being taken of me before, during and after my treatment at the clinic.

I understand that:
• The photographs are part of my medical record and are stored securely. Only clinic staff involved in my care can see them.
• They are used to plan my treatment and to track my progress.
• They will not be shown outside the clinic, or used for marketing, publications or training, unless I give separate written permission. Where possible my face or identifying features will be hidden.
• I can withdraw this consent for future photographs at any time by telling the clinic.`;
