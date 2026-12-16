"use client";

import { MailCheck, Send, User } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import { ThemePreference } from "@/components/ThemeToggle";
import { MotionPreference } from "@/components/motion/MotionPreference";

interface AccountSettingsTabProps {
  active: boolean;
  email: string;
  emailVerifiedAt: string | null;
  sendingVerification: boolean;
  saving: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSendVerification: () => void;
}

/** Account appearance, avatar, motion preference, and recovery email verification panel. */
export function AccountSettingsTab({
  active,
  email,
  emailVerifiedAt,
  sendingVerification,
  saving,
  onChange,
  onSendVerification,
}: AccountSettingsTabProps) {
  return (
    <div
      className="settings-section"
      hidden={!active}
      id="settings-panel-account"
      role="tabpanel"
      aria-labelledby="settings-tab-account"
    >
      <ProfileAvatar editable />
      <ThemePreference />
      <MotionPreference />
      <div className="modal-section-header">
        <User size={15} />
        <span>Account &amp; Security</span>
      </div>
      <div className="form-grid full">
        <div className="form-group">
          <label htmlFor="settings-email">Recovery Email Address</label>
          <input
            id="settings-email"
            className="form-input"
            type="email"
            name="email"
            value={email}
            onChange={onChange}
            placeholder="Enter recovery email address"
            maxLength={254}
          />
          <div className="settings-email-row">
            <span
              className="settings-email-status"
              data-state={emailVerifiedAt ? "verified" : "unverified"}
            >
              <MailCheck size={14} />
              {emailVerifiedAt ? "Verified Account" : "Unverified"}
            </span>
            <button
              type="button"
              className="btn-ghost settings-inline-btn"
              onClick={onSendVerification}
              disabled={!email || Boolean(emailVerifiedAt) || sendingVerification || saving}
              title="Resend verification email if not received"
            >
              {sendingVerification ? <span className="spinner" /> : <Send size={13} />}
              Resend link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
