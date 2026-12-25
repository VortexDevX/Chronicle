import type { Metadata } from "next";
import ClientSessionProvider from "@/components/ClientSessionProvider";
import { getServerSession } from "@/lib/serverSession";

export const metadata: Metadata = {
  title: "Private media library",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession();
  return (
    <ClientSessionProvider
      initialSession={{ username: session.username, avatarUrl: session.avatarUrl }}
    >
      {children}
    </ClientSessionProvider>
  );
}
