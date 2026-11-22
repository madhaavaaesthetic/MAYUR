"""
MAYUR data migration (M8): import the clinic's filled "MAYUR_Clinic_Information_Form.xlsx".

  python scripts/import/client_form.py <form.xlsx>            # validate only → HTML report (for the clinic's sign-off)
  python scripts/import/client_form.py <form.xlsx> --commit   # write the valid rows to Supabase, then report again

Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local (server key, never shipped to a browser).
Safe to re-run: every row is matched to what already exists (by name / phone / email) and only created or updated once.
Staff are created without logins; the super admin creates logins in Staff (their passwords never pass through here).
"""

from __future__ import annotations

import datetime as dt
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
ENV = dict(re.findall(r"^([A-Z_]+)=(.*)$", (ROOT / ".env.local").read_text(encoding="utf-8"), re.M))
URL, KEY = ENV["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/"), ENV["SUPABASE_SECRET_KEY"]

ROLE = {
    "receptionist": "front_desk", "doctor": "doctor", "technician": "technician", "therapist": "therapist", "counsellor": "counsellor",
    "accountant": "accountant", "pharmacist / inventory in-charge": "pharmacist", "admin / hr": "hr_admin", "center head": "branch_manager",
    "management (super admin)": "super_admin",
}
LANG = {"english": "en", "hindi": "hi", "odia": "or", "marathi": "mr"}
EMERGENCY = {"ambulance": "ambulance", "nearest hospital": "hospital", "hospital": "hospital", "doctor on call": "doctor", "fire": "fire", "police": "police"}
CHECKLIST_KIND = {"opening": "opening", "midday": "midday", "closing": "closing"}
AUDIT_KIND = {"daily operational review": "daily_operational", "daily hygiene review": "hygiene", "weekly inventory review": "inventory",
              "monthly financial review": "financial", "quarterly branch audit": "branch", "annual sop review": "sop_review"}


# ───────────── Supabase REST (service key) ─────────────

def api(method: str, path: str, body=None, params: dict | None = None):
    url = f"{URL}/rest/v1/{path}" + ("?" + urllib.parse.urlencode(params, safe=",.()*:") if params else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Prefer": "return=representation"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path}: {e.code} {e.read().decode()[:300]}") from None


def get(table: str, select: str, **filters):
    return api("GET", table, params={"select": select, **filters}) or []


# ───────────── Cell helpers ─────────────

def text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def date(v) -> str | None:
    if v in (None, ""):
        return None
    if isinstance(v, (dt.datetime, dt.date)):
        return (v.date() if isinstance(v, dt.datetime) else v).isoformat()
    s = text(v)
    for f in ("%d-%b-%Y", "%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d %b %Y", "%d-%B-%Y"):
        try:
            return dt.datetime.strptime(s, f).date().isoformat()
        except ValueError:
            pass
    raise ValueError(f"date '{s}' not understood (use e.g. 15-Dec-2026)")


def number(v) -> float | None:
    if v in (None, ""):
        return None
    try:
        return float(str(v).replace(",", "").replace("₹", "").replace("%", "").strip())
    except ValueError:
        raise ValueError(f"'{v}' is not a number") from None


def phone(v) -> str | None:
    d = re.sub(r"\D", "", text(v))
    if not d:
        return None
    d = d[2:] if len(d) == 12 and d.startswith("91") else d[1:] if len(d) == 11 and d.startswith("0") else d
    if not re.fullmatch(r"[6-9]\d{9}", d):
        raise ValueError(f"mobile '{text(v)}' should be 10 digits")
    return "+91" + d


def any_phone(v) -> str:
    s = text(v)
    if len(re.sub(r"\D", "", s)) < 3:
        raise ValueError(f"phone '{s}' looks incomplete")
    return s


