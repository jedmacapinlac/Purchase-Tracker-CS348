import { useState } from "react";
import PurchasesPage from "./PurchasesPage";
import ReportPage from "./ReportPage";
import ManagePage from "./ManagePage";
import "./App.css";

export default function App() {
  const [tab, setTab] = useState<"purchases" | "report" | "manage">("purchases");
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="logo">$</span> Purchase Tracker</div>
        <nav className="tabs">
          <button className={tab === "purchases" ? "active" : ""} onClick={() => setTab("purchases")}>Purchases</button>
          <button className={tab === "report" ? "active" : ""} onClick={() => setTab("report")}>Report</button>
          <button className={tab === "manage" ? "active" : ""} onClick={() => setTab("manage")}>Manage</button>
        </nav>
      </header>
      {tab === "purchases" && <PurchasesPage />}
      {tab === "report" && <ReportPage />}
      {tab === "manage" && <ManagePage />}
    </div>
  );
}
