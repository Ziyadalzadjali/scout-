import { makeHandler } from "@/lib/api/core"; import { internalRoutes } from "@/lib/api/routes";
export const dynamic = "force-dynamic"; const handle = makeHandler(internalRoutes);
const h = async (r: Request, c: { params: Promise<{ path: string[] }> }) => handle(r, (await c.params).path.join("/"));
export { h as GET, h as POST };
