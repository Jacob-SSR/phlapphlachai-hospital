"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import type { StaffUser } from "@/lib/use-content";

type Row = StaffUser & { active: boolean };
const message = (e: unknown) => (e instanceof Error ? e.message : "ดำเนินการไม่สำเร็จ");

export default function UsersPage() {
  const [me, setMe] = useState<StaffUser | null>(null),
    [rows, setRows] = useState<Row[]>([]),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const session: StaffUser = await apiFetch("/api/session");
      if (session.role !== "admin") throw Error("หน้านี้สำหรับผู้ดูแลระบบเท่านั้น");
      setRows((await apiFetch("/api/users")).items);
      setMe(session);
    } catch (e) {
      setMe(null);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function change(row: Row, patch: Partial<Row>, question: string, done: string) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { item } = await apiFetch(`/api/users/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setRows((list) => list.map((r) => (r.id === item.id ? item : r)));
      setNotice(done);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { item } = await apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      setRows((list) => [...list, item]);
      setNotice(`เพิ่มบัญชี ${item.username} แล้ว`);
      form.reset();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const shown = rows.filter((r) =>
    `${r.name} ${r.username} ${r.email ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <main className="container section">
      <Link href="/">กลับหน้าแรก</Link>
      <h1>จัดการผู้ใช้</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      <p role="status">{busy ? "กำลังดำเนินการ…" : notice}</p>
      {me && (
        <>
          <details>
            <summary>เพิ่มบัญชีพนักงาน</summary>
            <form className="staff-form" onSubmit={create}>
              <div className="form-columns">
                <label>ชื่อ-สกุล<input name="name" required maxLength={100} /></label>
                <label>ชื่อผู้ใช้<input name="username" required minLength={3} maxLength={64} autoComplete="off" autoCapitalize="none" /></label>
                <label>อีเมล (ไม่บังคับ)<input name="email" type="email" maxLength={191} /></label>
                <label>รหัสผ่าน (อย่างน้อย 12 ตัว)<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" /></label>
                <label>
                  สิทธิ์
                  <select name="role" defaultValue="editor">
                    <option value="editor">เจ้าหน้าที่</option>
                    <option value="admin">ผู้ดูแลระบบ</option>
                  </select>
                </label>
              </div>
              <button className="primary" disabled={busy}>เพิ่มบัญชี</button>
            </form>
          </details>
          <div className="staff-form">
            <label>ค้นหาพนักงาน<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          </div>
          <div className="document-list">
            {shown.map((r) => {
              const admin = r.role === "admin",
                self = r.id === me.id;
              return (
                <div className="document-row" key={r.id}>
                  <div>
                    <h3>{r.name}{self && " (คุณ)"}</h3>
                    <p>{r.username}{r.email && `, ${r.email}`}</p>
                    <small>
                      {admin ? "ผู้ดูแลระบบ" : "เจ้าหน้าที่"}
                      {!r.active && <span className="draft-badge"> ปิดใช้งาน</span>}
                    </small>
                  </div>
                  {!self && (
                    <div className="document-actions">
                      <button
                        className="inline-edit"
                        disabled={busy}
                        onClick={() =>
                          change(
                            r,
                            { role: admin ? "editor" : "admin" },
                            admin ? `ถอดสิทธิ์ผู้ดูแลของ ${r.name}?` : `ตั้ง ${r.name} เป็นผู้ดูแลระบบ?`,
                            `เปลี่ยนสิทธิ์ของ ${r.name} แล้ว`,
                          )
                        }
                      >
                        {admin ? "ถอดสิทธิ์ผู้ดูแล" : "ตั้งเป็นผู้ดูแล"}
                      </button>
                      <button
                        className="inline-edit"
                        disabled={busy}
                        onClick={() =>
                          change(
                            r,
                            { active: !r.active },
                            `${r.active ? "ปิด" : "เปิด"}ใช้งานบัญชีของ ${r.name}?`,
                            `${r.active ? "ปิด" : "เปิด"}ใช้งานบัญชีของ ${r.name} แล้ว`,
                          )
                        }
                      >
                        {r.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!shown.length && !busy && <p className="staff-empty">ไม่พบพนักงานที่ค้นหา</p>}
          </div>
        </>
      )}
    </main>
  );
}
