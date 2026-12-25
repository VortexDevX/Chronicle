"use client";

import { useEffect, useRef, useState } from "react";
import { Sliders, X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { useFeedback } from "@/components/FeedbackProvider";
import { AccountSettingsTab } from "@/components/settings/AccountSettingsTab";
import { DataSettingsTab } from "@/components/settings/DataSettingsTab";
import { DevicesSettingsTab } from "@/components/settings/DevicesSettingsTab";
import { NotificationsSettingsTab } from "@/components/settings/NotificationsSettingsTab";
import {
  INITIAL_PROFILE_SETTINGS,
  normalizeProfileSettings,
  saveProfileSettings,
  sendVerificationEmail,
  SETTINGS_TABS,
  type ProfileSettingsFormData,
  type SettingsSection,
} from "@/components/settings/profileSettings";
import {
  getChronicleNativeBridge,
  runAndroidPushTest,
} from "@/components/settings/pushDiagnostics";
import { getErrorMessage } from "@/lib/client/api";

interface SettingsModalProps {
  onClose: () => void;
}

export function SettingsModal({ onClose }: SettingsModalProps) {
  const { toast, confirm } = useFeedback();
  const [activeSection, setActiveSection] = useState<SettingsSection>("account");
  const [dirty, setDirty] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const [formData, setFormData] = useState<ProfileSettingsFormData>(INITIAL_PROFILE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [sendingPushTest, setSendingPushTest] = useState(false);
  const [dataActionBusy, setDataActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetch("/api/profile", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json.data) {
          setFormData(normalizeProfileSettings(json.data));
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Failed to load profile settings");
        setLoading(false);
      });
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDirty(true);
    const { name, value, type, checked } = e.target;
    if (name === "push_notifications_enabled" && checked) {
      getChronicleNativeBridge()?.requestNotificationPermission?.();
    }
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
      ...(name === "email" ? { email_verified_at: null } : {}),
    }));
  };

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [activeSection]);

  const hasSaveableSettings = activeSection === "account" || activeSection === "notifications";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSaveableSettings && !dirty) return;
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const updated = await saveProfileSettings(formData);
      if (updated) {
        setFormData(updated);
      }
      setSuccess("Settings saved successfully!");
      setDirty(false);
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setSaving(false);
    }
  };

  const handleSendVerification = async () => {
    if (!formData.email || formData.email_verified_at || sendingVerification) {
      return;
    }

    setSendingVerification(true);
    setError("");
    setSuccess("");

    try {
      const message = await sendVerificationEmail();
      setSuccess(message);
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setSendingVerification(false);
    }
  };

  const handlePushTest = async () => {
    if (!formData.push_notifications_enabled || sendingPushTest) return;

    setSendingPushTest(true);
    setError("");
    setSuccess("");

    try {
      const result = await runAndroidPushTest();
      const message = `Test notification sent to ${result.sent} device${result.sent === 1 ? "" : "s"}.`;
      setSuccess(message);
      toast(message, "success");
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(getErrorMessage(err, "Could not send the test notification"));
    } finally {
      setSendingPushTest(false);
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
    const next = ["ArrowRight", "ArrowDown"].includes(event.key)
      ? (index + 1) % tabs.length
      : ["ArrowLeft", "ArrowUp"].includes(event.key)
        ? (index + tabs.length - 1) % tabs.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : -1;
    if (next >= 0) {
      event.preventDefault();
      tabs[next].focus();
      tabs[next].click();
    }
  };

  const currentTab = SETTINGS_TABS.find((tab) => tab.id === activeSection) ?? SETTINGS_TABS[0];

  return (
    <Dialog
      labelledBy="settings-modal-title"
      onClose={onClose}
      busy={saving || dataActionBusy}
      beforeClose={() =>
        !dirty ||
        confirm({
          title: "Leave without saving?",
          message: "Your settings changes have not been saved.",
          confirmLabel: "Discard changes",
          danger: true,
        })
      }
    >
      <div className="modal settings-modal">
        <button
          className="modal-close"
          data-dialog-close
          aria-label="Close settings"
          title="Close (Esc)"
        >
          <X size={18} />
        </button>

        <div className="modal-header settings-modal-header" id="settings-modal-title">
          <div className="settings-modal-title-group">
            <span className="settings-header-icon">
              <Sliders size={18} />
            </span>
            <div>
              <h2>Settings</h2>
              <p>Make Chronicle feel like your space.</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="loading-state" style={{ padding: "48px 24px" }}>
            <span className="spinner" />
          </div>
        ) : (
          <form className="modal-form" onSubmit={handleSubmit}>
            <div
              className="settings-tabs"
              role="tablist"
              aria-label="Settings sections"
              onKeyDown={handleTabKeyDown}
            >
              {SETTINGS_TABS.map(({ id, title, Icon }) => (
                <button
                  key={id}
                  id={`settings-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={activeSection === id}
                  aria-controls={`settings-panel-${id}`}
                  tabIndex={activeSection === id ? 0 : -1}
                  onClick={() => setActiveSection(id)}
                >
                  <Icon size={17} />
                  <span>{title}</span>
                </button>
              ))}
            </div>
            <div className="modal-scroll settings-modal-body" ref={bodyRef}>
              <div className="settings-section-intro" key={activeSection}>
                <span className="section-eyebrow">Your preferences</span>
                <h3>{currentTab.heading}</h3>
                <p>{currentTab.description}</p>
              </div>

              <AccountSettingsTab
                active={activeSection === "account"}
                email={formData.email}
                emailVerifiedAt={formData.email_verified_at}
                sendingVerification={sendingVerification}
                saving={saving}
                onChange={handleChange}
                onSendVerification={handleSendVerification}
              />

              <NotificationsSettingsTab
                active={activeSection === "notifications"}
                pushEnabled={formData.push_notifications_enabled}
                telegramEnabled={formData.notifications_enabled}
                telegramChatId={formData.telegram_chat_id}
                sendingPushTest={sendingPushTest}
                saving={saving}
                onChange={handleChange}
                onPushTest={handlePushTest}
              />

              <DevicesSettingsTab active={activeSection === "devices"} />

              <DataSettingsTab
                active={activeSection === "data"}
                onBusyChange={setDataActionBusy}
                onCloseModal={onClose}
              />

              {error && <div className="auth-error">{error}</div>}
              {success && <div className="auth-success">{success}</div>}
            </div>

            <div className="modal-actions settings-modal-actions">
              {!hasSaveableSettings && dirty && (
                <span className="settings-unsaved-note" role="status">
                  Unsaved changes in Account or Notifications.
                </span>
              )}
              <button
                type="button"
                className="btn-ghost settings-cancel-btn"
                data-dialog-close
                disabled={saving}
              >
                Close
              </button>
              {hasSaveableSettings && (
                <button type="submit" className="btn-primary settings-save-btn" disabled={saving}>
                  {saving ? <span className="spinner" /> : "Save Changes"}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </Dialog>
  );
}