def rows(ws, ncols: int):
    """Data rows (row 3 onward) as (excel_row_number, [values]) skipping fully empty rows."""
    for i, r in enumerate(ws.iter_rows(min_row=3, max_col=ncols, values_only=True), start=3):
        if any(text(c) for c in r):
            yield i, list(r)


# ───────────── Report ─────────────

class Report:
    def __init__(self):
        self.items: dict[str, list[tuple[int, str, str]]] = {}

    def add(self, sheet: str, row: int, status: str, msg: str):
        self.items.setdefault(sheet, []).append((row, status, msg))

    def count(self, status: str) -> int:
        return sum(1 for v in self.items.values() for _, s, _ in v if s == status)

    def html(self, form: Path, committed: bool) -> str:
        colors = {"error": "#b42318", "create": "#067647", "update": "#0a4db3", "skip": "#667085", "note": "#b54708"}
        out = [f"""<!doctype html><meta charset=utf-8><title>MAYUR import report</title>
<style>body{{font:14px system-ui;margin:24px;color:#12264a}}h1{{font-size:20px}}table{{border-collapse:collapse;width:100%;margin:8px 0 24px}}
td,th{{border:1px solid #d0d5dd;padding:4px 8px;text-align:left;vertical-align:top}}th{{background:#f4f8fc}}.s{{font-weight:600}}</style>
<h1>MAYUR data import — {'committed' if committed else 'check only (nothing written)'}</h1>
<p>Form: {html.escape(form.name)} · {dt.datetime.now():%d %b %Y %H:%M}<br>
Errors (rows not imported): <b>{self.count('error')}</b> · to create: <b>{self.count('create')}</b> · to update: <b>{self.count('update')}</b> ·
already in MAYUR: <b>{self.count('skip')}</b> · notes: <b>{self.count('note')}</b></p>
<p>Please fix the rows marked <b style=color:#b42318>error</b> in the form and send it again; everything else can be imported as shown.</p>"""]
        for sheet, items in self.items.items():
            out.append(f"<h2>{html.escape(sheet)}</h2><table><tr><th>Row</th><th>Result</th><th>Details</th></tr>")
            for row, status, msg in items:
                out.append(f"<tr><td>{row or ''}</td><td class=s style=color:{colors.get(status, '#000')}>{status}</td><td>{html.escape(msg)}</td></tr>")
            out.append("</table>")
        return "\n".join(out)


# ───────────── Import ─────────────

