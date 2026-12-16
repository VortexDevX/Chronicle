import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const defaultApkDownloadUrl =
  "https://github.com/VortexDevX/Chronicle/releases/latest/download/chronicle.apk";

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    root: projectRoot,
  },
  async redirects() {
    const destination =
      process.env.ANDROID_APK_DOWNLOAD_URL?.trim() || defaultApkDownloadUrl;
    return [
      {
        source: "/downloads/chronicle.apk",
        destination,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
