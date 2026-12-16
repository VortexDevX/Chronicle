"use client";

import { Download, Smartphone } from "lucide-react";
import { androidRelease } from "@/lib/androidReleaseMeta";

interface DevicesSettingsTabProps {
  active: boolean;
}

/** Android APK distribution details and direct download panel. */
export function DevicesSettingsTab({ active }: DevicesSettingsTabProps) {
  return (
    <div
      className="settings-section"
      hidden={!active}
      id="settings-panel-devices"
      role="tabpanel"
      aria-labelledby="settings-tab-devices"
    >
      <div className="modal-section-header">
        <Smartphone size={15} />
        <span>Mobile App</span>
      </div>
      <div className="settings-app-banner">
        <div className="settings-app-icon-wrap">
          <Smartphone size={22} />
        </div>
        <div className="settings-app-content">
          <div className="settings-app-title-row">
            <strong>Chronicle for Android</strong>
            <span className="settings-app-badge">v{androidRelease.version} Release</span>
          </div>
          <p>
            Official signed APK with native push alerts, offline library caching, and quick home
            screen access.
          </p>
        </div>
        <a
          href="/downloads/chronicle.apk"
          download="chronicle.apk"
          className="settings-app-download-btn"
          title="Download Chronicle Android APK"
        >
          <Download size={15} />
          <span>Download APK ({androidRelease.size})</span>
        </a>
      </div>
    </div>
  );
}
