// src/dashboards/LabDashboard.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

/* ---------- helpers ---------- */
function pickBool(v) {
  return typeof v === "boolean" ? v : false;
}

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const HBSAG_OPTIONS = ["Non-reactive", "Reactive"];
const PREG_OPTIONS = ["Negative", "Positive"];

function SectionTitle({ children }) {
  return (
    <div
      style={{
        marginTop: 14,
        marginBottom: 10,
        fontWeight: 800,
        fontSize: 12,
        letterSpacing: 0.6,
        opacity: 0.8,
      }}
    >
      {children}
    </div>
  );
}

function cardBoxStyle() {
  return {
    padding: 14,
    borderRadius: 16,
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.06)",
  };
}

function labelStyle() {
  return { fontSize: 12, opacity: 0.75, marginBottom: 6 };
}

function inputStyle(disabled) {
  return {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.12)",
    background: disabled ? "rgba(255,255,255,0.02)" : "rgba(255,255,255,0.04)",
    color: "inherit",
    outline: "none",
    opacity: disabled ? 0.6 : 1,
  };
}

/* ================== MAIN ================== */
export default function LabDashboard({ session }) {
  const userId = session?.user?.id;

  const [appointments, setAppointments] = useState([]);
  const [patientNameMap, setPatientNameMap] = useState({});
  const [selected, setSelected] = useState(null);

  const [reqRow, setReqRow] = useState(null);
  const [existingLabRow, setExistingLabRow] = useState(null);
  const [stepRow, setStepRow] = useState(null); // appointment_steps row

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  // Results form state
  const [results, setResults] = useState({
    cbc_platelet: "",
    blood_typing: "",
    uric_acid: "",
    cholesterol: "",
    glucose: "",
    bun: "",
    creatinine: "",
    urinalysis: "",
    fecalysis: "",
    pregnancy_test: "",
    hbsag: "",
    others: "",
    remarks: "",
  });

  const apptId = selected?.id;

  /* ---------- small state setter ---------- */
  function setVal(key, value) {
    setResults((prev) => ({ ...prev, [key]: value }));
  }

  /* ---------- fields ---------- */
  function NumberField({ label, keyName, placeholder = "0", disabled }) {
    return (
      <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
        <div style={labelStyle()}>{label}</div>
        <input
          style={inputStyle(disabled)}
          type="number"
          inputMode="decimal"
          step="0.01"
          value={results[keyName] ?? ""}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setVal(keyName, e.target.value)}
        />
      </div>
    );
  }

  function TextField({ label, keyName, placeholder = "e.g. Normal / Findings", disabled }) {
    return (
      <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
        <div style={labelStyle()}>{label}</div>
        <input
          style={inputStyle(disabled)}
          type="text"
          value={results[keyName] ?? ""}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setVal(keyName, e.target.value)}
        />
      </div>
    );
  }

  function SelectField({ label, keyName, options, placeholder = "Select...", disabled }) {
    return (
      <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
        <div style={labelStyle()}>{label}</div>
        <select
          style={inputStyle(disabled)}
          value={results[keyName] ?? ""}
          disabled={disabled}
          onChange={(e) => setVal(keyName, e.target.value)}
        >
          <option value="">{placeholder}</option>
          {options.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      </div>
    );
  }

  function TextAreaField({ label, keyName, placeholder = "Optional notes...", disabled }) {
    return (
      <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
        <div style={labelStyle()}>{label}</div>
        <textarea
          style={{
            ...inputStyle(disabled),
            minHeight: 140,
            resize: "vertical",
            lineHeight: 1.5,
          }}
          value={results[keyName] ?? ""}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setVal(keyName, e.target.value)}
        />
      </div>
    );
  }

  /* ---------- load patient names ---------- */
  async function loadPatientNames(ids) {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    if (uniq.length === 0) return;

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", uniq);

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

  /* ---------- load approved appointments ---------- */
  async function loadApprovedAppointments() {
  setLoading(true);
  setMsg("");

  const { data, error } = await supabase
    .from("appointment_steps")
    .select(
      `
      appointment_id,
      payment_status,
      triage_status,
      lab_status,
      done_at,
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
    .eq("triage_status", "completed")
    .neq("lab_status", "completed")
    .order("done_at", { ascending: true, nullsFirst: false }); // FIFO based on nurse completion time

  if (error) {
    setMsg("Failed to load lab queue: " + error.message);
    setAppointments([]);
    setLoading(false);
    return;
  }

  const rows =
    (data || [])
      .map((r) => {
        const appt = r.appointments;
        if (!appt?.id) return null;
        return {
          id: appt.id,
          patient_id: appt.patient_id,
          appointment_type: appt.appointment_type,
          preferred_date: appt.preferred_date,
          status: appt.status,
          created_at: appt.created_at,
          // extra: useful to display
          triage_done_at: r.done_at,
          lab_status: r.lab_status,
        };
      })
      .filter(Boolean) || [];

  setAppointments(rows);
  await loadPatientNames(rows.map((a) => a.patient_id));
  setLoading(false);
}

  /* ---------- determine requested tests from appointment_requirements ---------- */
  const requested = useMemo(() => {
    const r = reqRow || {};
    return {
      cbc_platelet: pickBool(r.lab_cbc_platelet),
      blood_typing: pickBool(r.lab_blood_typing),
      uric_acid: pickBool(r.lab_uric_acid),
      cholesterol: pickBool(r.lab_cholesterol),
      glucose: pickBool(r.lab_glucose),
      bun: pickBool(r.lab_bun),
      creatinine: pickBool(r.lab_creatinine),
      urinalysis: pickBool(r.lab_urinalysis),
      fecalysis: pickBool(r.lab_fecalysis),
      pregnancy_test: pickBool(r.lab_pregnancy_test),
      hbsag: pickBool(r.lab_hbsag),
      others_text: (r.lab_others_text || "").trim(),
    };
  }, [reqRow]);

  const anyRequested = useMemo(() => {
    return (
      requested.cbc_platelet ||
      requested.blood_typing ||
      requested.uric_acid ||
      requested.cholesterol ||
      requested.glucose ||
      requested.bun ||
      requested.creatinine ||
      requested.urinalysis ||
      requested.fecalysis ||
      requested.pregnancy_test ||
      requested.hbsag ||
      !!requested.others_text
    );
  }, [requested]);

  const labStepStatus = useMemo(() => {
    return (stepRow?.lab_status || "PENDING").toUpperCase();
  }, [stepRow]);

  /* ---------- validation (prevents wrong encoding) ---------- */
  function isValidNumberString(s) {
    const v = String(s ?? "").trim();
    if (!v) return true; // allow empty if user hasn't encoded yet
    return !Number.isNaN(Number(v));
  }

  function validateBeforeSave() {
    // if field is requested, enforce type
    if (requested.cbc_platelet && !isValidNumberString(results.cbc_platelet))
      return "CBC & Platelet must be a number.";
    if (requested.uric_acid && !isValidNumberString(results.uric_acid)) return "Uric Acid must be a number.";
    if (requested.cholesterol && !isValidNumberString(results.cholesterol))
      return "Cholesterol must be a number.";
    if (requested.glucose && !isValidNumberString(results.glucose)) return "Glucose must be a number.";
    if (requested.bun && !isValidNumberString(results.bun)) return "BUN must be a number.";
    if (requested.creatinine && !isValidNumberString(results.creatinine)) return "Creatinine must be a number.";

    if (requested.blood_typing && results.blood_typing && !BLOOD_TYPES.includes(results.blood_typing))
      return "Blood Typing must be selected from the dropdown.";
    if (requested.pregnancy_test && results.pregnancy_test && !PREG_OPTIONS.includes(results.pregnancy_test))
      return "Pregnancy Test must be selected from the dropdown.";
    if (requested.hbsag && results.hbsag && !HBSAG_OPTIONS.includes(results.hbsag))
      return "HBsAg must be selected from the dropdown.";

    return "";
  }

  /* ---------- save results only (do NOT mark complete) ---------- */
  async function saveResultsOnly() {
    if (!selected) return;
    setMsg("");

    if (!userId) {
      setMsg("Session user not found. Please logout/login again.");
      return;
    }

    const validationError = validateBeforeSave();
    if (validationError) return setMsg(validationError);

    const payload = {
      appointment_id: selected.id,
      patient_id: selected.patient_id,
      recorded_by: userId,
      recorded_at: new Date().toISOString(),

      // Keep as strings to avoid breaking existing schema if columns are text.
      // Number inputs still prevent letters.
      cbc_platelet: results.cbc_platelet || null,
      blood_typing: results.blood_typing || null,
      uric_acid: results.uric_acid || null,
      cholesterol: results.cholesterol || null,
      glucose: results.glucose || null,
      bun: results.bun || null,
      creatinine: results.creatinine || null,
      urinalysis: results.urinalysis || null,
      fecalysis: results.fecalysis || null,
      pregnancy_test: results.pregnancy_test || null,
      hbsag: results.hbsag || null,
      others: results.others || null,
      remarks: results.remarks || null,
    };

    const { error } = await supabase.from("lab_results").upsert(payload, { onConflict: "appointment_id" });

    if (error) {
      setMsg("Failed to save lab results: " + error.message);
      return;
    }

    setMsg("Lab results saved (not marked done yet).");
    await loadForAppointment(selected);
  }

  /* ---------- mark lab done (updates appointment_steps.lab_status) ---------- */
  async function markLabDone() {
    if (!selected) return;
    setMsg("");

    const base = { lab_status: "completed" };
    const tryUpdates = [
      { ...base, lab_done_at: new Date().toISOString(), lab_done_by: userId || null },
      { ...base },
    ];

    for (const updatePayload of tryUpdates) {
      const { error } = await supabase.from("appointment_steps").update(updatePayload).eq("appointment_id", selected.id);

      if (!error) {
        setMsg("Marked lab as completed. Patient can proceed to next step.");
        await loadForAppointment(selected);
        return;
      }

      const msgText = (error?.message || "").toLowerCase();
      const missingColumn =
        msgText.includes("could not find") || msgText.includes("does not exist") || msgText.includes("schema cache");

      if (!missingColumn) {
        setMsg("Failed to mark lab done: " + error.message);
        return;
      }
    }

    setMsg("Failed to mark lab done: appointment_steps table columns mismatch.");
  }

  /* ================== UI ================== */
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14 }}>
      {/* Header */}
      <div
        className="no-print"
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <div>
          <h3 style={{ marginBottom: 4 }}>Lab Dashboard</h3>
          <div style={{ opacity: 0.8 }}>
            Approved appointments (encode results → save, and/or mark lab done)
          </div>
        </div>
      </div>

      {msg && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{msg}</p>}

      {/* Approved list */}
      <div className="card">
        <b>Approved Appointments</b>
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Type</th>
                <th>Preferred Date</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {appointments.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ opacity: 0.7 }}>
                    No approved appointments yet.
                  </td>
                </tr>
              ) : (
                appointments.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <b>{patientName(a.patient_id)}</b>
                    </td>
                    <td>{a.appointment_type}</td>
                    <td>{a.preferred_date}</td>
                    <td>
                      <b>{a.status}</b>
                    </td>
                    <td>
                      <button onClick={() => loadForAppointment(a)}>Select</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Processing panel */}
      <div className="card">
        <b>Lab Processing</b>

        {!selected ? (
          <div style={{ marginTop: 10, opacity: 0.8 }}>Select an appointment above.</div>
        ) : (
          <>
            <div style={{ marginTop: 10, opacity: 0.85, lineHeight: 1.6 }}>
              Selected: <b>{patientName(selected.patient_id)}</b> • <b>{selected.appointment_type}</b> •{" "}
              <b>{selected.preferred_date}</b>
              <br />
              Lab step status: <b>{labStepStatus}</b>
            </div>

            {!reqRow ? (
              <div style={{ marginTop: 12, opacity: 0.8 }}>
                No Form Slip / Laboratory Request Form submitted yet for this appointment.
              </div>
            ) : !anyRequested ? (
              <div style={{ marginTop: 12, opacity: 0.8 }}>
                Form Slip exists, but no lab tests were selected.
              </div>
            ) : (
              <div
                style={{
                  marginTop: 12,
                  display: "grid",
                  gridTemplateColumns: "minmax(320px, 1fr) minmax(280px, 0.9fr)",
                  gap: 14,
                }}
              >
                {/* LEFT: Lab form */}
                <div style={cardBoxStyle()}>
                  <b>Laboratory Request Form</b>
                  <div style={{ marginTop: 6, opacity: 0.7, fontSize: 13 }}>
                    Inputs are restricted to reduce wrong encoding.
                  </div>

                  {requested.cbc_platelet && (
                    <>
                      <SectionTitle>HEMATOLOGY</SectionTitle>
                      <NumberField label="CBC & Platelet" keyName="cbc_platelet" placeholder="e.g. 250" />
                    </>
                  )}

                  {requested.blood_typing && (
                    <>
                      <SectionTitle>BLOOD BANKING</SectionTitle>
                      <SelectField
                        label="Blood Typing"
                        keyName="blood_typing"
                        options={BLOOD_TYPES}
                        placeholder="Select blood type"
                      />
                    </>
                  )}

                  {(requested.uric_acid ||
                    requested.cholesterol ||
                    requested.glucose ||
                    requested.bun ||
                    requested.creatinine) && (
                    <>
                      <SectionTitle>CLINICAL CHEMISTRY</SectionTitle>
                      {requested.uric_acid && <NumberField label="Uric Acid" keyName="uric_acid" placeholder="e.g. 3.5" />}
                      {requested.cholesterol && (
                        <NumberField label="Cholesterol" keyName="cholesterol" placeholder="e.g. 150" />
                      )}
                      {requested.glucose && <NumberField label="Glucose" keyName="glucose" placeholder="e.g. 80" />}
                      {requested.bun && <NumberField label="BUN" keyName="bun" placeholder="e.g. 15" />}
                      {requested.creatinine && (
                        <NumberField label="Creatinine" keyName="creatinine" placeholder="e.g. 1.0" />
                      )}
                    </>
                  )}

                  {(requested.urinalysis || requested.fecalysis || requested.pregnancy_test) && (
                    <>
                      <SectionTitle>CLINICAL MICROSCOPY</SectionTitle>
                      {requested.urinalysis && (
                        <TextField label="Urinalysis" keyName="urinalysis" placeholder="e.g. Clear / Normal / +1 protein" />
                      )}
                      {requested.fecalysis && (
                        <TextField label="Fecalysis" keyName="fecalysis" placeholder="e.g. Normal / RBC present / Parasites" />
                      )}
                      {requested.pregnancy_test && (
                        <SelectField
                          label="Pregnancy Test"
                          keyName="pregnancy_test"
                          options={PREG_OPTIONS}
                          placeholder="Select result"
                        />
                      )}
                    </>
                  )}

                  {requested.hbsag && (
                    <>
                      <SectionTitle>IMMUNO / SEROLOGY</SectionTitle>
                      <SelectField label="HBsAg" keyName="hbsag" options={HBSAG_OPTIONS} placeholder="Select result" />
                    </>
                  )}

                  {(requested.others_text || "").trim() && (
                    <>
                      <SectionTitle>OTHERS</SectionTitle>
                      <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 6 }}>
                        Requested: <b>{requested.others_text}</b>
                      </div>
                      <TextField label="Others Result" keyName="others" placeholder="Enter result" />
                    </>
                  )}

                  <SectionTitle>REMARKS</SectionTitle>
                  <TextAreaField label="Remarks" keyName="remarks" placeholder="Optional notes (sample hemolyzed, repeat advised…)" />
                </div>

                {/* RIGHT: Status/Actions */}
                <div style={cardBoxStyle()}>
                  <b>Status / Actions</b>

                  <div style={{ marginTop: 10, opacity: 0.85, lineHeight: 1.6, fontSize: 13 }}>
                    Existing lab row: <b>{existingLabRow ? "Yes" : "No"}</b>
                    <br />
                    You can mark the patient as done even if results aren’t encoded yet.
                    <br />
                    Later: upload softcopy + notify patient.
                  </div>

                  <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button onClick={markLabDone}>Mark Lab Done</button>
                    <button onClick={saveResultsOnly}>Save Results</button>
                  </div>

                  <div style={{ marginTop: 12, opacity: 0.7, fontSize: 12, lineHeight: 1.5 }}>
                    Next: add file upload → notify patient → patient can view softcopy.
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
