import "server-only";
import { requireStaff } from "./auth";
import { HttpError } from "./http";

export async function requireAdmin(request: Request) {
  const user = await requireStaff(request);
  if (user.role !== "admin")
    throw new HttpError(403, "เฉพาะผู้ดูแลระบบเท่านั้น");
  return user;
}

// ห้ามส่ง passwordHash ออกจากเซิร์ฟเวอร์
export const userSelect = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  active: true,
} as const;
