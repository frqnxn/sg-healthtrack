// Single nav: left sidebar only. No top nav bar.
// Optional subtle utility row (search, profile, logout) inside main.
import { useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "../components/Sidebar";

const PATIENT_ROUTES = [
  { path: "/dashboard", label: "Dashboard" },
  { path: "/appointments", label: "Appointments" },
  { path: "/medical-process", label: "Medical Process" },
  { path: "/lab-tests", label: "Lab Tests" },
  { path: "/payments", label: "Payments" },
  { path: "/medical-records", label: "Medical Records" },
  { path: "/settings", label: "Settings" },
];

const ADMIN_ROUTES = [
  { path: "/dashboard", label: "Dashboard" },
  { path: "/admin/appointments", label: "Appointments" },
  { path: "/admin/patients", label: "Patients" },
  { path: "/admin/companies", label: "Companies" },
  { path: "/admin/tools", label: "Admin Tools" },
  { path: "/admin/settings", label: "Settings" },
];

const STAFF_ROUTES = [{ path: "/dashboard", label: "Dashboard" }];

export default function DashboardLayout({ session, role, onLogout }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const userEmail = session?.user?.email ?? "";
  const userName = session?.user?.user_metadata?.full_name?.trim() || userEmail;
  const isPatient = role === "patient";
  const isAdmin = role === "admin";
  const navItems = isPatient ? PATIENT_ROUTES : isAdmin ? ADMIN_ROUTES : STAFF_ROUTES;

  return (
    <div className="dashboard-layout">
      <Sidebar
        navItems={navItems}
        userName={userName}
        userEmail={userEmail}
        role={role}
        onLogout={onLogout}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />

      <main className="dashboard-main">
        <div className="dashboard-utility no-print">
          <div className="dashboard-utility-left">
            <button
              type="button"
              className="btn btn-hamburger"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
            >
              ☰
            </button>
          </div>
          <div className="dashboard-utility-right">
            <input
              type="search"
              className="dashboard-search"
              placeholder="Search…"
              aria-label="Search"
            />
            <div id="dashboard-utility-actions" />
          </div>
        </div>

        <div className="dashboard-content">
          <Outlet context={{ session, role }} />
        </div>
      </main>
    </div>
  );
}
