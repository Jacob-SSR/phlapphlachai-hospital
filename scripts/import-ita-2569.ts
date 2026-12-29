import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, readFile, readdir, stat, unlink } from "node:fs/promises";
import { basename, extname, join, relative, resolve, sep } from "node:path";

loadEnvConfig(process.cwd());

const source = resolve(process.env.ITA_IMPORT_DIR || "data/ita-2569-import");
const apply = process.argv.includes("--apply");
const limit = 20 * 1024 * 1024;

async function collect(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile() && extname(entry.name).toLowerCase() === ".pdf") files.push(path);
  }
  return files;
}

async function main() {
  const paths = (await collect(source)).sort((a, b) => a.localeCompare(b, "th", { numeric: true }));
  if (!paths.length) throw new Error("ไม่พบ PDF ในโฟลเดอร์นำเข้า");
  const documents = [];
  for (const path of paths) {
    const parts = relative(source, path).split(sep);
    if (parts.length < 2 || !/^MOIT\s*\d+/i.test(parts[0])) {
      throw new Error("โฟลเดอร์เอกสารต้องขึ้นต้นด้วย MOIT และเลขข้อ");
    }
    const info = await stat(path);
    if (info.size > limit || info.size < 5) throw new Error("ขนาด PDF ไม่ถูกต้อง: " + basename(path));
    const bytes = await readFile(path);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("ไฟล์ไม่ใช่ PDF: " + basename(path));
    }
    documents.push({
      path,
      name: basename(path),
      title: basename(path, extname(path)).slice(0, 200),
      category: parts[0].slice(0, 100),
      size: info.size,
    });
  }
  console.log(`พบ PDF ${documents.length} ไฟล์ ใน ${new Set(documents.map(d => d.category)).size} หมวด`);
  if (!apply) {
    console.log("ตรวจไฟล์เท่านั้น หากต้องการนำเข้าและเผยแพร่ ให้ใช้ --apply");
    return;
  }
  const connectionString = process.env.DATABASE_URL;
  const authorId = process.env.ITA_IMPORT_AUTHOR_ID;
  const uploadDir = process.env.UPLOAD_DIR;
  if (!connectionString || !authorId || !uploadDir) {
    throw new Error("กรุณาตั้ง DATABASE_URL, UPLOAD_DIR และ ITA_IMPORT_AUTHOR_ID");
  }
  const destination = resolve(uploadDir);
  for (const forbidden of ["public", "out"]) {
    const root = resolve(forbidden);
    if (destination === root || destination.startsWith(root + sep)) {
      throw new Error("UPLOAD_DIR ต้องอยู่นอก public และ out");
    }
  }
  await mkdir(destination, { recursive: true });
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  let imported = 0, skipped = 0;
  try {
    for (const doc of documents) {
      const existing = await db.content.findFirst({
        where: { kind: "ita", fiscalYear: 2569, category: doc.category, title: doc.title, deletedAt: null },
        select: { id: true },
      });
      if (existing) { skipped++; continue; }
      const storageKey = `${randomUUID()}.pdf`;
      const storedPath = join(destination, storageKey);
      await copyFile(doc.path, storedPath, constants.COPYFILE_EXCL);
      try {
        await db.$transaction(async tx => {
          const media = await tx.media.create({
            data: { kind: "pdf", storageKey, name: doc.name, size: doc.size, uploadedBy: authorId },
          });
          const item = await tx.content.create({
            data: {
              kind: "ita", title: doc.title, category: doc.category, fiscalYear: 2569,
              body: "", published: true, publishedAt: new Date(), authorId, fileId: media.id,
            },
          });
          await tx.auditLog.create({
            data: { contentId: item.id, actorId: authorId, action: "import", title: doc.title },
          });
        });
        imported++;
      } catch (error) {
        await unlink(storedPath).catch(() => {});
        throw error;
      }
    }
    console.log(`นำเข้า ${imported} รายการเผยแพร่ ข้ามรายการเดิม ${skipped} รายการ`);
  } finally {
    await db.$disconnect();
  }
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "นำเข้าไม่สำเร็จ");
  process.exitCode = 1;
});