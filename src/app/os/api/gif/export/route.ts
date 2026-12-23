// GET /os/api/gif/export?report=… — the GIF admin CSV reports on the Company OS host (public /api routes don't answer
// there). Same handler and the same server-side admin check as /api/gif/admin/export.
export { GET } from "@/app/api/gif/admin/export/route";
export const dynamic = "force-dynamic";
