import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

export default function AdminCompanies({ onSelectCompany }) {
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const [companies, setCompanies] = useState([]);
  const [search, setSearch] = useState("");

  async function loadCompanies() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("companies")
      .select("id, name, created_at")
      .order("name", { ascending: true });

    if (error) {
      setMsg(error.message);
      setCompanies([]);
      setLoading(false);
      return;
    }

    setCompanies(data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadCompanies();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) => String(c.name || "").toLowerCase().includes(q));
  }, [companies, search]);

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Companies</h3>
          <div style={{ opacity: 0.75, marginTop: 4 }}>
            Click a company to open details (appointments + exports)
          </div>
        </div>
        <button onClick={loadCompanies} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {msg && <p style={{ marginTop: 10 }}>{msg}</p>}

      <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          placeholder="Search company..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minWidth: 260 }}
        />
      </div>

      <div style={{ overflowX: "auto", marginTop: 12 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Company Name</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="3" style={{ opacity: 0.7 }}>
                  No companies found.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.name}</b>
                  </td>
                  <td>{c.created_at ? new Date(c.created_at).toLocaleString() : "—"}</td>
                  <td style={{ textAlign: "right" }}>
                    <button onClick={() => onSelectCompany?.(c)}>Open</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
