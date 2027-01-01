import type { Metadata } from "next";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Download, ShieldCheck } from "lucide-react";
import { MarketingFooter, MarketingHeader } from "@/components/marketing/MarketingChrome";
import { LinkPendingIndicator } from "@/components/LinkPendingIndicator";
import { verifyAuthToken } from "@/lib/auth";
import { getAndroidRelease } from "@/lib/androidRelease";

export const metadata: Metadata = {
  title: "Download Chronicle Android App | Chronicle X",
  description:
    "Download the official Chronicle X Android app (APK) for the hosted media tracker. Get automatic manhwa and donghua release push alerts, track anime and light novels, and read hosted novels on the go.",
  alternates: { canonical: "/download" },
};

export default async function DownloadPage() {
  const cookieStore = await cookies();
  const isAuthenticated = Boolean(verifyAuthToken(cookieStore.get("auth_token")?.value));
  const release = await getAndroidRelease();
  const appDetails = {
    ...release,
    minAndroid: "Android 8.0+ (Oreo or higher)",
    package: "com.vortexdevx.chronicle",
    filename: "chronicle.apk",
  };

  return (
    <div className="marketing-site simple-home">
      <MarketingHeader isAuthenticated={isAuthenticated} />

      <main>
        <section className="simple-hero">
          <div className="marketing-container simple-hero-grid">
            <div className="simple-hero-copy">
              <div className="download-app-header-badge">
                <Image
                  src="/icon.png"
                  alt="Chronicle X App Logo"
                  width={56}
                  height={56}
                  priority
                  style={{
                    borderRadius: "0",
                    border: "1px solid var(--border)",
                  }}
                />
                <span className="simple-kicker">Native Android Experience</span>
              </div>
              <h1>Chronicle on your phone.</h1>
              <p>
                Get automatic manhwa and donghua release alerts right on your home screen. Track
                anime and light novels, and access the built-in novel reading room from the same
                hosted account.
              </p>

              <div className="simple-actions">
                <a
                  className="marketing-button"
                  href={appDetails.downloadUrl}
                  download={appDetails.filename}
                >
                  <Download size={18} aria-hidden="true" />
                  Download Android APK
                </a>
                <Link className="simple-text-link" href={isAuthenticated ? "/library" : "/login"}>
                  {isAuthenticated ? "Open web library" : "Sign in to web"}
                  <LinkPendingIndicator />
                </Link>
              </div>

              <small>
                Version {appDetails.version} · {appDetails.size} · Signed &amp; Verified
              </small>
            </div>

            <div className="simple-capability-panel" aria-label="App specifications">
              <header>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <Image
                    src="/favicon.png"
                    alt="Chronicle Icon"
                    width={40}
                    height={40}
                    style={{ borderRadius: "0" }}
                  />
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span>Official Release</span>
                    <strong>Chronicle Android</strong>
                  </div>
                </div>
                <small>v{appDetails.version}</small>
              </header>

              <dl>
                <div>
                  <dt>File size</dt>
                  <dd>{appDetails.size} (Lightweight)</dd>
                  <dd className="capability-tag">APK</dd>
                </div>
                <div>
                  <dt>Compatibility</dt>
                  <dd>{appDetails.minAndroid}</dd>
                  <dd className="capability-tag">API 26+</dd>
                </div>
                <div>
                  <dt>Notifications</dt>
                  <dd>FCM Push for new chapters &amp; episodes</dd>
                  <dd className="capability-tag">PUSH</dd>
                </div>
                <div>
                  <dt>Security</dt>
                  <dd>RSA-2048 Signed release build</dd>
                  <dd className="capability-tag">PASS</dd>
                </div>
              </dl>

              <footer>
                <ShieldCheck size={15} aria-hidden="true" /> Direct APK download from Chronicle
              </footer>
            </div>
          </div>
        </section>

        <section className="simple-section" aria-labelledby="install-guide-heading">
          <div className="marketing-container">
            <div className="simple-section-heading">
              <span>Quick setup</span>
              <h2 id="install-guide-heading">How to install the APK</h2>
              <p>Three quick steps to get Chronicle running on your Android device.</p>
            </div>

            <div className="simple-feature-list">
              <article>
                <span>01</span>
                <h3>Download the APK</h3>
                <p>
                  Tap the download button above to save <code>chronicle.apk</code> directly to your
                  device.
                </p>
              </article>
              <article>
                <span>02</span>
                <h3>Allow Installation</h3>
                <p>
                  Open the downloaded file. If prompted by Android, tap &quot;Settings&quot; and
                  enable &quot;Allow from this source&quot;.
                </p>
              </article>
              <article>
                <span>03</span>
                <h3>Sign in &amp; Enable Push</h3>
                <p>
                  Launch Chronicle, sign in to your account, and allow notification permissions to
                  get live release updates.
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
