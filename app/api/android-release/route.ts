import { getAndroidRelease } from "@/lib/androidRelease";

export async function GET() {
  return Response.json(
    { data: await getAndroidRelease({ fresh: true }) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
