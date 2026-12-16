"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, Download, LogOut, Upload } from "lucide-react";
import { useFeedback } from "@/components/FeedbackProvider";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import { downloadMediaBackup, importMediaBackup } from "@/lib/client/backup";
import { useMediaStore } from "@/store/mediaStore";

interface DataSettingsTabProps {
  active: boolean;
  onBusyChange: (busy: boolean) => void;
  onCloseModal: () => void;
}

/** JSON backup export/import and browser session sign-out panel. */
export function DataSettingsTab({ active, onBusyChange, onCloseModal }: DataSettingsTabProps) {
  const router = useRouter();
  const refreshMedia = useMediaStore((state) => state.refreshMedia);
  const setAuth = useMediaStore((state) => state.setAuth);
  const { toast, confirm } = useFeedback();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dataAction, setDataAction] = useState<"import" | "export" | "logout" | null>(null);

  const setActionState = (action: "import" | "export" | "logout" | null) => {
    setDataAction(action);
    onBusyChange(Boolean(action));
  };

  const handleExport = async () => {
    if (dataAction) return;
    setActionState("export");
    try {
      const count = await downloadMediaBackup();
      toast(`Exported ${count} entries`, "success");
    } catch (err) {
      toast(getErrorMessage(err, "Export failed"), "error");
    } finally {
      setActionState(null);
    }
  };

  const handleImport = async (file: File | undefined) => {
    if (!file || dataAction) return;
    setActionState("import");
    try {
      const result = await importMediaBackup(file);
      refreshMedia();
      toast(`Imported ${result.inserted} entries · skipped ${result.skipped}`, "success");
    } catch (err) {
      toast(getErrorMessage(err, "Import failed"), "error");
    } finally {
      setActionState(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLogout = async () => {
    if (dataAction) return;
    const ok = await confirm({
      title: "Sign out?",
      message: "Are you sure you want to end your session?",
      confirmLabel: "Sign out",
      danger: true,
    });
    if (!ok) return;

    setActionState("logout");
    try {
      await apiRequest("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      try {
        localStorage.removeItem("chronicle_has_session");
      } catch {}
      setAuth("unauthenticated");
      onBusyChange(false);
      onCloseModal();
      router.push("/login");
    } catch (err) {
      toast(getErrorMessage(err, "Logout failed"), "error");
      setActionState(null);
    }
  };

  return (
    <div
      className="settings-section"
      hidden={!active}
      id="settings-panel-data"
      role="tabpanel"
      aria-labelledby="settings-tab-data"
    >
      <div className="modal-section-header">
        <Database size={15} />
        <span>Data &amp; Backup</span>
      </div>
      <div className="settings-data-grid">
        <button
          type="button"
          className="settings-action-card"
          onClick={handleExport}
          disabled={Boolean(dataAction)}
        >
          <span className="settings-action-icon">
            <Upload size={18} />
          </span>
          <strong>Export Library</strong>
          <small>Save full collection backup as JSON file.</small>
          {dataAction === "export" && <i className="spinner" />}
        </button>

        <button
          type="button"
          className="settings-action-card"
          onClick={() => fileInputRef.current?.click()}
          disabled={Boolean(dataAction)}
        >
          <span className="settings-action-icon">
            <Download size={18} />
          </span>
          <strong>Import Library</strong>
          <small>Restore or merge entries from JSON backup.</small>
          {dataAction === "import" && <i className="spinner" />}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          disabled={Boolean(dataAction)}
          className="settings-action-card settings-logout-card"
        >
          <span className="settings-action-icon danger">
            <LogOut size={18} />
          </span>
          <strong>Sign Out</strong>
          <small>End this browser session securely.</small>
          {dataAction === "logout" && <i className="spinner" />}
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => handleImport(event.target.files?.[0])}
      />
    </div>
  );
}
