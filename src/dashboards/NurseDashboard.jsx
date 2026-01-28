// src/dashboards/NurseDashboard.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

/* ---------------- UI helpers (minimal, modern) ---------------- */
function Pill({ tone = "neutral", children }) {
  const map = {
    neutral: { bg: "rgba(148,163,184,0.14)", border: "rgba(148,163,184,0.25)", color: "rgba(226,232,240,0.95)" },
    ok: { bg: "rgba(34,197,94,0.16)", border: "rgba(34,197,94,0.32)", color: "rgba(34,197,94,0.95)" },
    warn: { bg: "rgba(234,179,8,0.16)", border: "rgba(234,179,8,0.32)", color: "rgba(234,179,8,0.95)" },
    danger: { bg: "rgba(239,68,68,0.16)", border: "rgba(239,68,68,0.32)", color: "rgba(239,68,68,0.95)" },
  };
  const t = map[tone] || map.neutral;
  return (
    <span style={{ padding: "4px 10px", borderRadius: 999, fontSize: 12, border: `1px solid ${t.border}`, background: t.bg, color: t.color, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

function SectionTitle({ title, subtitle }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ fontWeight: 900, fontSize: 14 }}>{title}</div>
      {subtitle ? <div style={{ opacity: 0.75, fontSize: 13 }}>{subtitle}</div> : null}
    </div>
  );
}

export default function NurseDashboard({ session }) {
  const nurseId = session?.user?.id;

  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const [queue, setQueue] = useState([]); // paid patients only
  const [patientNameMap, setPatientNameMap] = useState({});

  const [selected, setSelected] = useState(null); // { appointment_id, patient_id, ... }
  const [stepsRow, setStepsRow] = useState(null);

  // requirements + notes + vitals history
  const [reqRow, setReqRow] = useState(null);

  const [vitalsHistory, setVitalsHistory] = useState([]);
  const [vitalsLoading, setVitalsLoading] = useState(false);

  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // ✅ NEW: triage checklist
  const [triageRow, setTriageRow] = useState(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [savingTriage, setSavingTriage] = useState(false);

  const [triageDraft, setTriageDraft] = useState({
    chief_complaint: "",
    allergies: "",
    current_medications: "",
    pregnancy_possible: false,
    last_meal_time: "",

    has_fever: false,
    has_cough: false,
    has_sore_throat: false,
    has_shortness_of_breath: false,
    has_chest_pain: false,
    has_dizziness: false,
    has_headache: false,
    has_nausea_vomiting: false,
    has_diarrhea: false,

    needs_repeat_bp: false,
    fit_for_exam: true,

    triage_notes: "",
  });

  // vitals form
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [tempC, setTempC] = useState("");

  async function loadPatientNames(ids) {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    if (!uniq.length) return;

    const { data, error } = await supabase.from("profiles").select("id, full_name").in("id", uniq);
    if (error) return;

    setPatientNameMap((prev) => {
      const next = { ...prev };
      (data || []).forEach((p) => (next[p.id] = p.full_name || ""));
      return next;
    });
  }

  function patientName(id) {
    return patientNameMap[id]?.trim() || "(No name)";
  }

  /* ---------------- QUEUE (DO NOT CHANGE LOGIC) ---------------- */
  async function loadPaidQueue() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("appointment_steps")
      .select(
        `
        appointment_id,
        payment_status,
        triage_status,
        appointments:appointment_id (
          id,
          patient_id,
          appointment_type,
          preferred_date,
          status,
          created_at
        )
      `
      )
      .eq("payment_status", "completed")
      .neq("triage_status", "completed")
      .order("updated_at", { ascending: true });

    if (error) {
      setQueue([]);
      setLoading(false);
      return setMsg(`Failed to load paid queue: ${error.message}`);
    }

    const rows =
      (data || [])
        .map((r) => {
          const appt = r.appointments;
          if (!appt?.id) return null;
          return {
            appointment_id: r.appointment_id,
            patient_id: appt.patient_id,
            appointment_type: appt.appointment_type,
            preferred_date: appt.preferred_date,
            created_at: appt.created_at,
            payment_status: r.payment_status,
            triage_status: r.triage_status,
          };
        })
        .filter(Boolean) || [];

    setQueue(rows);
    await loadPatientNames(rows.map((x) => x.patient_id));
    setLoading(false);
  }

  async function loadVitalsHistory(row) {
    if (!row?.appointment_id || !row?.patient_id) return;
    setVitalsLoading(true);

    const { data, error } = await supabase
      .from("vitals")
      .select("id, patient_id, appointment_id, recorded_at, recorded_by, height_cm, weight_kg, systolic, diastolic, heart_rate, temperature_c")
      .eq("appointment_id", row.appointment_id)
      .eq("patient_id", row.patient_id)
      .order("recorded_at", { ascending: false })
      .limit(10);

    if (error) {
      setVitalsHistory([]);
      setVitalsLoading(false);
      return;
    }

    setVitalsHistory(data || []);
    setVitalsLoading(false);
  }

  async function loadRequirements(row) {
    if (!row?.appointment_id) return;
    const { data, error } = await supabase
      .from("appointment_requirements")
      .select("*")
      .eq("appointment_id", row.appointment_id)
      .maybeSingle();

    if (error) {
      setReqRow(null);
      return;
    }
    setReqRow(data || null);
  }

  async function loadNotes(row) {
    if (!row?.appointment_id) return;
    setNotesLoading(true);

    const { data, error } = await supabase
      .from("appointment_notes")
      .select("id, appointment_id, patient_id, note_type, body, created_by, created_at")
      .eq("appointment_id", row.appointment_id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      setNotes([]);
      setNotesLoading(false);
      return;
    }

    setNotes(data || []);
    setNotesLoading(false);
  }

  // ✅ NEW: load triage checklist row
  async function loadTriage(row) {
    if (!row?.appointment_id) return;
    setTriageLoading(true);

    const { data, error } = await supabase
      .from("appointment_triage")
      .select("*")
      .eq("appointment_id", row.appointment_id)
      .maybeSingle();

    if (error) {
      setTriageRow(null);
      setTriageLoading(false);
      return;
    }

    setTriageRow(data || null);

    // hydrate draft
    const d = data || {};
    setTriageDraft((prev) => ({
      ...prev,
      chief_complaint: d.chief_complaint || "",
      allergies: d.allergies || "",
      current_medications: d.current_medications || "",
      pregnancy_possible: !!d.pregnancy_possible,
      last_meal_time: d.last_meal_time || "",

      has_fever: !!d.has_fever,
      has_cough: !!d.has_cough,
      has_sore_throat: !!d.has_sore_throat,
      has_shortness_of_breath: !!d.has_shortness_of_breath,
      has_chest_pain: !!d.has_chest_pain,
      has_dizziness: !!d.has_dizziness,
      has_headache: !!d.has_headache,
      has_nausea_vomiting: !!d.has_nausea_vomiting,
      has_diarrhea: !!d.has_diarrhea,

      needs_repeat_bp: !!d.needs_repeat_bp,
      fit_for_exam: typeof d.fit_for_exam === "boolean" ? d.fit_for_exam : true,

      triage_notes: d.triage_notes || "",
    }));

    setTriageLoading(false);
  }

  // ✅ NEW: save triage checklist (UPSERT 1 row per appointment)
  async function saveTriage() {
    if (!selected?.appointment_id || !selected?.patient_id) return;

    setSavingTriage(true);
    setMsg("");

    const payload = {
      appointment_id: selected.appointment_id,
      patient_id: selected.patient_id,

      chief_complaint: triageDraft.chief_complaint || null,
      allergies: triageDraft.allergies || null,
      current_medications: triageDraft.current_medications || null,
      pregnancy_possible: !!triageDraft.pregnancy_possible,
      last_meal_time: triageDraft.last_meal_time || null,

      has_fever: !!triageDraft.has_fever,
      has_cough: !!triageDraft.has_cough,
      has_sore_throat: !!triageDraft.has_sore_throat,
      has_shortness_of_breath: !!triageDraft.has_shortness_of_breath,
      has_chest_pain: !!triageDraft.has_chest_pain,
      has_dizziness: !!triageDraft.has_dizziness,
      has_headache: !!triageDraft.has_headache,
      has_nausea_vomiting: !!triageDraft.has_nausea_vomiting,
      has_diarrhea: !!triageDraft.has_diarrhea,

      needs_repeat_bp: !!triageDraft.needs_repeat_bp,
      fit_for_exam: !!triageDraft.fit_for_exam,

      triage_notes: triageDraft.triage_notes || null,

      updated_by: nurseId,
      updated_at: new Date().toISOString(),
    };

    // If first time, set created_by too
    if (!triageRow?.id) {
      payload.created_by = nurseId;
      payload.created_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("appointment_triage")
      .upsert(payload, { onConflict: "appointment_id" })
      .select("*")
      .maybeSingle();

    if (error) {
      setSavingTriage(false);
      return setMsg(`Failed to save triage checklist: ${error.message}`);
    }

    setTriageRow(data || null);
    setSavingTriage(false);
    setMsg("Triage checklist saved ✅");
    setTimeout(() => setMsg(""), 1200);
  }

  async function addNote() {
    if (!selected?.appointment_id || !selected?.patient_id) return;
    const body = (newNote || "").trim();
    if (!body) return;

    setSavingNote(true);
    setMsg("");

    const payload = {
      appointment_id: selected.appointment_id,
      patient_id: selected.patient_id,
      note_type: "triage",
      body,
      created_by: nurseId,
    };

    const { error } = await supabase.from("appointment_notes").insert(payload);

    if (error) {
      setSavingNote(false);
      return setMsg(`Failed to save note: ${error.message}`);
    }

    setNewNote("");
    await loadNotes(selected);
    setSavingNote(false);
  }

  async function openPatient(row) {
    setMsg("");
    setSelected(row);
    setStepsRow(null);
    setReqRow(null);
    setVitalsHistory([]);
    setNotes([]);
    setNewNote("");
    setTriageRow(null);

    const { data, error } = await supabase
      .from("appointment_steps")
      .select("*")
      .eq("appointment_id", row.appointment_id)
      .maybeSingle();

    if (error) return setMsg(`Failed to load steps: ${error.message}`);
    setStepsRow(data || null);

    await loadVitalsHistory(row);
    await loadRequirements(row);
    await loadNotes(row);
    await loadTriage(row);
  }

  async function notifyPatient(patientId, title, body) {
    if (!patientId) return;
    try {
      await supabase.from("notifications").insert({
        patient_id: patientId,
        title,
        body,
        created_at: new Date().toISOString(),
        is_read: false,
        read_at: null,
      });
    } catch (_e) {}
  }

  async function saveVitals() {
    if (!selected?.appointment_id) return;

    const paidNow = String(stepsRow?.payment_status || "").toLowerCase() === "completed";
    if (!paidNow) return setMsg("Payment must be completed before vitals.");

    setMsg("");

    const payload = {
      appointment_id: selected.appointment_id,
      patient_id: selected.patient_id,
      recorded_by: nurseId,
      height_cm: heightCm === "" ? null : Number(heightCm),
      weight_kg: weightKg === "" ? null : Number(weightKg),
      systolic: systolic === "" ? null : Number(systolic),
      diastolic: diastolic === "" ? null : Number(diastolic),
      heart_rate: heartRate === "" ? null : Number(heartRate),
      temperature_c: tempC === "" ? null : Number(tempC),
    };

    const { error: vitErr } = await supabase.from("vitals").insert(payload);
    if (vitErr) return setMsg(vitErr.message);

    const { error: stepErr } = await supabase
      .from("appointment_steps")
      .update({
        triage_status: "completed",
        updated_at: new Date().toISOString(),
        done_by: nurseId,
        done_at: new Date().toISOString(),
      })
      .eq("appointment_id", selected.appointment_id);

    if (stepErr) return setMsg(`Vitals saved but failed to update steps: ${stepErr.message}`);

    await notifyPatient(
      selected.patient_id,
      "Vitals completed",
      "Your vital signs were recorded. Please proceed to the next step (Lab/X-ray) if required."
    );

    setMsg("Vitals saved ✅ Triage marked COMPLETED ✅");

    setHeightCm("");
    setWeightKg("");
    setSystolic("");
    setDiastolic("");
    setHeartRate("");
    setTempC("");

    setSelected(null);
    setStepsRow(null);
    setReqRow(null);
    setVitalsHistory([]);
    setNotes([]);
    setNewNote("");
    setTriageRow(null);

    await loadPaidQueue();
  }

  useEffect(() => {
    loadPaidQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paid = useMemo(
    () => String(stepsRow?.payment_status || "").toLowerCase() === "completed",
    [stepsRow]
  );

  function requirementsSummary(r) {
    if (!r) return "No form slip / requirements found yet.";
    const items = [];
    const pushIf = (k, label) => {
      if (r[k] === true) items.push(label);
    };

    pushIf("lab_cbc_platelet", "CBC & Platelet");
    pushIf("lab_blood_typing", "Blood Typing");
    pushIf("lab_uric_acid", "Uric Acid");
    pushIf("lab_cholesterol", "Cholesterol");
    pushIf("lab_glucose", "Glucose");
    pushIf("lab_bun", "BUN");
    pushIf("lab_creatinine", "Creatinine");
    pushIf("lab_urinalysis", "Urinalysis");
    pushIf("lab_fecalysis", "Fecalysis");
    pushIf("lab_pregnancy_test", "Pregnancy Test");
    pushIf("lab_hbsag", "HBsAg");
    pushIf("xray_chest", "Chest X-ray");

    if (r.lab_others_text && String(r.lab_others_text).trim()) {
      items.push(`Others: ${String(r.lab_others_text).trim()}`);
    }

    if (!items.length) return "No lab/x-ray items checked yet.";
    return items.join(" • ");
  }

  const triageSaved = !!triageRow?.id;

  const ChecklistItem = ({ k, label }) => (
    <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={!!triageDraft[k]}
        onChange={(e) => setTriageDraft((d) => ({ ...d, [k]: e.target.checked }))}
      />
      <span style={{ opacity: 0.9 }}>{label}</span>
    </label>
  );

  return (
    <div className="nd-shell">
      {/* Sidebar */}
      <aside className="nd-side card no-print">
        <div className="nd-brand">SG HealthTrack</div>

        <div className="nd-muted" style={{ marginTop: 10 }}>
          Queue shows <b>PAID</b> patients only.
        </div>

        <div className="nd-divider" />

        <div className="nd-muted">
          Logged in as
          <div style={{ marginTop: 6, fontWeight: 800, opacity: 0.95 }}>{session?.user?.email}</div>
        </div>
      </aside>

      {/* Main */}
      <main className="nd-main">
        <div className="nd-head">
          <div>
            <h3 style={{ margin: 0 }}>Nurse Dashboard</h3>
            <div className="nd-muted" style={{ marginTop: 6 }}>
              Vitals encoding (unlocked after payment)
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {selected ? (
              <>
                <Pill tone={triageSaved ? "ok" : "warn"}>{triageSaved ? "Triage Checklist Saved" : "Triage Checklist Pending"}</Pill>
                <Pill tone={paid ? "ok" : "warn"}>{paid ? "Payment Verified" : "Payment Required"}</Pill>
              </>
            ) : (
              <Pill tone="neutral">{queue.length} in queue</Pill>
            )}
          </div>
        </div>

        {msg && <div className="nd-alert">{msg}</div>}

        {/* Queue */}
        <section className="card nd-card">
          <SectionTitle
            title="Queue (Paid Patients)"
            subtitle="Patients are removed after vitals are saved (triage completed)."
          />

          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Patient</th>
                  <th style={{ width: 150 }}>Type</th>
                  <th style={{ width: 140 }}>Date</th>
                  <th style={{ width: 110 }} />
                </tr>
              </thead>
              <tbody>
                {queue.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ opacity: 0.7 }}>
                      No paid patients yet.
                    </td>
                  </tr>
                ) : (
                  queue.map((r, idx) => (
                    <tr key={r.appointment_id}>
                      <td>
                        <b>{idx + 1}</b>
                      </td>
                      <td>
                        <b>{patientName(r.patient_id)}</b>
                      </td>
                      <td>{r.appointment_type}</td>
                      <td>{r.preferred_date}</td>
                      <td>
                        <button className="nd-btn" onClick={() => openPatient(r)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Patient Panels */}
        {!selected ? (
          <section className="card nd-card" style={{ marginTop: 12 }}>
            <div className="nd-muted">Select a patient from the queue above.</div>
          </section>
        ) : (
          <div className="nd-grid" style={{ marginTop: 12 }}>
            {/* Patient Summary */}
            <section className="card nd-card nd-span-12">
              <div className="nd-row">
                <div>
                  <div style={{ fontWeight: 900, fontSize: 16 }}>{patientName(selected.patient_id)}</div>
                  <div className="nd-muted" style={{ marginTop: 6 }}>
                    Type: <b>{selected.appointment_type}</b> • Date: <b>{selected.preferred_date}</b>
                  </div>
                </div>

                <div className="nd-actions">
                  <button
                    className="nd-btn nd-btn-ghost"
                    onClick={() => {
                      setSelected(null);
                      setStepsRow(null);
                      setReqRow(null);
                      setVitalsHistory([]);
                      setNotes([]);
                      setNewNote("");
                      setTriageRow(null);
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>

              <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Pill tone={paid ? "ok" : "warn"}>{paid ? "Payment Completed" : "Vitals Locked (Unpaid)"}</Pill>
                <Pill tone={triageSaved ? "ok" : "warn"}>{triageSaved ? "Triage Saved" : "Triage Not Saved"}</Pill>
              </div>

              <div style={{ marginTop: 12, opacity: 0.9, fontSize: 13, lineHeight: 1.6 }}>
                <b>Form Slip / Requirements:</b> <span style={{ opacity: 0.85 }}>{requirementsSummary(reqRow)}</span>
              </div>
            </section>

            {/* ✅ TRIAGE CHECKLIST */}
            <section className="card nd-card nd-span-12">
              <SectionTitle
                title="Triage Checklist"
                subtitle="Record basic screening and nurse assessment before/alongside vitals."
              />

              {triageLoading ? (
                <div className="nd-muted" style={{ marginTop: 10 }}>
                  Loading triage checklist...
                </div>
              ) : (
                <>
                  <div className="nd-grid" style={{ marginTop: 12 }}>
                    <div className="nd-span-7">
                      <div className="nd-muted" style={{ marginBottom: 8 }}>Chief complaint</div>
                      <input
                        className="nd-input"
                        value={triageDraft.chief_complaint}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, chief_complaint: e.target.value }))}
                        placeholder="e.g., cough, dizziness, annual checkup"
                      />
                    </div>

                    <div className="nd-span-5">
                      <div className="nd-muted" style={{ marginBottom: 8 }}>Last meal time (optional)</div>
                      <input
                        className="nd-input"
                        value={triageDraft.last_meal_time}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, last_meal_time: e.target.value }))}
                        placeholder="e.g., 7:30 AM"
                      />
                    </div>

                    <div className="nd-span-6">
                      <div className="nd-muted" style={{ marginBottom: 8 }}>Allergies (optional)</div>
                      <input
                        className="nd-input"
                        value={triageDraft.allergies}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, allergies: e.target.value }))}
                        placeholder="e.g., Penicillin, seafood"
                      />
                    </div>

                    <div className="nd-span-6">
                      <div className="nd-muted" style={{ marginBottom: 8 }}>Current medications (optional)</div>
                      <input
                        className="nd-input"
                        value={triageDraft.current_medications}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, current_medications: e.target.value }))}
                        placeholder="e.g., Losartan, Metformin"
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={!!triageDraft.pregnancy_possible}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, pregnancy_possible: e.target.checked }))}
                      />
                      <span style={{ opacity: 0.9 }}>Pregnancy possible</span>
                    </label>

                    <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={!!triageDraft.needs_repeat_bp}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, needs_repeat_bp: e.target.checked }))}
                      />
                      <span style={{ opacity: 0.9 }}>Needs repeat BP</span>
                    </label>

                    <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={!!triageDraft.fit_for_exam}
                        onChange={(e) => setTriageDraft((d) => ({ ...d, fit_for_exam: e.target.checked }))}
                      />
                      <span style={{ opacity: 0.9 }}>Fit for exam</span>
                    </label>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div className="nd-muted" style={{ marginBottom: 8 }}>Screening checklist</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(220px, 1fr))", gap: 10 }}>
                      <ChecklistItem k="has_fever" label="Fever" />
                      <ChecklistItem k="has_cough" label="Cough" />
                      <ChecklistItem k="has_sore_throat" label="Sore throat" />
                      <ChecklistItem k="has_shortness_of_breath" label="Shortness of breath" />
                      <ChecklistItem k="has_chest_pain" label="Chest pain" />
                      <ChecklistItem k="has_dizziness" label="Dizziness" />
                      <ChecklistItem k="has_headache" label="Headache" />
                      <ChecklistItem k="has_nausea_vomiting" label="Nausea / vomiting" />
                      <ChecklistItem k="has_diarrhea" label="Diarrhea" />
                    </div>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div className="nd-muted" style={{ marginBottom: 8 }}>Triage notes</div>
                    <input
                      className="nd-input"
                      value={triageDraft.triage_notes}
                      onChange={(e) => setTriageDraft((d) => ({ ...d, triage_notes: e.target.value }))}
                      placeholder="e.g., patient looks pale, advised rest before BP retake"
                    />
                  </div>

                  <div className="nd-actions" style={{ marginTop: 12 }}>
                    <button className="nd-btn" onClick={saveTriage} disabled={savingTriage}>
                      {savingTriage ? "Saving..." : triageSaved ? "Update Triage Checklist" : "Save Triage Checklist"}
                    </button>
                  </div>
                </>
              )}
            </section>

            {/* Vitals Encoding */}
            <section className="card nd-card nd-span-7">
              <SectionTitle title="Vitals Encoding" subtitle="Complete fields then Save Vitals to mark triage completed." />

              {!paid && <div className="nd-muted" style={{ marginTop: 10 }}>Payment not completed — inputs disabled.</div>}

              <div className="nd-vitals" style={{ marginTop: 12 }}>
                <input className="nd-input" placeholder="Height (cm)" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} disabled={!paid} />
                <input className="nd-input" placeholder="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} disabled={!paid} />
                <input className="nd-input" placeholder="Systolic" value={systolic} onChange={(e) => setSystolic(e.target.value)} disabled={!paid} />
                <input className="nd-input" placeholder="Diastolic" value={diastolic} onChange={(e) => setDiastolic(e.target.value)} disabled={!paid} />
                <input className="nd-input" placeholder="Heart Rate" value={heartRate} onChange={(e) => setHeartRate(e.target.value)} disabled={!paid} />
                <input className="nd-input" placeholder="Temp (°C)" value={tempC} onChange={(e) => setTempC(e.target.value)} disabled={!paid} />
              </div>

              <div className="nd-actions" style={{ marginTop: 12 }}>
                <button className="nd-btn" onClick={saveVitals} disabled={!paid}>
                  Save Vitals
                </button>
              </div>
            </section>

            {/* Vitals History */}
            <section className="card nd-card nd-span-5">
              <SectionTitle title="Vitals History" subtitle="Last 10 vitals encoded for this appointment." />

              <div style={{ marginTop: 12 }}>
                {vitalsLoading ? (
                  <div className="nd-muted">Loading vitals...</div>
                ) : vitalsHistory.length === 0 ? (
                  <div className="nd-muted">No vitals encoded yet.</div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>BP</th>
                          <th>HR</th>
                          <th>Temp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vitalsHistory.map((v) => (
                          <tr key={v.id}>
                            <td style={{ whiteSpace: "nowrap" }}>{v.recorded_at ? new Date(v.recorded_at).toLocaleString() : "—"}</td>
                            <td>{v.systolic ?? "—"}/{v.diastolic ?? "—"}</td>
                            <td>{v.heart_rate ?? "—"}</td>
                            <td>{v.temperature_c ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            {/* Nurse Notes */}
            <section className="card nd-card nd-span-12">
              <SectionTitle title="Nurse Notes" subtitle="Triage observations, concerns, follow-ups. (Saved to appointment_notes)" />

              <div className="nd-noteRow" style={{ marginTop: 12 }}>
                <input
                  className="nd-input"
                  placeholder="Write a note (e.g., patient dizzy, repeat BP advised...)"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addNote();
                  }}
                />
                <button className="nd-btn" onClick={addNote} disabled={savingNote || !newNote.trim()}>
                  {savingNote ? "Saving..." : "Add Note"}
                </button>
              </div>

              <div style={{ marginTop: 12 }}>
                {notesLoading ? (
                  <div className="nd-muted">Loading notes...</div>
                ) : notes.length === 0 ? (
                  <div className="nd-muted">No notes yet.</div>
                ) : (
                  <div className="nd-notes">
                    {notes.map((n) => (
                      <div key={n.id} className="nd-noteItem">
                        <div className="nd-row" style={{ alignItems: "flex-start" }}>
                          <div style={{ display: "grid", gap: 6 }}>
                            <div style={{ fontWeight: 900, fontSize: 12, opacity: 0.85 }}>
                              {(n.note_type || "note").toUpperCase()}
                            </div>
                            <div style={{ fontSize: 13, opacity: 0.92, lineHeight: 1.5 }}>{n.body}</div>
                          </div>

                          <div style={{ fontSize: 12, opacity: 0.65, whiteSpace: "nowrap" }}>
                            {n.created_at ? new Date(n.created_at).toLocaleString() : ""}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
