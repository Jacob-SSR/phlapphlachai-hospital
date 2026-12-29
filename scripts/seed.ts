import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../lib/auth-core.mjs";
import { accountIdentity } from "../lib/login-identity.mjs";
import { SetupError, setupErrorMessage } from "./setup-errors.mjs";
loadEnvConfig(process.cwd());
async function main() {
  const {
    DATABASE_URL,
    JWT_SECRET,
    ADMIN_USERNAME,
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
  } = process.env;
  const missing = Object.entries({
    DATABASE_URL,
    JWT_SECRET,
    ADMIN_USERNAME,
    ADMIN_PASSWORD,
  })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) throw new SetupError("กรุณาตั้งค่า: " + missing.join(", "));
  if (Buffer.byteLength(JWT_SECRET!) < 32)
    throw new SetupError("JWT_SECRET ต้องยาวอย่างน้อย 32 bytes");
  let passwordHash: string, account: { username: string; email: string | null };
  try {
    passwordHash = await hashPassword(ADMIN_PASSWORD!);
    account = accountIdentity(ADMIN_USERNAME, ADMIN_EMAIL);
  } catch (error) {
    throw new SetupError(
      error instanceof Error ? error.message : "ข้อมูลบัญชีไม่ถูกต้อง",
    );
  }
  const { username, email } = account;
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: DATABASE_URL }),
  });
  try {
    const existing = await db.user.findFirst({
      where: { OR: [{ username }, ...(email ? [{ email }] : [])] },
    });
    if (existing) {
      console.log("มีบัญชีนี้แล้ว ไม่เปลี่ยนรหัสผ่านหรือสิทธิ์เดิม");
      console.log("ชื่อผู้ใช้ปัจจุบัน: " + existing.username);
      return;
    }
    await db.user.create({
      data: {
        username,
        email,
        passwordHash,
        name: process.env.ADMIN_NAME || "ผู้ดูแลระบบ",
        role: "admin",
      },
    });
    console.log("สร้างบัญชีผู้ดูแลระบบแล้ว");
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error("ตั้งค่าบัญชีไม่สำเร็จ: " + setupErrorMessage(error));
  process.exitCode = 1;
});
