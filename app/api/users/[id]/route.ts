import { getDb } from "@/lib/server/db";
import { requireAdmin, userSelect } from "@/lib/server/users";
import { checkOrigin, fail, HttpError, json, readJson } from "@/lib/server/http";
import { validId } from "@/lib/security.mjs";
export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request),
      { id } = await context.params,
      { role, active } = await readJson(request);
    if (!validId(id)) throw new HttpError(400, "รหัสผู้ใช้ไม่ถูกต้อง");
    if (
      (role === undefined && active === undefined) ||
      (role !== undefined && role !== "admin" && role !== "editor") ||
      (active !== undefined && typeof active !== "boolean")
    )
      throw new HttpError(400, "ข้อมูลไม่ถูกต้อง");
    // กันไม่ให้ระบบเหลือผู้ดูแล 0 คน
    if (id === admin.id)
      throw new HttpError(400, "ไม่สามารถเปลี่ยนสิทธิ์หรือปิดบัญชีของตัวเองได้");
    // Serializable: admin สองคนลดสิทธิ์กันเองพร้อมกันจะไม่สำเร็จทั้งคู่
    const item = await getDb().$transaction(
      async (tx) => {
        const actor = await tx.user.findUnique({ where: { id: admin.id } });
        if (!actor?.active || actor.role !== "admin")
          throw new HttpError(403, "เฉพาะผู้ดูแลระบบเท่านั้น");
        if (!(await tx.user.findUnique({ where: { id } })))
          throw new HttpError(404, "ไม่พบผู้ใช้");
        const updated = await tx.user.update({
          where: { id },
          data: { role, active },
          select: userSelect,
        });
        if (active === false)
          await tx.session.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        await tx.auditLog.create({
          data: {
            contentId: id,
            actorId: admin.id,
            action:
              role !== undefined ? `user:role:${role}` : `user:active:${active}`,
            title: updated.username,
          },
        });
        return updated;
      },
      { isolationLevel: "Serializable" },
    );
    return json({ item });
  } catch (e) {
    return fail(e);
  }
}
