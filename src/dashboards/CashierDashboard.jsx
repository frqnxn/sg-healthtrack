// ✅ CashierDashboard.jsx — ALIGNED WORKFLOW FIX (Payments -> appointment_steps gate)
// Key fixes:
// 1) When cashier marks payment COMPLETED:
//    - Insert into payments ✅
//    - Update appointments.status => "in_progress" (NOT "completed") ✅
//    - UPSERT appointment_steps with payment_status="completed" ✅ (guarantees row exists)
// 2) Other dashboards (Nurse/Lab/Xray) should read appointment_steps.payment_status to unlock/show queues.
//    This code guarantees appointment_steps.payment_status is truly updated in Supabase.

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import jsPDF from "jspdf";

/* ---------------- HELPERS ---------------- */
function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function toMoney(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function toNumOrNull(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
function normalizeMethod(m) {
  const s = String(m || "").toLowerCase();
  if (s === "online_banking") return "online_banking";
  if (s === "e_wallet") return "e_wallet";
  return "cash";
}

/* ---------------- CSV ---------------- */
function downloadCSV(filename, rows) {
  const list = rows || [];
  if (!list.length) return;

  const escape = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const keys = Object.keys(list[0] || {});
  const csv = [
    keys.map(escape).join(","),
    ...list.map((r) => keys.map((k) => escape(r[k])).join(",")),
  ].join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------------- TESTS ---------------- */
function getSelectedTests(req) {
  if (!req) return [];
  const tests = [];
  if (req.lab_cbc_platelet) tests.push("CBC & Platelet");
  if (req.lab_blood_typing) tests.push("Blood Typing");
  if (req.lab_uric_acid) tests.push("Uric Acid");
  if (req.lab_cholesterol) tests.push("Cholesterol");
  if (req.lab_glucose) tests.push("Glucose");
  if (req.lab_bun) tests.push("BUN");
  if (req.lab_creatinine) tests.push("Creatinine");
  if (req.lab_urinalysis) tests.push("Urinalysis");
  if (req.lab_fecalysis) tests.push("Fecalysis");
  if (req.lab_pregnancy_test) tests.push("Pregnancy Test");
  if (req.lab_hbsag) tests.push("HBsAg");
  if (req.xray_chest) tests.push("Chest X-ray");
  const others = String(req.lab_others_text || "").trim();
  if (others) tests.push(`Others: ${others}`);
  return tests;
}

function TestBadges({ req }) {
  const tests = getSelectedTests(req);
  if (!tests.length) return <span style={{ opacity: 0.7 }}>None selected</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {tests.map((t) => (
        <span
          key={t}
          style={{
            padding: "4px 8px",
            borderRadius: 999,
            fontSize: 12,
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.10)",
            opacity: 0.95,
            whiteSpace: "nowrap",
          }}
        >
          {t}
        </span>
      ))}
    </div>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "10px 14px",
        borderRadius: 10,
        border: active
          ? "1px solid rgba(255,255,255,0.25)"
          : "1px solid rgba(255,255,255,0.10)",
        background: active ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)",
        fontWeight: 700,
      }}
    >
      {children}
    </button>
  );
}

