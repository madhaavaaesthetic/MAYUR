import { normalizeIndianPhone } from "@/lib/utils";

/** Columns MAYUR understands, with the header spellings clinics commonly use. */
export const IMPORT_FIELDS = {
  full_name: ["name", "fullname", "patientname", "patient", "nameofpatient"],
  phone: ["phone", "mobile", "mobileno", "mobilenumber", "phoneno", "phonenumber", "contact", "contactno", "contactnumber", "whatsapp"],
  email: ["email", "emailid", "emailaddress", "mail"],
  gender: ["gender", "sex"],
  date_of_birth: ["dob", "dateofbirth", "birthdate", "birthday"],
  profession: ["profession", "occupation", "job"],
  source: ["source", "leadsource", "howdidyouhear"],
  referred_by: ["referredby", "reference", "referral", "refby"],
  address_line: ["address", "addressline", "street"],
  city: ["city", "town"],
  postal_code: ["pincode", "pin", "postalcode", "zip", "zipcode"],
  tags: ["tags", "tag", "labels"],
  notes: ["notes", "note", "remarks", "comments"],
} as const;

export type ImportField = keyof typeof IMPORT_FIELDS;
export type ImportRow = Partial<Record<ImportField, string>>;

const squash = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

/** header index → field, or null when unrecognised. */
export function mapHeaders(headers: string[]): (ImportField | null)[] {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const key = squash(h);
    const field = (Object.keys(IMPORT_FIELDS) as ImportField[]).find(
      (f) => !used.has(f) && (squash(f) === key || (IMPORT_FIELDS[f] as readonly string[]).includes(key)),
    );
    if (field) used.add(field);
    return field ?? null;
  });
}

/** "12/03/1990", "12-03-1990", "1990-03-12" → "1990-03-12" (day first, Indian style). */
export function normalizeDate(input: string) {
  const s = input.trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return null;
}

export function normalizeGender(input: string) {
  const g = input.trim().toLowerCase();
  if (!g) return "";
  if (["f", "female", "woman", "w"].includes(g)) return "female";
  if (["m", "male", "man"].includes(g)) return "male";
  if (["o", "other", "others", "transgender"].includes(g)) return "other";
  return null;
}

/** Clean one CSV row; returns the normalized row and a list of problems. */
export function cleanRow(row: ImportRow): { row: ImportRow; problems: string[] } {
  const problems: string[] = [];
  const out: ImportRow = {};
  for (const [k, v] of Object.entries(row) as [ImportField, string | undefined][]) out[k] = (v ?? "").trim();

  if (!out.full_name || out.full_name.length < 2) problems.push("Name missing");
  else if (/^EXAMPLE\b/.test(out.full_name)) problems.push("Template example row");
  const phone = normalizeIndianPhone(out.phone ?? "");
  if (!phone) problems.push("Invalid mobile");
  else out.phone = phone;

  const dob = normalizeDate(out.date_of_birth ?? "");
  if (dob === null) problems.push("Date of birth not understood (use DD/MM/YYYY)");
  else {
    out.date_of_birth = dob;
    if (dob && dob > new Date().toISOString().slice(0, 10)) problems.push("Date of birth in the future");
  }

  const gender = normalizeGender(out.gender ?? "");
  if (gender === null) problems.push("Gender not understood");
  else out.gender = gender;

  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) problems.push("Invalid email");
  else if (out.email) out.email = out.email.toLowerCase();
  if (out.postal_code && !/^\d{6}$/.test(out.postal_code)) problems.push("PIN must be 6 digits");

  return { row: out, problems };
}
