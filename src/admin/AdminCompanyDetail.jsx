// src/admin/AdminCompanyDetail.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

function toLower(v) {
  return String(v || "").toLowerCase();
}

function fmtDate(v) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleDateString();
  } catch {
    return String(v);
  }
}

function fmtDateTime(v) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleString();
  } catch {
    return String(v);
  }
}

function downloadCSV(filename, rows) {
  const header = Object.keys(rows[0] || {});
  const esc = (s) => {
    const v = String(s ?? "");
    // escape double quotes
    const q = v.replace(/"/g, '""');
    return `"${q}"`;
  };

  const lines = [
    header.join(","),
    ...rows.map((r) => header.map((k) => esc(r[k])).join(",")),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();

  URL.revokeObjectURL(url);
}

export default function AdminCompanyDetail({ company, onBack }) {
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const [appointments, setAppointments] = useState([]);
  const [search, setSearch] = useState("");

  // optional filters
  const [status, setStatus] = useState("all"); // all|pending|approved|rejected|released|...
  const [fromDate, setFromDate] = useState(""); // YYYY-MM-DD
  const [toDate, setToDate] = useState("");     // YYYY-MM-DD

  async function loadAppointments() {
    if (!company?.id) return;
    setLoading(true);
    setMsg("");

    /**
     * Assumptions (based on your setup):
     * - profiles has: id, full_name, company_id
     * - appointments.patient_id references profiles.id
     *
     * We filter appointments by the patient's profile company_id.
     */
    const q = supabase
      .from("appointments")
      .select(`
        id,
        patient_id,
        appointment_type,
        preferred_date,
        scheduled_at,
        status,
        workflow_status,
        rejection_reason,
        created_at,
        profiles:patient_id (
          full_name,
          company_id
        )
      `)
      .order("created_at", { ascending: false });

    const { data, error } = await q;

    if (error) {
      setMsg(error.message);
      setAppointments([]);
      setLoading(false);
      return;
    }

    // filter by company_id in the joined profile
    const filtered = (data || []).filter(
      (a) => a?.profiles?.company_id === company.id
    );

    setAppointments(filtered);
    setLoading(false);
  }

  useEffect(() => {
    loadAppointments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company?.id]);

  const filteredAppointments = useMemo(() => {
    let rows = appointments.slice();

    // status filter
    if (status !== "all") {
      rows = rows.filter((a) => toLower(a.workflow_status || a.status) === status);
    }

    // date range filter (by preferred_date)
    if (fromDate) rows = rows.filter((a) => String(a.preferred_date || "") >= fromDate);
    if (toDate) rows = rows.filter((a) => String(a.preferred_date || "") <= toDate);

    // search (name, id, type)
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter((a) => {
        const name = toLower(a?.profiles?.full_name);
        return (
          name.includes(q) ||
          toLower(a.patient_id).includes(q) ||
          toLower(a.appointment_type).includes(q) ||
          toLower(a.status).includes(q) ||
          toLower(a.workflow_status).includes(q)
        );
      });
    }

    return rows;
  }, [appointments, search, status, fromDate, toDate]);

  const uniquePatients = useMemo(() => {
    const map = new Map();
    filteredAppointments.forEach((a) => {
      const id = a.patient_id;
      if (!map.has(id)) {
        map.set(id, {
          patient_id: id,
          full_name: a?.profiles?.full_name || "—",
          company: company?.name || "—",
        });
      }
    });
    return Array.from(map.values());
  }, [filteredAppointments, company?.name]);

  function exportAppointmentsCSV() {
    if (filteredAppointments.length === 0) return;

    const rows = filteredAppointments.map((a) => ({
      company: company?.name || "",
      appointment_id: a.id,
      patient_id: a.patient_id,
      patient_name: a?.profiles?.full_name || "",
      appointment_type: a.appointment_type || "",
      preferred_date: a.preferred_date || "",
      scheduled_at: a.scheduled_at || "",
      status: a.status || "",
      workflow_status: a.workflow_status || "",
      rejection_reason: a.rejection_reason || "",
      created_at: a.created_at || "",
    }));

    downloadCSV(`${company?.name || "company"}-appointments.csv`, rows);
  }

  function exportPatientsCSV() {
    if (uniquePatients.length === 0) return;
    downloadCSV(`${company?.name || "company"}-patients.csv`, uniquePatients);
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Company: {company?.name}</h3>
          <div style={{ opacity: 0.75, marginTop: 4 }}>
            View appointments and export files for this company.
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={onBack}>← Back</button>
          <button onClick={loadAppointments} disabled={loading}>
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {msg && <p style={{ marginTop: 10 }}>{msg}</p>}

      {/* Filters */}
      <div
        style={{
          marginTop: 12,
          display: "grid",
          gridTemplateColumns: "minmax(220px, 1fr) auto auto auto auto",
          gap: 10,
          alignItems: "center",
        }}
      >
        <input
          placeholder="Search (name, patient_id, type, status...)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%" }}
        />

        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="awaiting_forms">Awaiting Forms</option>
          <option value="ready_for_triage">Ready for Triage</option>
          <option value="rejected">Rejected</option>
          <option value="released">Released</option>
        </select>

        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={exportAppointmentsCSV} disabled={filteredAppointments.length === 0}>
            Export Appointments CSV
          </button>
          <button onClick={exportPatientsCSV} disabled={uniquePatients.length === 0}>
            Export Patients CSV
          </button>
        </div>
      </div>

      {/* Table */}
      <div style={{ marginTop: 14, overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>Patient Name</th>
              <th>Type</th>
              <th>Preferred Date</th>
              <th>Scheduled</th>
              <th>Status</th>
              <th>Patient ID</th>
            </tr>
          </thead>

          <tbody>
            {filteredAppointments.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ opacity: 0.7 }}>
                  No appointments for this company.
                </td>
              </tr>
            ) : (
              filteredAppointments.map((a) => {
                const ws = toLower(a.workflow_status || a.status);
                return (
                  <tr key={a.id}>
                    <td><b>{a?.profiles?.full_name || "—"}</b></td>
                    <td>{a.appointment_type || "—"}</td>
                    <td>{fmtDate(a.preferred_date)}</td>
                    <td>{fmtDateTime(a.scheduled_at)}</td>
                    <td><b>{ws || "—"}</b></td>
                    <td style={{ fontFamily: "monospace", fontSize: 12 }}>{a.patient_id}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 10, opacity: 0.75, fontSize: 12 }}>
        Patients in this filtered view: <b>{uniquePatients.length}</b>
      </div>
    </div>
  );
}