export default function CashierDashboard({ session }) {
  const cashierId = session?.user?.id;

  /* ✅ tabs */
  const [tab, setTab] = useState("payments"); // payments | shift | report

  /* list rows (form slips) */
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const [selected, setSelected] = useState(null);

  /* latest payment for selected appointment */
  const [latest, setLatest] = useState(null);

  /* record payment form */
  const [status, setStatus] = useState("completed"); // completed | unpaid
  const [orNumber, setOrNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");

  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [packageAvailed, setPackageAvailed] = useState(false);
  const [packageName, setPackageName] = useState("");

  /* patient names */
  const [patientNameMap, setPatientNameMap] = useState({});
  const [latestByApptId, setLatestByApptId] = useState({});

  /* report */
  const [reportLoading, setReportLoading] = useState(false);
  const [reportRows, setReportRows] = useState([]);

  /* ✅ shift */
  const [shift, setShift] = useState(null);
  const [openingFloat, setOpeningFloat] = useState("");
  const [closingCash, setClosingCash] = useState("");
  const [shiftNotes, setShiftNotes] = useState("");
  const [shiftLoading, setShiftLoading] = useState(false);
  const [shiftPayments, setShiftPayments] = useState([]);

  /* ✅ expenses */
  const [shiftExpenses, setShiftExpenses] = useState([]);
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseMethod, setExpenseMethod] = useState("cash");
  const [expenseCategory, setExpenseCategory] = useState("");
  const [expenseVendor, setExpenseVendor] = useState("");
  const [expenseReceipt, setExpenseReceipt] = useState("");
  const [expenseNotes, setExpenseNotes] = useState("");

  async function loadPatientNames(patientIds = []) {
    const ids = Array.from(new Set((patientIds || []).filter(Boolean)));
    if (!ids.length) return;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", ids);
    if (error) return;
    setPatientNameMap((prev) => {
      const next = { ...prev };
      (data || []).forEach((p) => (next[p.id] = p.full_name || ""));
      return next;
    });
  }

  function patientNameFromId(patientId) {
    const name = patientNameMap?.[patientId];
    return name && String(name).trim() ? String(name).trim() : "(No name)";
  }

  const isLockedCompleted = useMemo(() => {
    return String(latest?.payment_status || "").toLowerCase() === "completed";
  }, [latest]);

  /* ---------------- SHIFT ---------------- */
  async function loadActiveShift() {
    if (!cashierId) return;
    setShiftLoading(true);

    const { data, error } = await supabase
      .from("cashier_shifts")
      .select("*")
      .eq("cashier_id", cashierId)
      .is("closed_at", null)
      .order("opened_at", { ascending: false })
      .limit(1);

    if (!error) {
      const row = data?.[0] || null;
      setShift(row);
      setOpeningFloat(row?.opening_float ?? "");
      setClosingCash(row?.closing_cash ?? "");
      setShiftNotes(row?.notes ?? "");
    }

    setShiftLoading(false);
  }

  async function openShift() {
    setMsg("");
    if (!cashierId) return setMsg("No cashier session.");
    setShiftLoading(true);

    const opening = toNumOrNull(openingFloat);

    const { data, error } = await supabase
      .from("cashier_shifts")
      .insert([
        {
          cashier_id: cashierId,
          opening_float: opening,
          notes: shiftNotes?.trim() || null,
          opened_at: new Date().toISOString(),
        },
      ])
      .select("*")
      .maybeSingle();

    if (error) {
      setShiftLoading(false);
      return setMsg(`Failed to open shift: ${error.message}`);
    }

    setShift(data || null);
    setShiftLoading(false);

    await Promise.all([loadShiftPayments(data), loadShiftExpenses(data)]);
  }

  async function closeShift() {
    setMsg("");
    if (!shift?.id) return;
    setShiftLoading(true);

    const closing = toNumOrNull(closingCash);

    const { data, error } = await supabase
      .from("cashier_shifts")
      .update({
        closed_at: new Date().toISOString(),
        closing_cash: closing,
        notes: shiftNotes?.trim() || null,
      })
      .eq("id", shift.id)
      .select("*")
      .maybeSingle();

    if (error) {
      setShiftLoading(false);
      return setMsg(`Failed to close shift: ${error.message}`);
    }

    setShift(data || null);
    setShiftLoading(false);

    await Promise.all([loadShiftPayments(data), loadShiftExpenses(data)]);
  }

  async function loadShiftPayments(shiftRow = shift) {
    if (!shiftRow?.id) {
      setShiftPayments([]);
      return;
    }

    setShiftLoading(true);

    const { data, error } = await supabase
      .from("payments")
      .select(
        "id, recorded_at, payment_status, amount, or_number, patient_id, appointment_id, payment_method, notes, shift_id"
      )
      .eq("payment_status", "completed")
      .eq("shift_id", shiftRow.id)
      .order("recorded_at", { ascending: false });

    if (error) {
      setShiftPayments([]);
      setShiftLoading(false);
      return setMsg(`Failed to load shift payments: ${error.message}`);
    }

    setShiftPayments(data || []);
    await loadPatientNames((data || []).map((p) => p.patient_id));
    setShiftLoading(false);
  }

  /* ---------------- EXPENSES ---------------- */
  async function loadShiftExpenses(shiftRow = shift) {
    if (!shiftRow?.id) {
      setShiftExpenses([]);
      return;
    }

    const { data, error } = await supabase
      .from("cashier_expenses")
      .select("*")
      .eq("shift_id", shiftRow.id)
      .order("spent_at", { ascending: false });

    if (error) {
      setShiftExpenses([]);
      return setMsg(`Failed to load shift expenses: ${error.message}`);
    }

    setShiftExpenses(data || []);
  }

  function clearExpenseForm() {
    setExpenseAmount("");
    setExpenseMethod("cash");
    setExpenseCategory("");
    setExpenseVendor("");
    setExpenseReceipt("");
    setExpenseNotes("");
  }

  async function addExpense() {
    setMsg("");
    if (!shift?.id) return setMsg("Please OPEN SHIFT first before adding expenses.");

    const amt = toNumOrNull(expenseAmount);
    if (amt === null || amt <= 0) return setMsg("Expense amount must be a positive number.");

    const payload = {
      shift_id: shift.id,
      cashier_id: cashierId,
      amount: amt,
      expense_method: expenseMethod || "cash",
      category: expenseCategory.trim() || null,
      vendor: expenseVendor.trim() || null,
      receipt_no: expenseReceipt.trim() || null,
      notes: expenseNotes.trim() || null,
      spent_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("cashier_expenses").insert([payload]);
    if (error) return setMsg(`Failed to add expense: ${error.message}`);

    setMsg("Expense recorded ✅");
    clearExpenseForm();
    await loadShiftExpenses();
  }

  async function voidExpense(expenseId) {
    setMsg("");
    if (!expenseId) return;

    const reason = prompt("Void reason (required):");
    if (!reason || !String(reason).trim()) return;

    const { error } = await supabase
      .from("cashier_expenses")
      .update({
        is_void: true,
        voided_at: new Date().toISOString(),
        void_reason: String(reason).trim(),
      })
      .eq("id", expenseId);

    if (error) return setMsg(`Failed to void expense: ${error.message}`);

    setMsg("Expense voided ✅");
    await loadShiftExpenses();
  }

  /* ---------------- UI FILTER: hide completed from list ---------------- */
  const visibleRows = useMemo(() => {
    return (rows || []).filter((r) => {
      const pay = latestByApptId[r.appointment_id];
      return String(pay?.payment_status || "").toLowerCase() !== "completed";
    });
  }, [rows, latestByApptId]);

  /* ---------------- SHIFT SUMMARY ---------------- */
  const shiftSummary = useMemo(() => {
    let total = 0,
      cash = 0,
      ewallet = 0,
      online = 0,
      count = 0;

    for (const p of shiftPayments) {
      const amt = Number(p.amount || 0);
      if (!Number.isFinite(amt)) continue;

      total += amt;
      count += 1;

      const method = normalizeMethod(p.payment_method);
      if (method === "cash") cash += amt;
      else if (method === "e_wallet") ewallet += amt;
      else if (method === "online_banking") online += amt;
    }

    return { total, cash, ewallet, online, count };
  }, [shiftPayments]);

  const expenseSummary = useMemo(() => {
    let total = 0,
      cash = 0,
      ewallet = 0,
      online = 0,
      count = 0;

    for (const e of shiftExpenses) {
      if (e.is_void) continue;

      const amt = Number(e.amount || 0);
      if (!Number.isFinite(amt)) continue;

      total += amt;
      count += 1;

      const method = normalizeMethod(e.expense_method);
      if (method === "cash") cash += amt;
      else if (method === "e_wallet") ewallet += amt;
      else if (method === "online_banking") online += amt;
    }

    return { total, cash, ewallet, online, count };
  }, [shiftExpenses]);

  const refundSummary = useMemo(() => {
    let total = 0,
      cash = 0;
    for (const e of shiftExpenses) {
      if (e.is_void) continue;
      const cat = String(e.category || "").toLowerCase();
      if (!cat.includes("refund")) continue;
      const amt = Number(e.amount || 0);
      if (!Number.isFinite(amt)) continue;
      total += amt;
      if (normalizeMethod(e.expense_method) === "cash") cash += amt;
    }
    return { total, cash };
  }, [shiftExpenses]);

  const cashReconciliation = useMemo(() => {
    const open = Number(shift?.opening_float || 0);
    const close = Number(shift?.closing_cash || 0);
    const expected = open + shiftSummary.cash - expenseSummary.cash;
    const variance = close - expected;
    return { open, close, expected, variance };
  }, [shift, shiftSummary.cash, expenseSummary.cash]);

  /* ---------------- PRINT SHIFT REPORT ---------------- */
  function printShiftReport() {
    if (!shift?.id) {
      setMsg("No active shift to print.");
      return;
    }

    const doc = new jsPDF();
    let y = 10;

    const line = (text = "") => {
      doc.text(String(text), 10, y);
      y += 6;
      if (y > 280) {
        doc.addPage();
        y = 10;
      }
    };

    doc.setFontSize(14);
    line("CLINIC CASHIER SHIFT REPORT");
    y += 2;

    doc.setFontSize(10);
    line(`Cashier: ${session?.user?.email || "—"}`);
    line(`Shift Status: ${shift.closed_at ? "CLOSED" : "OPEN"}`);
    line(`Opened: ${shift.opened_at ? new Date(shift.opened_at).toLocaleString() : "—"}`);
    line(`Closed: ${shift.closed_at ? new Date(shift.closed_at).toLocaleString() : "—"}`);

    y += 2;
    doc.line(10, y, 200, y);
    y += 6;

    doc.setFontSize(11);
    line("COLLECTIONS");
    doc.setFontSize(10);
    line(`Total: ${toMoney(shiftSummary.total)}`);
    line(`Cash: ${toMoney(shiftSummary.cash)}`);
    line(`Online Banking: ${toMoney(shiftSummary.online)}`);
    line(`E-wallet: ${toMoney(shiftSummary.ewallet)}`);

    y += 2;

    doc.setFontSize(11);
    line("EXPENSES");
    doc.setFontSize(10);
    line(`Total: ${toMoney(expenseSummary.total)}`);
    line(`Cash Out: ${toMoney(expenseSummary.cash)}`);

    y += 2;

    doc.setFontSize(11);
    line("REFUNDS (from expenses category)");
    doc.setFontSize(10);
    line(`Total: ${toMoney(refundSummary.total)}`);
    line(`Cash Refunded: ${toMoney(refundSummary.cash)}`);

    y += 2;

    doc.setFontSize(11);
    line("CASH RECONCILIATION");
    doc.setFontSize(10);
    line(`Opening Float: ${toMoney(cashReconciliation.open)}`);
    line(`Expected Cash: ${toMoney(cashReconciliation.expected)}`);
    line(`Closing Cash: ${toMoney(cashReconciliation.close)}`);
    line(`Variance: ${toMoney(cashReconciliation.variance)}`);

    y += 8;
    doc.line(10, y, 90, y);
    doc.line(120, y, 200, y);
    y += 4;
    doc.text("Cashier Signature", 10, y);
    doc.text("Supervisor Signature", 120, y);

    doc.save(`shift-report-${shift.id}-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  /* ---------------- FORM SLIPS + PAYMENTS ---------------- */
  async function loadSubmittedFormSlips() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("appointment_requirements")
      .select(
        `
        *,
        appointments!inner(
          id,
          patient_id,
          appointment_type,
          preferred_date,
          status,
          created_at
        )
      `
      )
      // ✅ Cashier should only see appointments waiting for payment
      .eq("appointments.status", "approved")
      .order("updated_at", { ascending: false });

    if (error) {
      setRows([]);
      setLoading(false);
      return setMsg(`Cannot load submitted Form Slips: ${error.message}`);
    }

    const list = (data || []).map((r) => ({
      ...r,
      appointment: r.appointments,
      appointment_id: r.appointments?.id || r.appointment_id,
      patient_id: r.appointments?.patient_id || r.patient_id,
    }));

    setRows(list);
    setLoading(false);

    await loadPatientNames(list.map((x) => x.patient_id));
    await loadLatestPaymentsForAppointments(list.map((x) => x.appointment_id));
  }

  async function loadLatestPaymentsForAppointments(appointmentIds = []) {
    const ids = Array.from(new Set((appointmentIds || []).filter(Boolean)));
    if (!ids.length) {
      setLatestByApptId({});
      return;
    }

    const { data, error } = await supabase
      .from("payments")
      .select(
        "appointment_id, recorded_at, payment_status, or_number, amount, notes, patient_id, payment_method, package_availed, package_name"
      )
      .in("appointment_id", ids)
      .order("recorded_at", { ascending: false });

    if (error) return;

    const map = {};
    for (const row of data || []) {
      if (!map[row.appointment_id]) map[row.appointment_id] = row;
    }
    setLatestByApptId(map);

    await loadPatientNames((data || []).map((p) => p.patient_id));
  }

  async function loadLatestPayment(appointmentId) {
    setLatest(null);
    if (!appointmentId) return;

    const { data, error } = await supabase
      .from("payments")
      .select(
        "id, recorded_at, payment_status, or_number, amount, notes, recorded_by, package_availed, package_name, payment_method"
      )
      .eq("appointment_id", appointmentId)
      .order("recorded_at", { ascending: false })
      .limit(1);

    if (error) return setMsg(`Failed to load latest payment: ${error.message}`);

    const row = data?.[0] || null;
    setLatest(row);

    setPackageAvailed(!!row?.package_availed);
    setPackageName(row?.package_name || "");
    setPaymentMethod(row?.payment_method || "cash");
  }

  function clearPaymentForm() {
    setStatus("completed");
    setOrNumber("");
    setAmount("");
    setNotes("");
    setPackageAvailed(false);
    setPackageName("");
    setPaymentMethod("cash");
  }

  async function onSelect(r) {
    setSelected(r);
    setMsg("");
    clearPaymentForm();
    await loadLatestPayment(r.appointment_id);
  }

  // ✅ CRITICAL: ensure appointment_steps exists + updates payment_status correctly
  async function upsertAppointmentStepsForPaid({ appointmentId, patientId }) {
    // NOTE: onConflict requires unique constraint on appointment_steps.appointment_id
    const { error } = await supabase
      .from("appointment_steps")
      .upsert(
        {
          appointment_id: appointmentId,
          patient_id: patientId,

          // core workflow
          registration_status: "completed", // safe default after admin approved/check-in
          payment_status: "completed",
          triage_status: "pending",
          lab_status: "pending",
          xray_status: "pending",
          doctor_status: "pending",
          release_status: "pending",

          updated_at: new Date().toISOString(),
        },
        { onConflict: "appointment_id" }
      );

    return error;
  }

  async function savePayment() {
  setMsg("");

  if (!selected) return setMsg("Please select a patient first.");
  if (!shift?.id) return setMsg("Please OPEN SHIFT first before recording payments.");
  if (isLockedCompleted) return setMsg("This appointment is already COMPLETED and is locked.");

  if (packageAvailed && !packageName.trim()) {
    return setMsg("Please enter the package name (since Package availed is checked).");
  }

  const amt = toNumOrNull(amount);

  if (status === "completed") {
    if (!orNumber.trim()) return setMsg("OR Number is required when marking COMPLETED.");
    if (amt === null || amt <= 0) return setMsg("Amount must be a positive number.");
  }

  const payload = {
    appointment_id: selected.appointment_id,
    patient_id: selected.patient_id,
    recorded_by: cashierId,

    payment_status: status,
    or_number: status === "completed" ? orNumber.trim() : null,
    amount: status === "completed" ? amt : null,
    notes: notes.trim() || null,
    recorded_at: new Date().toISOString(),

    package_availed: !!packageAvailed,
    package_name: packageAvailed ? (packageName.trim() || null) : null,
    payment_method: paymentMethod || "cash",

    shift_id: shift.id,
  };

  // 1) insert payment
  const { data: inserted, error: insErr } = await supabase
    .from("payments")
    .insert([payload])
    .select("*")
    .maybeSingle();

  if (insErr) return setMsg(`Failed to save payment: ${insErr.message}`);

  // 2) if completed => UPSERT appointment_steps (this is what nurse/lab/xray will follow)
  if (status === "completed") {
    const stepsUpsert = {
      appointment_id: selected.appointment_id,
      patient_id: selected.patient_id,

      // statuses
      registration_status: "completed", // keep if your flow expects this already done
      payment_status: "completed",
      triage_status: "pending",
      lab_status: "pending",
      xray_status: "pending",
      doctor_status: "pending",
      release_status: "pending",

      updated_at: new Date().toISOString(),
    };

    // ✅ UPSERT ensures row exists and updates even if missing
    const { error: stepErr } = await supabase
      .from("appointment_steps")
      .upsert([stepsUpsert], { onConflict: "appointment_id" });

    // optional: move appointment into clinic processing, but DO NOT mark overall completed
    const { error: apptErr } = await supabase
      .from("appointments")
      .update({ status: "in_progress" }) // ✅ important: don't use "completed" here
      .eq("id", selected.appointment_id);

    if (stepErr || apptErr) {
      setMsg(
        `Payment saved ✅ but failed to update flow: ${stepErr?.message || apptErr?.message}`
      );
    } else {
      setMsg("Payment saved ✅ Payment step marked COMPLETED ✅");
    }
  } else {
    setMsg("Payment saved ✅");
  }

  // 3) update UI instantly
  setLatest(inserted || null);
  setLatestByApptId((prev) => ({
    ...prev,
    [selected.appointment_id]: inserted || payload,
  }));

  clearPaymentForm();

  // 4) refresh
  await Promise.all([
    loadReport(),
    loadShiftPayments(),
    loadShiftExpenses(),
    loadSubmittedFormSlips(),
  ]);

  // 5) done
  if (status === "completed") {
    setSelected(null);
    setLatest(null);
    setTab("report");
  }
}


  /* ---------------- REPORT ---------------- */
  async function loadReport() {
    setReportLoading(true);

    const { data, error } = await supabase
      .from("payments")
      .select(
        "id, recorded_at, payment_status, or_number, amount, notes, patient_id, appointment_id, payment_method"
      )
      .eq("payment_status", "completed")
      .order("recorded_at", { ascending: false })
      .limit(200);

    if (error) {
      setReportRows([]);
      setReportLoading(false);
      return;
    }

    setReportRows(data || []);
    await loadPatientNames((data || []).map((r) => r.patient_id));
    setReportLoading(false);
  }

  const reportSummary = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    let totalToday = 0,
      total7d = 0,
      totalMonth = 0,
      totalAll = 0;
    let countToday = 0,
      count7d = 0,
      countMonth = 0,
      countAll = 0;

    for (const r of reportRows) {
      const dt = r.recorded_at ? new Date(r.recorded_at) : null;
      const amt = Number(r.amount || 0);
      if (!dt || !Number.isFinite(amt)) continue;

      totalAll += amt;
      countAll += 1;

      if (isSameDay(dt, now)) {
        totalToday += amt;
        countToday += 1;
      }
      if (dt >= weekStart) {
        total7d += amt;
        count7d += 1;
      }
      if (dt >= monthStart) {
        totalMonth += amt;
        countMonth += 1;
      }
    }

    return {
      totalToday,
      total7d,
      totalMonth,
      totalAll,
      countToday,
      count7d,
      countMonth,
      countAll,
    };
  }, [reportRows]);

  useEffect(() => {
    loadActiveShift();
    loadSubmittedFormSlips();
    loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!shift?.id) return;
    loadShiftPayments(shift);
    loadShiftExpenses(shift);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shift?.id]);

  /* Paid/Unpaid label */
  function paymentLabelFor(pay) {
    const s = String(pay?.payment_status || "").toLowerCase();
    if (!s) return "UNPAID";
    if (s === "completed") return "PAID";
    if (s === "unpaid") return "UNPAID";
    return s.toUpperCase();
  }

  return (
    <div>
      <h3>Cashier Dashboard</h3>
      <div style={{ opacity: 0.8 }}>Payments + Shift reconciliation + Expenses</div>

      {msg && <div style={{ marginTop: 10 }}>{msg}</div>}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        <TabButton active={tab === "payments"} onClick={() => setTab("payments")}>
          Payments
        </TabButton>
        <TabButton active={tab === "shift"} onClick={() => setTab("shift")}>
          Shift
        </TabButton>
        <TabButton active={tab === "report"} onClick={() => setTab("report")}>
          Report
        </TabButton>
      </div>

      {/* ================= TAB: PAYMENTS ================= */}
      {tab === "payments" && (
        <>
          {/* LIST */}
          <div className="card" style={{ marginTop: 12 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ opacity: 0.75, fontSize: 13 }}>
                Tip: Select patient → encode payment below.
              </div>
            </div>

            <div style={{ marginTop: 12, overflowX: "auto" }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Patient</th>
                    <th>Type</th>
                    <th>Date</th>
                    <th>Needed Tests</th>
                    <th>Status</th>
                    <th>Pick</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ opacity: 0.7 }}>
                        No pending (unpaid) patients right now.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((r, idx) => {
                      const appt = r.appointment || {};
                      const pay = latestByApptId[r.appointment_id];

                      return (
                        <tr
                          key={r.appointment_id}
                          onClick={() => onSelect(r)}
                          style={{ cursor: "pointer" }}
                        >
                          <td>
                            <b>{idx + 1}</b>
                          </td>
                          <td>
                            <b>{patientNameFromId(r.patient_id)}</b>
                          </td>
                          <td>{appt.appointment_type}</td>
                          <td>{appt.preferred_date}</td>
                          <td style={{ minWidth: 320 }}>
                            <TestBadges req={r} />
                          </td>
                          <td>
                            <b>{paymentLabelFor(pay)}</b>
                          </td>
                          <td>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelect(r);
                              }}
                            >
                              Select
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* RECORD PAYMENT */}
          <div className="card" style={{ marginTop: 12 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <h4 style={{ marginTop: 0 }}>Record Payment</h4>
              {!shift?.id ? (
                <div style={{ opacity: 0.85, fontSize: 13 }}>
                  ⚠️ Please <b>OPEN SHIFT</b> first.
                </div>
              ) : (
                <div style={{ opacity: 0.75, fontSize: 13 }}>
                  Shift: <b>{shift.closed_at ? "CLOSED" : "OPEN"}</b>
                </div>
              )}
            </div>

            {!selected ? (
              <div style={{ opacity: 0.8 }}>Select a patient above.</div>
            ) : (
              <>
                <div style={{ opacity: 0.9 }}>
                  <div>
                    Patient: <b>{patientNameFromId(selected.patient_id)}</b>
                  </div>
                  <div style={{ marginTop: 8, opacity: 0.75, fontSize: 13 }}>
                    Needed Tests
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <TestBadges req={selected} />
                  </div>
                </div>

                {latest ? (
                  <div style={{ opacity: 0.85, marginTop: 12 }}>
                    <b>Latest payment</b> (saved: {new Date(latest.recorded_at).toLocaleString()}):
                    <div style={{ marginTop: 6, lineHeight: 1.6 }}>
                      <div>
                        Status: <b>{String(latest.payment_status).toUpperCase()}</b>
                        {isLockedCompleted && (
                          <span style={{ marginLeft: 10, opacity: 0.8 }}>🔒 Locked</span>
                        )}
                      </div>
                      <div>OR #: {latest.or_number ?? "—"}</div>
                      <div>Amount: {latest.amount ?? "—"}</div>
                      <div>Notes: {latest.notes ?? "—"}</div>
                      <div>
                        Method:{" "}
                        <b>
                          {(latest.payment_method || "cash")
                            .replaceAll("_", " ")
                            .toUpperCase()}
                        </b>
                      </div>
                      <div>
                        Package:{" "}
                        <b>{latest.package_availed ? latest.package_name || "YES" : "NO"}</b>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ opacity: 0.7, marginTop: 10 }}>No payment recorded yet.</div>
                )}

                <div
                  style={{
                    marginTop: 12,
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(240px, 1fr))",
                    gap: 10,
                  }}
                >
                  <label>
                    Payment Status
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={isLockedCompleted}
                    >
                      <option value="completed">Completed</option>
                      <option value="unpaid">Unpaid</option>
                    </select>
                  </label>

                  <label>
                    OR Number
                    <input
                      value={orNumber}
                      onChange={(e) => setOrNumber(e.target.value)}
                      placeholder="e.g. OR-12345"
                      disabled={isLockedCompleted || status !== "completed"}
                    />
                  </label>

                  <label>
                    Amount
                    <input
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="e.g. 500"
                      disabled={isLockedCompleted || status !== "completed"}
                    />
                  </label>

                  <label>
                    Payment Method
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      disabled={isLockedCompleted}
                    >
                      <option value="cash">Cash</option>
                      <option value="online_banking">Online Banking</option>
                      <option value="e_wallet">E-wallet</option>
                    </select>
                  </label>

                  <label
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={packageAvailed}
                      onChange={(e) => setPackageAvailed(e.target.checked)}
                      disabled={isLockedCompleted}
                    />
                    Package availed
                  </label>

                  <label>
                    Package name (if availed)
                    <input
                      value={packageName}
                      onChange={(e) => setPackageName(e.target.value)}
                      placeholder="e.g. Pre-employment Package"
                      disabled={isLockedCompleted || !packageAvailed}
                    />
                  </label>

                  <label style={{ gridColumn: "1 / -1" }}>
                    Notes
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="optional"
                      disabled={isLockedCompleted}
                    />
                  </label>
                </div>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
                  <button onClick={savePayment} disabled={isLockedCompleted || !shift?.id}>
                    Save payment
                  </button>
                  <button onClick={clearPaymentForm} disabled={isLockedCompleted}>
                    Clear
                  </button>
                </div>
              </>
            )}

            <div style={{ marginTop: 12, opacity: 0.7, fontSize: 13 }}>
              Logged in as: <b>{session?.user?.email}</b>
            </div>
          </div>
        </>
      )}

      {/* ================= TAB: SHIFT ================= */}
      {tab === "shift" && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <h4 style={{ marginTop: 0, marginBottom: 6 }}>Shift Control</h4>
              <div style={{ opacity: 0.75, fontSize: 13 }}>
                Open shift before encoding payments & expenses. Close shift for reconciliation.
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={printShiftReport} disabled={!shift?.id}>
                Print Report
              </button>
              {shift?.id ? (
                <button onClick={closeShift} disabled={shiftLoading}>
                  {shiftLoading ? "Closing..." : "Close Shift"}
                </button>
              ) : (
                <button onClick={openShift} disabled={shiftLoading}>
                  {shiftLoading ? "Opening..." : "Open Shift"}
                </button>
              )}
            </div>
          </div>

          <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(2, minmax(260px, 1fr))", gap: 10 }}>
            <label>
              Opening Float (optional)
              <input
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
                placeholder="e.g. 1000"
                disabled={!!shift?.id}
              />
            </label>

            <label>
              Closing Cash Counted (optional)
              <input
                value={closingCash}
                onChange={(e) => setClosingCash(e.target.value)}
                placeholder="e.g. 5000"
                disabled={!shift?.id || !!shift?.closed_at}
              />
            </label>

            <label style={{ gridColumn: "1 / -1" }}>
              Notes (optional)
              <input
                value={shiftNotes}
                onChange={(e) => setShiftNotes(e.target.value)}
                placeholder="Shift notes..."
                disabled={!!shift?.closed_at}
              />
            </label>
          </div>

          <div style={{ marginTop: 12, opacity: 0.85, fontSize: 13, lineHeight: 1.6 }}>
            <div>
              Status: <b>{shift?.id ? (shift.closed_at ? "CLOSED" : "OPEN") : "NO ACTIVE SHIFT"}</b>
            </div>
            {shift?.opened_at && (
              <div>
                Opened: <b>{new Date(shift.opened_at).toLocaleString()}</b>
              </div>
            )}
            {shift?.closed_at && (
              <div>
                Closed: <b>{new Date(shift.closed_at).toLocaleString()}</b>
              </div>
            )}
          </div>

          {/* Summary cards */}
          <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(4, minmax(200px, 1fr))", gap: 10 }}>
            <div className="card">
              <b>Collections</b>
              <div style={{ marginTop: 8 }}>
                <b>{toMoney(shiftSummary.total)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Tx: {shiftSummary.count}</div>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Cash: {toMoney(shiftSummary.cash)}</div>
              </div>
            </div>

            <div className="card">
              <b>Expenses</b>
              <div style={{ marginTop: 8 }}>
                <b>{toMoney(expenseSummary.total)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Items: {expenseSummary.count}</div>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Cash out: {toMoney(expenseSummary.cash)}</div>
              </div>
            </div>

            <div className="card">
              <b>Expected Cash Drawer</b>
              <div style={{ marginTop: 8, opacity: 0.9 }}>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Opening: {toMoney(cashReconciliation.open)}</div>
                <div style={{ opacity: 0.75, fontSize: 13 }}>+ Cash in: {toMoney(shiftSummary.cash)}</div>
                <div style={{ opacity: 0.75, fontSize: 13 }}>- Cash out: {toMoney(expenseSummary.cash)}</div>
                <div style={{ marginTop: 6 }}>
                  <b>{toMoney(cashReconciliation.expected)}</b>
                </div>
              </div>
            </div>

            <div className="card">
              <b>Variance</b>
              <div style={{ marginTop: 8, opacity: 0.9 }}>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Closing: {toMoney(cashReconciliation.close)}</div>
                <div style={{ marginTop: 6 }}>
                  <b>{toMoney(cashReconciliation.variance)}</b>
                </div>
              </div>
            </div>
          </div>

          {/* Expenses */}
          <div className="card" style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <b>Record Expense</b>
                <div style={{ opacity: 0.75, fontSize: 13, marginTop: 4 }}>
                  Don’t delete expenses. Void for transparency (audit trail).
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  onClick={() =>
                    downloadCSV(
                      `shift_expenses_${shift?.id || "no_shift"}.csv`,
                      (shiftExpenses || []).map((e) => ({
                        spent_at: e.spent_at,
                        amount: e.amount,
                        method: e.expense_method,
                        category: e.category,
                        vendor: e.vendor,
                        receipt_no: e.receipt_no,
                        notes: e.notes,
                        is_void: e.is_void,
                        void_reason: e.void_reason,
                      }))
                    )
                  }
                  disabled={!shiftExpenses.length}
                >
                  Export CSV
                </button>
              </div>
            </div>

            {!shift?.id ? (
              <div style={{ marginTop: 10, opacity: 0.8 }}>
                Open shift first to record expenses.
              </div>
            ) : (
              <>
                <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "repeat(3, minmax(220px, 1fr))", gap: 10 }}>
                  <label>
                    Amount
                    <input value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} placeholder="e.g. 200" />
                  </label>

                  <label>
                    Method
                    <select value={expenseMethod} onChange={(e) => setExpenseMethod(e.target.value)}>
                      <option value="cash">Cash</option>
                      <option value="online_banking">Online Banking</option>
                      <option value="e_wallet">E-wallet</option>
                    </select>
                  </label>

                  <label>
                    Category
                    <input value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)} placeholder="e.g. Supplies / Refund / Petty cash" />
                  </label>

                  <label>
                    Vendor (optional)
                    <input value={expenseVendor} onChange={(e) => setExpenseVendor(e.target.value)} placeholder="e.g. Mercury Drug" />
                  </label>

                  <label>
                    Receipt # (optional)
                    <input value={expenseReceipt} onChange={(e) => setExpenseReceipt(e.target.value)} placeholder="e.g. RCPT-001" />
                  </label>

                  <label>
                    Notes (optional)
                    <input value={expenseNotes} onChange={(e) => setExpenseNotes(e.target.value)} placeholder="details..." />
                  </label>
                </div>

                <div style={{ marginTop: 10, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button onClick={addExpense}>Add expense</button>
                  <button onClick={clearExpenseForm}>Clear</button>
                </div>

                <div style={{ marginTop: 12, overflowX: "auto" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Category</th>
                        <th>Vendor</th>
                        <th>Receipt</th>
                        <th>Notes</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shiftExpenses.length === 0 ? (
                        <tr>
                          <td colSpan="9" style={{ opacity: 0.7 }}>
                            No expenses yet.
                          </td>
                        </tr>
                      ) : (
                        shiftExpenses.slice(0, 25).map((e) => (
                          <tr key={e.id} style={{ opacity: e.is_void ? 0.5 : 1 }}>
                            <td>{e.spent_at ? new Date(e.spent_at).toLocaleString() : "—"}</td>
                            <td>
                              <b>{toMoney(e.amount)}</b>
                            </td>
                            <td>
                              <b>{normalizeMethod(e.expense_method).replaceAll("_", " ").toUpperCase()}</b>
                            </td>
                            <td>{e.category ?? "—"}</td>
                            <td>{e.vendor ?? "—"}</td>
                            <td>{e.receipt_no ?? "—"}</td>
                            <td>{e.notes ?? "—"}</td>
                            <td>{e.is_void ? `VOID${e.void_reason ? ` (${e.void_reason})` : ""}` : "ACTIVE"}</td>
                            <td>{e.is_void ? "—" : <button onClick={() => voidExpense(e.id)}>Void</button>}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  <div style={{ marginTop: 8, opacity: 0.7, fontSize: 12 }}>
                    Showing latest 25 expenses.
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Shift payments CSV */}
          <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              onClick={() =>
                downloadCSV(
                  `shift_payments_${shift?.id || "no_shift"}.csv`,
                  (shiftPayments || []).map((p) => ({
                    recorded_at: p.recorded_at,
                    patient_id: p.patient_id,
                    appointment_id: p.appointment_id,
                    or_number: p.or_number,
                    amount: p.amount,
                    payment_method: p.payment_method,
                    notes: p.notes,
                  }))
                )
              }
              disabled={!shiftPayments.length}
            >
              Export Shift Payments CSV
            </button>
          </div>
        </div>
      )}

      {/* ================= TAB: REPORT ================= */}
      {tab === "report" && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <h4 style={{ marginTop: 0, marginBottom: 6 }}>Cashier Report</h4>
              <div style={{ opacity: 0.75, fontSize: 13 }}>
                Tracks COMPLETED transactions (payments table).
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                onClick={() =>
                  downloadCSV(
                    `cashier_report_${new Date().toISOString().slice(0, 10)}.csv`,
                    (reportRows || []).map((r) => ({
                      recorded_at: r.recorded_at,
                      patient_id: r.patient_id,
                      appointment_id: r.appointment_id,
                      or_number: r.or_number,
                      amount: r.amount,
                      method: r.payment_method,
                      notes: r.notes,
                    }))
                  )
                }
                disabled={!reportRows.length}
              >
                Export CSV
              </button>
            </div>
          </div>

          <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(4, minmax(200px, 1fr))", gap: 10 }}>
            <div className="card">
              <b>Today</b>
              <div style={{ marginTop: 8 }}>
                Total: <b>{toMoney(reportSummary.totalToday)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Tx: {reportSummary.countToday}</div>
              </div>
            </div>
            <div className="card">
              <b>Last 7 days</b>
              <div style={{ marginTop: 8 }}>
                Total: <b>{toMoney(reportSummary.total7d)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Tx: {reportSummary.count7d}</div>
              </div>
            </div>
            <div className="card">
              <b>This month</b>
              <div style={{ marginTop: 8 }}>
                Total: <b>{toMoney(reportSummary.totalMonth)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Tx: {reportSummary.countMonth}</div>
              </div>
            </div>
            <div className="card">
              <b>Recent total</b>
              <div style={{ marginTop: 8 }}>
                Total: <b>{toMoney(reportSummary.totalAll)}</b>
                <div style={{ opacity: 0.75, fontSize: 13 }}>Tx: {reportSummary.countAll}</div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 12, overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>OR #</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ opacity: 0.7 }}>
                      No completed transactions yet.
                    </td>
                  </tr>
                ) : (
                  reportRows.slice(0, 50).map((r) => (
                    <tr key={r.id}>
                      <td>{r.recorded_at ? new Date(r.recorded_at).toLocaleString() : "—"}</td>
                      <td>{patientNameFromId(r.patient_id)}</td>
                      <td>{r.or_number ?? "—"}</td>
                      <td>
                        <b>{toMoney(r.amount)}</b>
                      </td>
                      <td>{normalizeMethod(r.payment_method).replaceAll("_", " ").toUpperCase()}</td>
                      <td>{r.notes ?? "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <div style={{ marginTop: 8, opacity: 0.7, fontSize: 12 }}>
              Showing latest 50 rows.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
