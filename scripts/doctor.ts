import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { access, constants } from "node:fs/promises";
import { accountIdentity } from "../lib/login-identity.mjs";
import { setupErrorMessage } from "./setup-errors.mjs";
loadEnvConfig(process.cwd());
async function main() {
  let failed = false;
  const check = (label: string, ok: boolean, message = "") => {
    console.log(
      `${ok ? "ผ่าน" : "ยังไม่พร้อม"}: ${label}${message ? " — " + message : ""}`,
    );
    if (!ok) failed = true;
  };
  check(
    "JWT_SECRET",
    Buffer.byteLength(process.env.JWT_SECRET || "") >= 32,
    "อย่างน้อย 32 bytes",
  );
  try {
    accountIdentity(process.env.ADMIN_USERNAME, process.env.ADMIN_EMAIL);
    check("ชื่อผู้ใช้ผู้ดูแล", true);
  } catch {
    check("ชื่อผู้ใช้ผู้ดูแล", false, "ตรวจ ADMIN_USERNAME และ ADMIN_EMAIL (ไม่บังคับ)");
  }
  if (process.env.DATABASE_URL) {
    const db = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        max: 1,
        connectionTimeoutMillis: 5000,
      }),
    });
    try {
      await db.$queryRaw`SELECT 1`;
      check("ฐานข้อมูล", true);
      const account = await db.user.findUnique({
        where: {
          username: (process.env.ADMIN_USERNAME ?? "").trim().toLowerCase(),
        },
        select: { active: true },
      });
      check(
        "บัญชีผู้ดูแล",
        !!account?.active,
        account?.active ? "" : "ใช้ npm run db:setup เพื่อสร้างบัญชีแรก",
      );
      if (!account)
        check(
          "รหัสผ่านเริ่มต้น",
          (process.env.ADMIN_PASSWORD?.length ?? 0) >= 12,
          "อย่างน้อย 12 ตัวสำหรับสร้างบัญชีครั้งแรก",
        );
    } catch (error) {
      check("ฐานข้อมูล", false, setupErrorMessage(error));
    } finally {
      await db.$disconnect();
    }
  } else check("ฐานข้อมูล", false, "ยังไม่ได้ตั้ง DATABASE_URL");
  try {
    if (!process.env.UPLOAD_DIR) throw Error();
    await access(process.env.UPLOAD_DIR, constants.W_OK);
    check("โฟลเดอร์ PDF", true);
  } catch {
    check("โฟลเดอร์ PDF", false, "ตรวจ UPLOAD_DIR และสิทธิ์เขียน");
  }
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = process.env;
  if (cloud && key && secret) {
    try {
      const result = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/ping`,
        {
          headers: {
            Authorization:
              "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
          },
          signal: AbortSignal.timeout(10000),
        },
      );
      check("Cloudinary", result.ok, result.ok ? "" : "ตรวจค่าบัญชีและ API key");
    } catch {
      check("Cloudinary", false, "เชื่อมต่อไม่ได้");
    }
  } else check("Cloudinary", false, "ยังไม่ได้ตั้งค่าครบ");
  if (failed) process.exitCode = 1;
}
main().catch(() => {
  console.error("ตรวจระบบไม่สำเร็จ กรุณาตรวจ env โดยไม่ส่งรหัสลับในแชต");
  process.exitCode = 1;
});