def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    form = Path(sys.argv[1]).resolve()
    commit = "--commit" in sys.argv
    wb = load_workbook(form, data_only=True)
    rep = Report()

    biz = get("businesses", "id,name")[0]
    business = biz["id"]
    branches = get("branches", "id,code,name", business_id=f"eq.{business}")
    admin = next(iter(get("staff_profiles", "id", role_key="eq.super_admin", business_id=f"eq.{business}", order="created_at")), None)
    if not admin:
        sys.exit("No super admin staff profile found; create one first.")
    admin_id = admin["id"]

    def branch_id(v) -> str:
        s = text(v)
        if not s:
            raise ValueError("branch is empty")
        code = s.split(" - ")[0].strip().upper()
        for b in branches:
            if code in (b["code"].upper(), b["name"].upper()) or s.lower() == b["name"].lower():
                return b["id"]
        raise ValueError(f"unknown branch '{s}'")

    def write(method, path, body, params=None):
        return api(method, path, body, params) if commit else None

    def setting(key: str, value, branch: str | None = None):
        existing = get("settings", "id", key=f"eq.{key}", business_id=f"eq.{business}", branch_id=f"eq.{branch}" if branch else "is.null")
        if existing:
            write("PATCH", "settings", {"value": value}, {"id": f"eq.{existing[0]['id']}"})
        else:
            write("POST", "settings", {"business_id": business, "branch_id": branch, "key": key, "value": value})

    def sheet(name):
        if name not in wb.sheetnames:
            rep.add(name, 0, "note", "sheet missing from the form")
            return None
        return wb[name]

    # ── 1 Staff ──
    staff = {s["full_name"].lower(): s for s in get("staff_profiles", "id,full_name,email,phone,role_key", business_id=f"eq.{business}")}
    by_email = {s["email"]: s for s in staff.values() if s.get("email")}
    by_phone = {s["phone"]: s for s in staff.values() if s.get("phone")}
    staff_rows, shifts = [], {}
    if (ws := sheet("1 Staff")):
        for r, v in rows(ws, 10):
            try:
                name = text(v[0])
                if not name:
                    raise ValueError("name is empty")
                role = ROLE.get(text(v[1]).lower())
                if not role:
                    raise ValueError(f"job '{text(v[1])}' is not one of the listed jobs")
                home = branch_id(v[2])
                ph = phone(v[3])
                email = text(v[4]).lower() or None
                if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                    raise ValueError(f"email '{email}' looks wrong")
                joined = date(v[7])
                others = [branch_id(x) for x in re.split(r"[,/;]", text(v[6])) if x.strip()]
                existing = by_email.get(email) or by_phone.get(ph) or staff.get(name.lower())
                rec = {"business_id": business, "role_key": role, "home_branch_id": home, "full_name": name, "phone": ph, "email": email, "joined_on": joined, "is_active": True}
                if existing:
                    rep.add("1 Staff", r, "skip", f"{name} is already in MAYUR (not changed)")
                    sid = existing["id"]
                else:
                    created = write("POST", "staff_profiles", rec)
                    sid = created[0]["id"] if created else f"new:{name}"
                    staff[name.lower()] = {"id": sid, "full_name": name}
                    rep.add("1 Staff", r, "create", f"{name} · {role} · {text(v[2])}" + (" (login to be created in Staff)" if role != "super_admin" else ""))
                staff_rows.append((r, sid, text(v[5]), others))
                if text(v[8]) or text(v[9]):
                    shifts[name] = {"shift": text(v[8]) or None, "lunch_batch": text(v[9]) or None}
            except ValueError as e:
                rep.add("1 Staff", r, "error", str(e))
        for r, sid, manager, others in staff_rows:
            if manager:
                m = staff.get(manager.lower())
                if not m:
                    rep.add("1 Staff", r, "note", f"reporting manager '{manager}' not found; set it later in Staff")
                elif commit and not str(sid).startswith("new:"):
                    write("PATCH", "staff_profiles", {"reports_to": m["id"]}, {"id": f"eq.{sid}"})
            for b in others:
                if commit and not str(sid).startswith("new:") and not get("staff_branches", "staff_id", staff_id=f"eq.{sid}", branch_id=f"eq.{b}"):
                    write("POST", "staff_branches", {"staff_id": sid, "branch_id": b})
        if shifts:
            setting("hr.staff_shifts", shifts)
            rep.add("1 Staff", 0, "note", f"shift and lunch batch saved for {len(shifts)} people (Settings key hr.staff_shifts)")

    # ── 1b Leave rules ──
    if (ws := sheet("1b Leave rules")):
        policy = {}
        for r, v in rows(ws, 3):
            rule, ans = text(v[0]), text(v[1])
            if not ans:
                rep.add("1b Leave rules", r, "error", f"'{rule}' has no answer")
                continue
            policy[rule] = {"answer": ans, "notes": text(v[2]) or None}
            if "notice" in rule.lower():
                try:
                    setting("hr.planned_leave_notice_days", int(number(ans) or 0))
                    rep.add("1b Leave rules", r, "update", f"planned-leave notice = {ans} days (enforced on leave requests)")
                    continue
                except ValueError as e:
                    rep.add("1b Leave rules", r, "error", str(e))
                    continue
            rep.add("1b Leave rules", r, "update", f"{rule}: {ans}")
        setting("hr.leave_policy", policy)

    # ── 2 Machines ──
    equip = get("equipment", "id,branch_id,name")
    if (ws := sheet("2 Machines")):
        for r, v in rows(ws, 8):
            try:
                b, name, kind = branch_id(v[0]), text(v[1]), text(v[2]).lower()
                if not name or not kind:
                    raise ValueError("machine name and type are required")
                rec = {"branch_id": b, "name": name, "kind": kind, "manufacturer": text(v[3]) or None, "serial_no": text(v[4]) or None,
                       "service_interval_days": int(number(v[5])) if number(v[5]) else None, "last_service_on": date(v[6]), "service_vendor": text(v[7]) or None}
                ex = next((e for e in equip if e["branch_id"] == b and e["name"].lower() == name.lower()), None)
                if ex:
                    write("PATCH", "equipment", {k: x for k, x in rec.items() if x is not None}, {"id": f"eq.{ex['id']}"})
                    rep.add("2 Machines", r, "update", f"{name} ({kind})")
                else:
                    write("POST", "equipment", rec)
                    rep.add("2 Machines", r, "create", f"{name} ({kind}) at {text(v[0])}")
            except ValueError as e:
                rep.add("2 Machines", r, "error", str(e))

    # ── 3 Machine training ──
    if (ws := sheet("3 Machine training")):
        for r, v in rows(ws, 5):
            try:
                person, kind, on = text(v[0]), text(v[1]).lower(), date(v[2])
                s = staff.get(person.lower())
                if not s:
                    raise ValueError(f"'{person}' is not in 1 Staff")
                if not kind or not on:
                    raise ValueError("machine type and training date are required")
                if str(s["id"]).startswith("new:"):
                    rep.add("3 Machine training", r, "create", f"{person} · {kind} (after the staff record is created)")
                    continue
                if get("training_records", "id", staff_id=f"eq.{s['id']}", equipment_kind=f"eq.{kind}", trained_on=f"eq.{on}"):
                    rep.add("3 Machine training", r, "skip", f"{person} · {kind} already recorded")
                    continue
                write("POST", "training_records", {"business_id": business, "staff_id": s["id"], "kind": "equipment", "title": f"{text(v[1])} operation", "equipment_kind": kind,
                                                    "trainer": text(v[3]) or "Not recorded", "trained_on": on, "valid_until": date(v[4]), "competency": "competent", "recorded_by": admin_id})
                rep.add("3 Machine training", r, "create", f"{person} authorised for {kind} from {on}")
            except ValueError as e:
                rep.add("3 Machine training", r, "error", str(e))

    # ── 4 Emergency numbers ──
    if (ws := sheet("4 Emergency numbers")):
        for r, v in rows(ws, 4):
            try:
                if not text(v[3]):
                    rep.add("4 Emergency numbers", r, "error", f"{text(v[0])} · {text(v[1])}: phone number missing")
                    continue
                b, kind, ph = branch_id(v[0]), EMERGENCY.get(text(v[1]).lower(), "other"), any_phone(v[3])
                label = text(v[2]) or text(v[1])
                if get("branch_emergency_contacts", "id", branch_id=f"eq.{b}", phone=f"eq.{ph}"):
                    rep.add("4 Emergency numbers", r, "skip", f"{label} {ph} already listed")
                    continue
                write("POST", "branch_emergency_contacts", {"branch_id": b, "kind": kind, "label": label, "phone": ph})
                rep.add("4 Emergency numbers", r, "create", f"{text(v[0])}: {label} {ph}")
            except ValueError as e:
                rep.add("4 Emergency numbers", r, "error", str(e))

    # ── 4b Waste agency ──
    if (ws := sheet("4b Waste agency")):
        for r, v in rows(ws, 5):
            try:
                if not text(v[1]):
                    rep.add("4b Waste agency", r, "error", f"{text(v[0])}: agency name missing")
                    continue
                b = branch_id(v[0])
                setting("ops.waste_agency", {"agency": text(v[1]), "contact": text(v[2]) or None, "phone": any_phone(v[3]), "schedule": text(v[4]) or None}, b)
                rep.add("4b Waste agency", r, "update", f"{text(v[0])}: {text(v[1])}")
            except ValueError as e:
                rep.add("4b Waste agency", r, "error", str(e))

    # ── 6 Services (before consents, which may name a service) ──
    services = {s["name"].lower(): s for s in get("services", "id,name,category_id", business_id=f"eq.{business}")}
    if (ws := sheet("6 Services")):
        for r, v in rows(ws, 9):
            try:
                name = text(v[1])
                s = services.get(name.lower())
                if not s:
                    rep.add("6 Services", r, "note", f"'{name}' is not in MAYUR yet: add it in Services & Packages (price, duration), then re-run")
                    continue
                patch = {}
                if number(v[3]) is not None:
                    patch["gst_rate"] = number(v[3])
                if text(v[4]):
                    if not re.fullmatch(r"\d{4,8}", text(v[4])):
                        raise ValueError(f"SAC code '{text(v[4])}' should be 4–8 digits")
                    patch["sac_code"] = text(v[4])
                else:
                    rep.add("6 Services", r, "note", f"{name}: SAC code still missing (needed on invoices)")
                for col, key in ((5, "equipment_kind"), (6, "preparation"), (7, "aftercare"), (8, "protocol")):
                    if text(v[col]):
                        patch[key] = text(v[col]).lower() if key == "equipment_kind" else text(v[col])
                if patch:
                    write("PATCH", "services", patch, {"id": f"eq.{s['id']}"})
                    rep.add("6 Services", r, "update", f"{name}: " + ", ".join(patch))
                else:
                    rep.add("6 Services", r, "skip", f"{name}: nothing to change")
            except ValueError as e:
                rep.add("6 Services", r, "error", str(e))

    # ── 5 Consent forms ──
    if (ws := sheet("5 Consent forms")):
        existing = get("consent_documents", "id,title,lang", business_id=f"eq.{business}")
        for r, v in rows(ws, 5):
            form_name, svc, lang, body, word = text(v[0]), text(v[1]), LANG.get(text(v[2]).lower(), "en"), text(v[3]), text(v[4]).lower() == "yes"
            kind = "photo" if "photo" in form_name.lower() else "procedure" if "procedure" in form_name.lower() else "treatment"
            title = f"{form_name}{' — ' + svc if svc else ''}"
            if not body:
                rep.add("5 Consent forms", r, "note" if word else "error", f"{title}: " + ("wording will be taken from your Word file" if word else "consent text missing"))
                continue
            if any(e["title"].lower() == title.lower() and e["lang"] == lang for e in existing):
                rep.add("5 Consent forms", r, "skip", f"{title} ({lang}) already exists")
                continue
            sid = services.get(svc.lower(), {}).get("id") if svc else None
            if svc and not sid:
                rep.add("5 Consent forms", r, "note", f"service '{svc}' not found; the form is saved without a service link")
            write("POST", "consent_documents", {"business_id": business, "kind": kind, "title": title, "lang": lang, "service_id": sid, "body": body, "status": "draft"})
            rep.add("5 Consent forms", r, "create", f"{title} ({lang}) as a draft: publish it in Settings → Consent forms after review")

    # ── 6b Discount limits ──
    if (ws := sheet("6b Discount limits")):
        caps = {}
        for r, v in rows(ws, 2):
            try:
                role, pct = ROLE.get(text(v[0]).lower()), number(v[1])
                if not role:
                    raise ValueError(f"job '{text(v[0])}' not recognised")
                if pct is None or not 0 <= pct <= 100:
                    raise ValueError(f"{text(v[0])}: discount % must be 0–100")
                caps[role] = pct
                rep.add("6b Discount limits", r, "update", f"{text(v[0])}: up to {pct:g}% without approval")
            except ValueError as e:
                rep.add("6b Discount limits", r, "error", str(e))
        if caps:
            setting("billing.role_discount_pct", caps)

    # ── 7 Products ──
    products = {p["name"].lower(): p for p in get("products", "id,name", business_id=f"eq.{business}")}
    if (ws := sheet("7 Products")):
        for r, v in rows(ws, 10):
            try:
                name = text(v[0])
                if not name or not text(v[2]):
                    raise ValueError("product name and unit are required")
                gst, sell, mrp, minimum = number(v[4]), number(v[6]), number(v[5]), number(v[7])
                if gst is None or sell is None:
                    raise ValueError(f"{name}: GST % and selling price are required")
                if text(v[3]) and not re.fullmatch(r"\d{4,8}", text(v[3])):
                    raise ValueError(f"{name}: HSN '{text(v[3])}' should be 4–8 digits")
                use = text(v[9]).lower()
                rec = {"business_id": business, "name": name, "strength": text(v[1]) or None, "unit": text(v[2]).lower(), "hsn": text(v[3]) or None, "gst_pct": gst,
                       "mrp_paise": round(mrp * 100) if mrp is not None else None, "selling_price_paise": round(sell * 100),
                       "default_reorder_level": minimum or 0, "batch_tracked": text(v[8]).lower() != "no",
                       "purpose": "internal" if use.startswith("used") else "both" if use.startswith("both") else "resale"}
                if name.lower() in products:
                    write("PATCH", "products", {k: x for k, x in rec.items() if k != "business_id"}, {"id": f"eq.{products[name.lower()]['id']}"})
                    rep.add("7 Products", r, "update", name)
                else:
                    created = write("POST", "products", rec)
                    products[name.lower()] = {"id": created[0]["id"] if created else f"new:{name}", "name": name}
                    rep.add("7 Products", r, "create", f"{name} · ₹{sell:g} · GST {gst:g}%")
            except ValueError as e:
                rep.add("7 Products", r, "error", str(e))

    # ── 8 Vendors ──
    vendors = {x["name"].lower() for x in get("vendors", "name", business_id=f"eq.{business}")}
    if (ws := sheet("8 Vendors")):
        for r, v in rows(ws, 5):
            name, gstin = text(v[0]), text(v[1]).upper()
            if not name:
                rep.add("8 Vendors", r, "error", "vendor name missing")
                continue
            if gstin and not re.fullmatch(r"\d{2}[A-Z0-9]{13}", gstin):
                rep.add("8 Vendors", r, "error", f"{name}: GSTIN '{gstin}' should be 15 characters")
                continue
            if name.lower() in vendors:
                rep.add("8 Vendors", r, "skip", f"{name} already exists")
                continue
            write("POST", "vendors", {"business_id": business, "name": name, "gstin": gstin or None, "phone": text(v[2]) or None, "email": text(v[3]).lower() or None, "notes": text(v[4]) or None})
            vendors.add(name.lower())
            rep.add("8 Vendors", r, "create", name)

    # ── 9 Opening stock ──
    if (ws := sheet("9 Opening stock")):
        for r, v in rows(ws, 5):
            try:
                b, pname, qty = branch_id(v[0]), text(v[1]), number(v[4])
                p = products.get(pname.lower())
                if not p:
                    raise ValueError(f"product '{pname}' is not in 7 Products")
                if not qty or qty <= 0:
                    raise ValueError(f"{pname}: quantity must be more than 0")
                batch, expiry = text(v[2]) or "-", date(v[3])
                if str(p["id"]).startswith("new:"):
                    rep.add("9 Opening stock", r, "create", f"{pname} × {qty:g} (after the product is created)")
                    continue
                if get("product_batches", "id", product_id=f"eq.{p['id']}", branch_id=f"eq.{b}", batch_no=f"eq.{batch}"):
                    rep.add("9 Opening stock", r, "skip", f"{pname} batch {batch} already has stock at this branch")
                    continue
                if commit:
                    nb = api("POST", "product_batches", {"business_id": business, "branch_id": b, "product_id": p["id"], "batch_no": batch, "expiry": expiry})
                    api("POST", "stock_ledger", {"business_id": business, "branch_id": b, "product_id": p["id"], "batch_id": nb[0]["id"], "movement": "opening", "qty": qty,
                                                 "unit_cost_paise": 0, "note": "Opening stock (import)", "created_by": admin_id})
                rep.add("9 Opening stock", r, "create", f"{text(v[0])}: {pname} × {qty:g}" + (f", batch {batch}" if batch != "-" else "") + (f", expires {expiry}" if expiry else ""))
            except ValueError as e:
                rep.add("9 Opening stock", r, "error", str(e))

    # ── 9b Purchase approvers ──
    if (ws := sheet("9b Purchase approvers")):
        for r, v in rows(ws, 3):
            try:
                b = branch_id(v[0])
                if not text(v[1]) or not text(v[2]):
                    raise ValueError(f"{text(v[0])}: both names are required")
                setting("inventory.approvers", {"purchase_orders": text(v[1]), "inventory_incharge": text(v[2])}, b)
                unknown = [n for n in (text(v[1]), text(v[2])) if n.lower() not in staff]
                rep.add("9b Purchase approvers", r, "update", f"{text(v[0])}: approves {text(v[1])}; stock {text(v[2])}" + (f" (not in 1 Staff: {', '.join(unknown)})" if unknown else ""))
            except ValueError as e:
                rep.add("9b Purchase approvers", r, "error", str(e))

    # ── 10 Old patients ──
    if (ws := sheet("10 Old patients")):
        seen = set()
        default_branch = branches[0]["id"]
        for r, v in rows(ws, 7):
            try:
                name, ph = text(v[0]), phone(v[1])
                if not name or not ph:
                    raise ValueError("name and mobile are required")
                if ph in seen:
                    raise ValueError(f"{name}: mobile {ph} appears twice in the sheet")
                seen.add(ph)
                if get("patients", "id", business_id=f"eq.{business}", phone=f"eq.{ph}"):
                    rep.add("10 Old patients", r, "skip", f"{name} ({ph}) already registered")
                    continue
                g = text(v[2]).lower()
                gender = {"f": "female", "female": "female", "m": "male", "male": "male", "other": "other"}.get(g)
                rec = {"business_id": business, "registered_branch_id": branch_id(v[5]) if text(v[5]) else default_branch, "full_name": name, "phone": ph,
                       "gender": gender, "date_of_birth": date(v[3]), "address": {"line1": text(v[4])} if text(v[4]) else {}, "source": "Imported", "notes": text(v[6]) or None}
                write("POST", "patients", rec)
                rep.add("10 Old patients", r, "create", f"{name} · {ph}" + ("" if gender or not g else f" (gender '{text(v[2])}' left blank)"))
            except ValueError as e:
                rep.add("10 Old patients", r, "error", str(e))
        if seen:
            rep.add("10 Old patients", 0, "note", "imported patients declare their medical history at their next visit (the check-in rule asks for it)")

    # ── 11 Checklists ──
    if (ws := sheet("11 Checklists")):
        existing = get("checklist_templates", "id,kind,label,is_active", business_id=f"eq.{business}")
        for r, v in rows(ws, 5):
            kind = CHECKLIST_KIND.get(text(v[0]).lower())
            item, resp, action, change = text(v[1]), text(v[2]), text(v[3]).lower() or "keep", text(v[4])
            if not kind:
                rep.add("11 Checklists", r, "error", f"checklist '{text(v[0])}' should be Opening, Midday or Closing")
                continue
            ex = next((e for e in existing if e["kind"] == kind and e["label"].lower() == item.lower()), None) if item else None
            if ex and action == "remove":
                write("PATCH", "checklist_templates", {"is_active": False}, {"id": f"eq.{ex['id']}"})
                rep.add("11 Checklists", r, "update", f"{kind}: removed '{item}'")
            elif ex and action == "change" and change:
                write("PATCH", "checklist_templates", {"label": change, "responsible": resp or "Manager"}, {"id": f"eq.{ex['id']}"})
                rep.add("11 Checklists", r, "update", f"{kind}: '{item}' → '{change}'")
            elif ex:
                rep.add("11 Checklists", r, "skip", f"{kind}: keep '{item}'")
            elif change or item:
                write("POST", "checklist_templates", {"business_id": business, "kind": kind, "label": change or item, "responsible": resp or "Manager", "sort": 100 + r})
                rep.add("11 Checklists", r, "create", f"{kind}: new item '{change or item}'")

    # ── 12 Audit questions ──
    if (ws := sheet("12 Audit questions")):
        templates = {t["kind"]: t for t in get("audit_templates", "id,kind,questions", business_id=f"eq.{business}")}
        lists: dict[str, list] = {}
        for r, v in rows(ws, 4):
            audit = text(v[0]).split("(")[0].strip().lower()
            kind = AUDIT_KIND.get(audit)
            if not kind or kind not in templates:
                rep.add("12 Audit questions", r, "error", f"audit '{text(v[0])}' not recognised")
                continue
            q, action, change = text(v[1]), text(v[2]).lower() or "keep", text(v[3])
            old = next((x for x in templates[kind]["questions"] if x.get("question", "").lower() == q.lower()), None)
            area = (old or {}).get("area", "General")
            dest = lists.setdefault(kind, [])
            if action == "remove":
                rep.add("12 Audit questions", r, "update", f"removed: {q}")
            elif action == "change" and change:
                dest.append({"area": area, "question": change})
                rep.add("12 Audit questions", r, "update", f"'{q}' → '{change}'")
            elif q or change:
                dest.append({"area": area, "question": change or q})
                rep.add("12 Audit questions", r, "skip" if old else "create", ("keep: " if old else "new: ") + (change or q))
        for kind, qs in lists.items():
            if qs:
                write("PATCH", "audit_templates", {"questions": qs}, {"id": f"eq.{templates[kind]['id']}"})

    # ── 13 SOP approvals ──
    if (ws := sheet("13 SOP approvals")):
        docs = {d["title"].lower(): d for d in get("sop_documents", "id,title", business_id=f"eq.{business}")}
        for r, v in rows(ws, 5):
            d = docs.get(text(v[0]).lower())
            if not d:
                rep.add("13 SOP approvals", r, "error", f"SOP '{text(v[0])}' not found")
                continue
            if not (text(v[1]) and text(v[2]) and text(v[3])):
                rep.add("13 SOP approvals", r, "error", f"{text(v[0])}: prepared, reviewed and approved by are all needed")
                continue
            try:
                patch = {"prepared_by": text(v[1]), "reviewed_by": text(v[2]), "approved_by": text(v[3])}
                if date(v[4]):
                    patch["effective_date"] = date(v[4])
                write("PATCH", "sop_documents", patch, {"id": f"eq.{d['id']}"})
                rep.add("13 SOP approvals", r, "update", f"{text(v[0])}: approved by {text(v[3])}")
            except ValueError as e:
                rep.add("13 SOP approvals", r, "error", str(e))

    out = form.with_name(f"import-report-{dt.datetime.now():%Y%m%d-%H%M}{'-committed' if commit else ''}.html")
    out.write_text(rep.html(form, commit), encoding="utf-8")
    print(f"{'COMMITTED' if commit else 'Checked (nothing written)'}: errors={rep.count('error')} create={rep.count('create')} update={rep.count('update')} "
          f"skip={rep.count('skip')} notes={rep.count('note')}\nReport: {out}")


if __name__ == "__main__":
    main()
