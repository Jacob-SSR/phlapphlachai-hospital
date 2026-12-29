import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

loadEnvConfig(process.cwd());
const apply = process.argv.includes("--apply");

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("กรุณาตั้ง DATABASE_URL");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const imports = await db.auditLog.findMany({
      where: { action: "import" },
      select: { contentId: true },
    });
    const ids = [...new Set(imports.map(row => row.contentId))];
    const documents = await db.content.findMany({
      where: { id: { in: ids }, kind: "ita", fiscalYear: 2569, deletedAt: null },
      select: { id: true, title: true, fileId: true, published: true },
    });
    console.log(`พบรายการ ITA 2569 ที่นำเข้า ${documents.length} รายการ เผยแพร่แล้ว ${documents.filter(d => d.published).length} รายการ`);
    if (documents.length !== 51 || documents.some(d => !d.fileId)) {
      throw new Error("จำนวนรายการหรือไฟล์แนบไม่ตรงกับชุด 51 ไฟล์ จึงหยุดการเปลี่ยนสถานะ");
    }
    if (!apply) {
      console.log("ตรวจสอบเท่านั้น ใช้ --apply เพื่อเผยแพร่");
      return;
    }
    const actorId = process.env.ITA_IMPORT_AUTHOR_ID;
    if (!actorId) throw new Error("กรุณาตั้ง ITA_IMPORT_AUTHOR_ID");
    let published = 0;
    const now = new Date();
    await db.$transaction(async tx => {
      for (const doc of documents.filter(d => !d.published)) {
        const result = await tx.content.updateMany({
          where: { id: doc.id, kind: "ita", fiscalYear: 2569, deletedAt: null, published: false },
          data: { published: true, publishedAt: now, version: { increment: 1 } },
        });
        if (result.count) {
          await tx.auditLog.create({
            data: { contentId: doc.id, actorId, action: "publish-batch", title: doc.title },
          });
          published++;
        }
      }
    }, { timeout: 60000 });
    console.log(`เปลี่ยนเป็นเผยแพร่ ${published} รายการ`);
  } finally {
    await db.$disconnect();
  }
}
main().catch(error => {
  const message = error instanceof Error && /^[ก-๙]/.test(error.message)
    ? error.message
    : "เผยแพร่ไม่สำเร็จ กรุณาตรวจการเชื่อมต่อฐานข้อมูล";
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code) : "";
  console.error(message + (/^(P\d{4}|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EACCES)$/.test(code) ? " (" + code + ")" : ""));
  process.exitCode = 1;
});