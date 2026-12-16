"use client";

import { useState } from "react";
import { Bell, ChevronDown, Send, Shield, Smartphone } from "lucide-react";
import { SettingsToggle } from "@/components/settings/SettingsToggle";

interface NotificationsSettingsTabProps {
  active: boolean;
  pushEnabled: boolean;
  telegramEnabled: boolean;
  telegramChatId: string;
  sendingPushTest: boolean;
  saving: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPushTest: () => void;
}

/** Android push and Telegram notification settings and delivery diagnostics panel. */
export function NotificationsSettingsTab({
  active,
  pushEnabled,
  telegramEnabled,
  telegramChatId,
  sendingPushTest,
  saving,
  onChange,
  onPushTest,
}: NotificationsSettingsTabProps) {
  const [showAdvancedPush, setShowAdvancedPush] = useState(false);

  return (
    <div
      className="settings-section"
      hidden={!active}
      id="settings-panel-notifications"
      role="tabpanel"
      aria-labelledby="settings-tab-notifications"
    >
      <div className="modal-section-header">
        <Bell size={15} />
        <span>Notifications &amp; Alerts</span>
      </div>
      <div className="form-grid full">
        <SettingsToggle
          name="push_notifications_enabled"
          checked={pushEnabled}
          title="Android Push Notifications"
          description="Receive instant release alerts directly on your Android device."
          onChange={onChange}
        />

        {/* Collapsible Advanced Diagnostics */}
        {pushEnabled && (
          <div className="settings-advanced-box">
            <button
              type="button"
              className="settings-advanced-toggle"
              onClick={() => setShowAdvancedPush((v) => !v)}
            >
              <Shield size={14} />
              <span>Android Push Diagnostics</span>
              <ChevronDown
                size={14}
                style={{
                  transform: showAdvancedPush ? "rotate(180deg)" : "none",
                  transition: "transform 0.2s",
                }}
              />
            </button>
            {showAdvancedPush && (
              <div className="settings-push-test">
                <span className="settings-push-test-icon" aria-hidden="true">
                  <Smartphone size={18} />
                </span>
                <span>
                  <strong>Delivery Test</strong>
                  <small>Sends a live Firebase push notification to registered devices.</small>
                </span>
                <button
                  type="button"
                  className="btn-ghost settings-inline-btn"
                  onClick={onPushTest}
                  disabled={sendingPushTest || saving}
                >
                  {sendingPushTest ? <span className="spinner" /> : <Send size={13} />}
                  {sendingPushTest ? "Testing…" : "Send Test Push"}
                </button>
              </div>
            )}
          </div>
        )}

        <SettingsToggle
          name="notifications_enabled"
          checked={telegramEnabled}
          title="Telegram Notifications"
          description="Receive chapter and episode alerts in your Telegram chat."
          onChange={onChange}
        />
        <div className="form-group">
          <label htmlFor="settings-telegram-id">Telegram Chat ID</label>
          <input
            id="settings-telegram-id"
            className="form-input"
            name="telegram_chat_id"
            value={telegramChatId}
            onChange={onChange}
            placeholder="e.g. 123456789"
          />
        </div>
      </div>
    </div>
  );
}
