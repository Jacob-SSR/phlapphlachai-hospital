import { getDb } from "@/lib/server/db";
import { requireAdmin, userSelect } from "@/lib/server/users";
import { checkOrigin, fail, HttpError, json, readJson } from "@/lib/server/http";
import { hashPassword } from "@/lib/auth-core.mjs";
import { accountIdentity } from "@/lib/login-identity.mjs";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const items = await getDb().user.findMany({
      select: userSelect,
      orderBy: { createdAt: "asc" },
    });
    return json({ items });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request),
      body = await readJson(request),
      name = typeof body.name === "string" ? body.name.trim() : "",
      role = body.role;
    if (!name || name.length > 100)
      throw new HttpError(400, "กรุณากรอกชื่อ-สกุล ไม่เกิน 100 ตัวอักษร");
    if (role !== "admin" && role !== "editor")
      throw new HttpError(400, "สิทธิ์ไม่ถูกต้อง");
    let account, passwordHash: string;
    try {
      account = accountIdentity(body.username, body.email);
      passwordHash = await hashPassword(body.password);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "ข้อมูลไม่ถูกต้อง");
    }
    try {
      const item = await getDb().$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { ...account, name, role, passwordHash },
          select: userSelect,
        });
        await tx.auditLog.create({
          data: {
            contentId: created.id,
            actorId: admin.id,
            action: `user:create:${role}`,
            title: created.username,
          },
        });
        return created;
      });
      return json({ item }, 201);
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw new HttpError(409, "ชื่อผู้ใช้หรืออีเมลนี้มีอยู่แล้ว");
      throw e;
    }
  } catch (e) {
    return fail(e);
  }
}
