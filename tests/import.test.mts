import { parseCsv, toCsv } from "@/lib/csv";
import { cleanRow, mapHeaders } from "@/app/(admin)/patients/import/mapping";
let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; if (!ok) console.log("FAIL", label, "got", JSON.stringify(got), "want", JSON.stringify(want)); };

const csv = '\uFEFFPatient Name,Mobile No.,E-mail,Sex,DOB,Address,Pin Code,Remarks,Unknown Col\r\n' +
  '"Sharma, Priya",098765 43210,PRIYA@Mail.com,F,14/02/1992,"12 ""A"" Block, Gandhi Nagar",760001,ok,x\r\n' +
  'Rahul,+91 91160 04333,,male,1990-03-05,,,,\r\n' +
  'Bad Phone,12345,,M,,,,,\r\n' +
  'Future Kid,9123456789,,f,01/01/2099,,,,\r\n' +
  'EXAMPLE Priya Sharma,9876543210,,Female,,,,,\r\n' +
  'Odd Gender,9123456780,,xyz,,,76000,,\r\n\r\n';
const table = parseCsv(csv);
eq("row count (blank line dropped)", table.length, 7);
eq("quoted comma + escaped quote", table[1]![5], '12 "A" Block, Gandhi Nagar');
const map = mapHeaders(table[0]!);
eq("header mapping", map, ["full_name","phone","email","gender","date_of_birth","address_line","postal_code","notes",null]);
const rows = table.slice(1).map(cells => { const r: Record<string,string> = {}; map.forEach((f,i) => { if (f) r[f] = cells[i] ?? ""; }); return cleanRow(r); });
eq("r1 clean", [rows[0]!.row.phone, rows[0]!.row.email, rows[0]!.row.gender, rows[0]!.row.date_of_birth, rows[0]!.problems], ["+919876543210","priya@mail.com","female","1992-02-14",[]]);
eq("r2 clean", [rows[1]!.row.phone, rows[1]!.row.date_of_birth, rows[1]!.problems], ["+919116004333","1990-03-05",[]]);
eq("r3 bad phone", rows[2]!.problems, ["Invalid mobile"]);
eq("r4 future dob", rows[3]!.problems, ["Date of birth in the future"]);
eq("r5 example row", rows[4]!.problems, ["Template example row"]);
eq("r6 gender+pin", rows[5]!.problems, ["Gender not understood","PIN must be 6 digits"]);
const out = toCsv([["Name","Note"],["=HYPERLINK(\"x\")","-5"],["+919116004333","@cmd"]]);
eq("export guards formulas but keeps numbers/phones", out.split("\r\n").slice(1,3), ["\"'=HYPERLINK(\"\"x\"\")\",-5", "+919116004333,'@cmd"]);
console.log(`${pass} passed, ${fail} failed`);
