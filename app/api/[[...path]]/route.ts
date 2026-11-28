import { handle } from "@/lib/api";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
