import { Bell, Database, Smartphone, User } from "lucide-react";

export type SettingsSection = "account" | "notifications" | "devices" | "data";

export type ProfileSettingsFormData = {
  email: string;
  email_verified_at: string | null;
  notifications_enabled: boolean;
  push_notifications_enabled: boolean;
  telegram_chat_id: string;
};

export const INITIAL_PROFILE_SETTINGS: ProfileSettingsFormData = {
  email: "",
  email_verified_at: null,
  notifications_enabled: false,
  push_notifications_enabled: false,
  telegram_chat_id: "",
};

export const SETTINGS_TABS: Array<{
  id: SettingsSection;
  title: string;
  Icon: typeof User;
  heading: string;
  description: string;
}> = [
  {
    id: "account",
    title: "Account",
    Icon: User,
    heading: "Your account",
    description: "Manage your identity and account recovery.",
  },
  {
    id: "notifications",
    title: "Notifications",
    Icon: Bell,
    heading: "Stay in the loop",
    description: "Choose how new chapters and episodes reach you.",
  },
  {
    id: "devices",
    title: "Devices",
    Icon: Smartphone,
    heading: "Take your stories along",
    description: "Keep Chronicle close, wherever you go.",
  },
  {
    id: "data",
    title: "Data",
    Icon: Database,
    heading: "Your library. Your data.",
    description: "Keep a copy, bring a backup, or manage your session.",
  },
];

export function normalizeProfileSettings(
  data: Partial<ProfileSettingsFormData>,
): ProfileSettingsFormData {
  return {
    email: data.email || "",
    email_verified_at: data.email_verified_at || null,
    notifications_enabled: Boolean(data.notifications_enabled),
    push_notifications_enabled: Boolean(data.push_notifications_enabled),
    telegram_chat_id: data.telegram_chat_id || "",
  };
}

/** Persist profile settings to /api/profile and return normalized server values. */
export async function saveProfileSettings(
  formData: ProfileSettingsFormData,
): Promise<ProfileSettingsFormData | null> {
  const payload: Partial<ProfileSettingsFormData> = { ...formData };
  delete payload.email_verified_at;

  const res = await fetch("/api/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || "Failed to save settings");
  }
  return data.data ? normalizeProfileSettings(data.data) : null;
}

/** Trigger recovery verification email dispatch and return confirmation text. */
export async function sendVerificationEmail(): Promise<string> {
  const res = await fetch("/api/auth/verify-email", { method: "POST" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || "Failed to send verification email");
  }
  return data.data?.message || "Verification email sent";
}
