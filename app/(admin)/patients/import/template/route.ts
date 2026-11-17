import { getStaffContext } from "@/lib/auth/staff";
import { toCsv } from "@/lib/csv";

export async function GET() {
  if (!(await getStaffContext())) return new Response("Unauthorized", { status: 401 });
  const csv = toCsv([
    ["Name", "Mobile", "Email", "Gender", "Date of birth", "Profession", "Source", "Referred by", "Address", "City", "PIN", "Tags", "Notes"],
    ["EXAMPLE Priya Sharma", "9876543210", "priya@example.com", "Female", "14/02/1992", "Teacher", "Instagram", "", "Gandhi Nagar", "Brahmapur", "760001", "PCOS", "Example row: it is skipped automatically"],
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="mayur-patient-import-template.csv"',
    },
  });
}
