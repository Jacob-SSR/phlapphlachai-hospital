import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createHash, randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3111";
const parsed = new URL(base);
if (!["127.0.0.1", "localhost"].includes(parsed.hostname))
  throw Error("Integration checks must target localhost");
const tag = "ระบบทดสอบ " + randomUUID(),
  fileTag = "check-" + randomUUID();
const items = new Set<string>(),
  mediaIds = new Set<string>();
let cookie = "",
  actorId = "",
  checks = 0;
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5000,
  }),
});
function pdfFixture() {
  const stream =
    "BT /F1 12 Tf 20 60 Td (Hospital system integration check) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let result = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(result));
    result += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(result);
  result += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n ")
    .join(
      "\n",
    )}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(result);
}
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  authenticated = true,
  expected = 200,
) {
  const headers: Record<string, string> = { Origin: base };
  if (authenticated && cookie) headers.Cookie = cookie;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(base + path, { method, headers, body: payload });
  assert.equal(
    response.status,
    expected,
    `${method} ${path}: HTTP ${response.status}`,
  );
  checks++;
  return response;
}
async function json(
  path: string,
  method = "GET",
  body?: unknown,
  authenticated = true,
  expected = 200,
) {
  return (await request(path, method, body, authenticated, expected)).json();
}
async function create(body: Record<string, unknown>) {
  const data = await json("/api/content", "POST", body, true, 201);
  items.add(data.item.id);
  return data.item;
}
async function run() {
  assert.ok(
    process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD,
    "Configure admin account first",
  );
  const login = await request(
    "/api/auth/login",
    "POST",
    {
      identifier: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
    },
    false,
  );
  const setCookie = login.headers.get("set-cookie") || "";
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  cookie = setCookie.split(";")[0];
  actorId = (await login.json()).id;
  await json("/api/session");
  let news = await create({
    kind: "news",
    title: tag,
    body: "ข้อมูลตรวจระบบที่จะลบเมื่อทดสอบเสร็จ",
    category: "ข่าวสารโรงพยาบาล",
    published: false,
  });
  let publicItems = (await json("/api/content", "GET", undefined, false)).items;
  assert.ok(!publicItems.some((x: { id: string }) => x.id === news.id));
  checks++;
  const image = new FormData();
  image.append(
    "file",
    new Blob([await readFile("public/hero-concept.png")], {
      type: "image/png",
    }),
    fileTag + ".png",
  );
  const imageResult = await json(
    "/api/uploads/image",
    "POST",
    image,
    true,
    201,
  );
  mediaIds.add(imageResult.id);
  const pdfBytes = pdfFixture(),
    pdf = new FormData();
  pdf.append(
    "file",
    new Blob([pdfBytes], { type: "application/pdf" }),
    fileTag + ".pdf",
  );
  const pdfResult = await json("/api/uploads/pdf", "POST", pdf, true, 201);
  mediaIds.add(pdfResult.id);
  const originalVersion = news.version;
  news = (
    await json(`/api/content/${news.id}`, "PATCH", {
      ...news,
      image_id: imageResult.id,
      file_id: pdfResult.id,
    })
  ).item;
  await json(
    `/api/content/${news.id}`,
    "PATCH",
    { ...news, version: originalVersion },
    true,
    409,
  );
  await json(`/api/content/${news.id}/download`, "GET", undefined, false, 404);
  let file = await request(`/api/content/${news.id}/download`);
  assert.match(file.headers.get("content-type") || "", /application\/pdf/);
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(pdfBytes));
  checks++;
  news = (
    await json(`/api/content/${news.id}`, "PATCH", { ...news, published: true })
  ).item;
  publicItems = (await json("/api/content", "GET", undefined, false)).items;
  assert.ok(publicItems.some((x: { id: string }) => x.id === news.id));
  checks++;
  file = await request(
    `/api/content/${news.id}/download`,
    "GET",
    undefined,
    false,
  );
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(pdfBytes));
  checks++;
  news = (
    await json(`/api/content/${news.id}`, "PATCH", {
      ...news,
      published: false,
    })
  ).item;
  await json(`/api/content/${news.id}/download`, "GET", undefined, false, 404);
  await json(
    "/api/content",
    "POST",
    {
      kind: "ita",
      title: tag,
      body: "",
      category: "ตรวจระบบ",
      fiscal_year: 2569,
      published: true,
    },
    true,
    400,
  );
  const ita = await create({
    kind: "ita",
    title: tag,
    body: "ตรวจเอกสาร ITA",
    category: "ตรวจระบบ",
    fiscal_year: 2569,
    published: true,
    file_id: pdfResult.id,
  });
  await request(`/api/content/${ita.id}/download`, "GET", undefined, false);
  let link = await create({
    kind: "link",
    title: tag,
    body: "ตรวจระบบลิงก์",
    category: "สำหรับประชาชน",
    external_url: "https://example.org/",
    published: true,
  });
  link = (
    await json(`/api/content/${link.id}`, "PATCH", {
      ...link,
      title: tag + " แก้ไข",
    })
  ).item;
  for (const item of [news, ita, link])
    await json(`/api/content/${item.id}`, "DELETE", { version: item.version });
  await json(`/api/content/${ita.id}/download`, "GET", undefined, false, 404);
  const afterDelete = (await json("/api/content")).items;
  assert.ok(!afterDelete.some((x: { id: string }) => items.has(x.id)));
  checks++;
  await json("/api/auth/logout", "POST");
  await json("/api/session", "GET", undefined, true, 401);
  console.log(
    `${checks} integration checks passed: JWT, drafts, CRUD, version conflicts, image and PDF, logout`,
  );
}
async function cleanup() {
  if (items.size) {
    await db.auditLog.deleteMany({
      where: { contentId: { in: [...items] }, actorId },
    });
    await db.content.deleteMany({
      where: {
        id: { in: [...items] },
        authorId: actorId,
        title: { startsWith: tag },
      },
    });
  }
  if (!mediaIds.size) return;
  const media = await db.media.findMany({
    where: {
      id: { in: [...mediaIds] },
      uploadedBy: actorId,
      name: { startsWith: fileTag },
    },
    include: {
      images: { select: { id: true } },
      files: { select: { id: true } },
    },
  });
  for (const item of media) {
    if (item.images.length || item.files.length)
      throw Error("Test asset is still referenced; preserving it");
    if (item.kind === "pdf") {
      if (!/^[a-f0-9-]{36}\.pdf$/.test(item.storageKey))
        throw Error("Invalid test PDF path");
      await unlink(join(resolve(process.env.UPLOAD_DIR!), item.storageKey));
    } else {
      if (!/^hospital-news\/[a-f0-9-]{36}$/.test(item.storageKey))
        throw Error("Invalid test image ID");
      const params = {
          public_id: item.storageKey,
          timestamp: String(Math.floor(Date.now() / 1000)),
        },
        canonical = Object.entries(params)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}=${v}`)
          .join("&"),
        body = new FormData();
      for (const [k, v] of Object.entries(params)) body.append(k, v);
      body.append("api_key", process.env.CLOUDINARY_API_KEY!);
      body.append(
        "signature",
        createHash("sha256")
          .update(canonical + process.env.CLOUDINARY_API_SECRET)
          .digest("hex"),
      );
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(process.env.CLOUDINARY_CLOUD_NAME!)}/image/destroy`,
        { method: "POST", body, signal: AbortSignal.timeout(10000) },
      );
      const result = await response.json();
      if (!response.ok || !["ok", "not found"].includes(result.result))
        throw Error("Unable to remove test image");
    }
    await db.media.delete({ where: { id: item.id } });
  }
  console.log(
    "Removed only the records and files created by this integration run",
  );
}
async function main() {
  try {
    await run();
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Integration checks failed",
    );
    process.exitCode = 1;
  } finally {
    try {
      await cleanup();
    } catch {
      console.error(
        "Some test data remains; inspect the test run before removing anything",
      );
      process.exitCode = 1;
    }
    await db.$disconnect();
  }
}
void main();
