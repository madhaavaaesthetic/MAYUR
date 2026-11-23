/**
 * Role guides (M8 training). Shown in the app at /help and printed as the staff training PDF.
 * Plain language for clinic staff; each step names the screen to open.
 */
export type Guide = { role: string; roles: string[]; intro: string; sections: { title: string; steps: string[] }[] };

export const GUIDES: Guide[] = [
  {
    role: "Everyone",
    roles: ["*"],
    intro: "Things every staff member does in MAYUR every day.",
    sections: [
      {
        title: "Start and end your day",
        steps: [
          "Sign in with your email and password. If MAYUR shows an SOP to read, read it and sign at the bottom; the app opens after that.",
          "HR & attendance → Check in when you arrive (be there 10 minutes before opening; more than 5 minutes late is marked late).",
          "Take your lunch break with Break start / Break end. Reception must stay covered, so batches alternate.",
          "Before leaving: write your handover note and Check out.",
        ],
      },
      {
        title: "Your work list",
        steps: [
          "Dashboard shows today's appointments, your tasks, follow-ups and (for billing staff) today's money.",
          "Tasks: work handed to you (procedures, dispensing, counselling, follow-up calls). Open one, do it, write the report, mark it done.",
          "Follow-ups: everything that needs chasing in the next three days, overdue items in red. Use “Only mine”.",
          "The bell shows notifications (new bookings, low feedback, stock alerts, payments).",
          "Incentives: what you have earned this month and your target.",
        ],
      },
      {
        title: "Report problems",
        steps: [
          "Machine fault: Operations → the machine → Report fault. It is blocked for bookings until fixed.",
          "Incident or reaction: Quality → Incidents → Report. Severe incidents alert the Center Head.",
          "Complaint from a patient: Quality → Complaints → Register (8 steps to close).",
        ],
      },
    ],
  },
  {
    role: "Reception / front desk",
    roles: ["front_desk"],
    intro: "Register patients, book and manage visits, guide patients through the day, take payments.",
    sections: [
      {
        title: "Opening the branch",
        steps: [
          "Operations → Opening checklist: tick every item as you do it; the manager signs it off.",
          "Appointments: check the day board. Website and portal bookings show a badge; confirm them by phone.",
        ],
      },
      {
        title: "Registering a patient",
        steps: [
          "Patients → Register patient. Name, mobile (10 digits), gender, date of birth and how they heard about us are required.",
          "Fill the medical history with the patient (allergies, medicines, pregnancy, conditions) and tick that they declared it. Check-in is blocked without it.",
          "Give the patient their patient number (MAY-…) and the portal address for their phone.",
          "Family: on the patient's profile → Family, link children or parents so one person can book for them in the portal.",
        ],
      },
      {
        title: "Booking and the visit",
        steps: [
          "Appointments → New: branch, patient, service, doctor (or any), pick a free slot. Preparation advice for the service is shown; tell the patient.",
          "When the patient arrives: open the appointment → Check in. The waiting time shows on the board and turns red after 20 minutes.",
          "To move a visit: open it → Reschedule. To let the patient move it themselves, copy the “Patient self-reschedule link”.",
          "Enquiries (walk-in, call, Instagram…): Enquiries → New enquiry. Every open enquiry needs a follow-up date.",
        ],
      },
      {
        title: "Billing",
        steps: [
          "From the appointment: Bill this visit. Lines come from the services; add products if sold.",
          "Discounts above your limit need the Center Head. UPI / card payments need the transaction reference.",
          "Online payment: on the invoice, create a payment link and give it to the patient (or they pay from the portal).",
          "Every completed visit must be billed or waived (with reason) before the day can be closed.",
        ],
      },
      {
        title: "End of day",
        steps: [
          "Billing → Daily financial closure: count the cash, enter it, explain any difference, confirm the five checks.",
          "Operations → Closing checklist, then the manager closes the day.",
        ],
      },
    ],
  },
  {
    role: "Doctor",
    roles: ["doctor"],
    intro: "Consult, prescribe, plan treatment and record procedures as the SOP requires.",
    sections: [
      {
        title: "Consultation (SOP 9 steps)",
        steps: [
          "Open the appointment → Consultation. Review the medical history card first.",
          "Choose the template, record complaint, findings, diagnosis and advice; tick each SOP step (identity checked, history reviewed, expectations explained…). It will not save without them.",
          "Prescription: add medicines or apply a saved template; Save & print. Tick “visible to patient” to share it in the portal.",
          "Treatment plan (face markup) for multi-step plans; it can be billed directly.",
          "Hand off: send the procedure to a technician, the prescription to pharmacy, or “Forward to counsellor” for a quotation.",
        ],
      },
      {
        title: "Consent and procedures",
        steps: [
          "Patient profile → Consents: capture treatment / procedure / photo consent (signature or OTP). Procedures are blocked without it.",
          "Treatments → record what was done: machine, settings, products used, aftercare, follow-up date. Standard consumables fill in automatically.",
          "Photos: Patient → Photos (photo consent needed). Mark a photo visible only if the patient should see it.",
        ],
      },
    ],
  },
  {
    role: "Technician / therapist",
    roles: ["technician", "therapist"],
    intro: "Prepare rooms and machines, perform authorised procedures, record them fully.",
    sections: [
      {
        title: "Before the first patient",
        steps: [
          "Operations → each machine → Daily check. A machine without today's check cannot be used.",
          "Sterilisation: record each autoclave cycle (Operations → Sterilisation). Instrument packs are needed on procedure records.",
          "You can only run machine types you are trained on (HR records your training).",
        ],
      },
      {
        title: "Doing the procedure",
        steps: [
          "Tasks → open the procedure → Record treatment. Confirm the safety checks, choose the machine, record settings and products, aftercare and follow-up.",
          "Package sessions complete from the same form; the patient's package progress updates.",
          "Biomedical waste: record bags handed to the agency (Operations → Waste).",
          "Need stock? Pharmacy → Requests → Request stock.",
        ],
      },
    ],
  },
  {
    role: "Counsellor",
    roles: ["counsellor"],
    intro: "Turn enquiries and doctors' recommendations into treatment plans patients accept.",
    sections: [
      {
        title: "Enquiries",
        steps: [
          "Enquiries → Pipeline: New → Contacted → Consulted → Quoted → Negotiation → Won / Lost (lost needs a reason).",
          "Log every call or visit in the follow-up log and set the next follow-up date. Follow-ups due appear in red.",
          "Register as patient and Book consultation straight from the enquiry.",
        ],
      },
      {
        title: "Quotations",
        steps: [
          "On the enquiry → New quotation: packages and services at branch prices, discounts, valid-till date. Print it for the patient.",
          "Changes create a new version (old one kept). Mark Shared / Accepted / Declined.",
          "Accepted → Convert to invoice (front desk / accounts bills it). The enquiry becomes Won.",
        ],
      },
    ],
  },
  {
    role: "Accountant",
    roles: ["accountant"],
    intro: "Billing control, daily closure, collections, GST and incentive payouts.",
    sections: [
      {
        title: "Daily and monthly",
        steps: [
          "Billing → Daily financial closure for each branch; differences need a note.",
          "Reports → Report library: collections by mode, GST summary (rate-wise) for the CA, dues ageing, credit notes, wallet liability. Download as Excel/CSV.",
          "Reports → Monthly summary (MIS) at month end.",
        ],
      },
      {
        title: "Incentives",
        steps: [
          "Incentives → Team & payouts: what each person earned; sales count once the invoice is fully paid.",
          "Record payout (with salary / UPI / bank, reference). Staff see it under My incentives.",
        ],
      },
    ],
  },
  {
    role: "Pharmacist / inventory in-charge",
    roles: ["pharmacist"],
    intro: "Stock, purchasing, dispensing, the online shop.",
    sections: [
      {
        title: "Stock",
        steps: [
          "Pharmacy → Alerts every morning: low stock and items expiring within 30 days.",
          "Purchases → New purchase order → Center Head approves → Receive with batch and expiry (and the checks). Stock is used earliest-expiry first.",
          "Transfers between branches: request, dispatch, receive.",
          "Weekly count: Count & write-off; differences need approval.",
        ],
      },
      {
        title: "Dispensing and the shop",
        steps: [
          "Dispense Rx: prescriptions sent by doctors; bill them from here.",
          "Online orders: pack, Mark ready (patient is told), then Bill & hand over at pickup. Paid-online orders: take payment with Wallet.",
          "Online shop: publish products with a photo and description; manage promo codes.",
        ],
      },
    ],
  },
  {
    role: "Center Head / branch manager",
    roles: ["branch_manager"],
    intro: "Run the branch to SOP: approvals, checklists, quality, staff, daily close.",
    sections: [
      {
        title: "Every day",
        steps: [
          "Sign off the opening, midday and closing checklists (Operations).",
          "Approve leave and shift changes (HR), discounts above limits, purchase orders and stock adjustments.",
          "Quality: review incidents, take complaints through to closure, read low feedback scores.",
          "Billing → close the day after the financial closure. You receive the Daily Branch Performance Report.",
        ],
      },
      {
        title: "Weekly and monthly",
        steps: [
          "Quality → Audits: run the scheduled audits; assign corrective actions with dates.",
          "Follow-ups and Enquiries: check nothing is overdue; Reports → Counsellor performance.",
          "Incentives → Targets: progress of each person.",
        ],
      },
    ],
  },
  {
    role: "HR / admin",
    roles: ["hr_admin"],
    intro: "Attendance, leave, training, SOP acknowledgements, joining and exit.",
    sections: [
      {
        title: "People",
        steps: [
          "HR → Attendance: late marks and the monthly attendance export.",
          "Leave and shift requests: approve or decline with a reason (Friday–Sunday leave only for emergencies).",
          "Training register: record machine training; it controls who may operate each machine type.",
          "Joining / exit checklists for every new or leaving staff member; SOP acknowledgements status.",
        ],
      },
    ],
  },
  {
    role: "Super admin (management)",
    roles: ["super_admin"],
    intro: "Set-up, rules and oversight across all branches.",
    sections: [
      {
        title: "Set-up",
        steps: [
          "Staff → add people and create their logins; give the right job (it decides what they can do).",
          "Services & Packages: prices per branch, GST / SAC, preparation and aftercare, “Patients can book this online”.",
          "Settings: branches, booking rules, patient portal rules (reschedule hours, advance), Incentive Control, consent forms, Google review link (Quality → Feedback).",
          "Incentives → Incentive rules: who earns what; activate when checked.",
        ],
      },
      {
        title: "Oversight",
        steps: [
          "Dashboard on “All branches” shows the branch comparison; Reports → Report library → Branch comparison.",
          "Audit log: every change with who and when.",
          "Settings → Data requests (DPDP): answer patients' copy / correction / deletion requests within 30 days.",
        ],
      },
    ],
  },
];

export const PORTAL_GUIDE = {
  title: "For patients: the MAYUR app",
  steps: [
    "Open the clinic's portal link on your phone and sign in with your registered mobile number (or patient number) and the 6-digit SMS code.",
    "Add it to your home screen (“Install app” or Share → Add to Home Screen).",
    "Book: choose clinic, service, doctor and a time. Reschedule or cancel from Visits up to the clinic's notice time.",
    "See bills and pay online, your treatments and package progress, prescriptions and signed consents.",
    "Shop skin and hair care products and collect them at the clinic.",
    "Me → My data: download your data or ask for a correction or deletion.",
  ],
};
