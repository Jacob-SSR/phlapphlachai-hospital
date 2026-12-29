"use client";
import { useState } from "react";
import {
  FileText,
  CalendarDays,
  Folder,
  ChevronDown,
  Link as LinkIcon,
  Search,
  ExternalLink,
  HeartPulse,
  Building2,
  ClipboardList,
  ChartColumn,
  Wallet,
  UsersRound,
} from "lucide-react";
import type { Content } from "@/lib/content";
import { linkCategories, legacyLinkCategories } from "@/lib/link-categories";

export function DocumentList({
  items,
  staff,
  onEdit,
  onDownload,
}: {
  items: Content[];
  staff: boolean;
  onEdit: (item: Content) => void;
  onDownload: (item: Content) => void;
}) {
  const [query, setQuery] = useState(""),
    [year, setYear] = useState("ทั้งหมด"),
    [category, setCategory] = useState("ทั้งหมด");
  const categories = Array.from(new Set(items.map((item) => item.category).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, "th", { numeric: true }));
  const years = Array.from(
    new Set(
      items
        .map((i) => String(i.fiscal_year))
        .filter((y) => y !== "null" && y !== "undefined"),
    ),
  )
    .sort()
    .reverse();
  const filtered = items.filter(
    (i) =>
      (year === "ทั้งหมด" || String(i.fiscal_year) === year) &&
      (category === "ทั้งหมด" || i.category === category) &&
      (i.title + " " + i.category + " " + i.body + " " + (i.fiscal_year ?? ""))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  const grouped = new Map<string, {
    key: string;
    year: number | null;
    category: string;
    items: Content[];
  }>();
  for (const item of filtered) {
    const groupYear = item.fiscal_year ?? null;
    const groupCategory = item.category || "เอกสารทั่วไป";
    const key = JSON.stringify([groupYear, groupCategory]);
    const group = grouped.get(key) ?? {
      key, year: groupYear, category: groupCategory, items: [],
    };
    group.items.push(item);
    grouped.set(key, group);
  }
  const groups = Array.from(grouped.values()).sort(
    (a, b) => (b.year ?? 0) - (a.year ?? 0) ||
      a.category.localeCompare(b.category, "th", { numeric: true }),
  );

  const yearGroups = Array.from(new Set(groups.map((group) => group.year))).map((groupYear) => ({
    year: groupYear,
    groups: groups.filter((group) => group.year === groupYear),
  }));

  return (
    <>
      <div className="filters document-filters">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="ค้นหาเอกสาร ITA"
            placeholder="ค้นหาชื่อเอกสารหรือหมวดหมู่"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="select-wrap">
          <select
            aria-label="ปีงบประมาณ"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            <option>ทั้งหมด</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="select-wrap">
          <select aria-label="หมวดเอกสาร ITA" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option>ทั้งหมด</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <p className="results">พบ {filtered.length} เอกสาร</p>
      <div className="document-list">
        {yearGroups.map((yearGroup) => (
          <details
            className="ita-year-group"
            key={String(yearGroup.year) + ":" + Boolean(query.trim()) + ":" + year}
            open={query.trim() || year !== "ทั้งหมด" ? true : undefined}
          >
            <summary>
              <span className="ita-year-icon"><CalendarDays size={27} /></span>
              <span className="ita-group-title">
                <span className="ita-year-eyebrow">คลังเอกสาร ITA</span>
                <strong>{yearGroup.year ? `ปีงบประมาณ ${yearGroup.year}` : "ไม่ระบุปี"}</strong>
              </span>
              <ChevronDown className="ita-group-chevron" size={22} />
              <span className="ita-year-meta">
                <span>{yearGroup.groups.length} หมวด</span>
                <span>{yearGroup.groups.reduce((total, group) => total + group.items.length, 0)} เอกสาร</span>
              </span>
              <span className="ita-year-hint">
                <span className="ita-year-closed">เปิดดูหมวดเอกสาร</span>
                <span className="ita-year-open">ยุบหมวดเอกสาร</span>
              </span>
            </summary>
            <div className="ita-year-items">
        {yearGroup.groups.map((group) => (
          <details
            className="ita-group"
            key={group.key + ":" + Boolean(query.trim())}
            open={query.trim() ? true : undefined}
          >
            <summary>
              <span className="service-icon"><Folder /></span>
              <span className="ita-group-title">
                <strong>{group.category}</strong>
                <small>{group.year ? `ปีงบประมาณ ${group.year} · ` : ""}{group.items.length} เอกสาร</small>
              </span>
              <ChevronDown className="ita-group-chevron" size={20} />
            </summary>
            <div className="ita-group-items">
              {group.items.map((item) => (
          <article className="document-row" key={item.id}>
            <span className="service-icon">
              <FileText />
            </span>
            <div>
              {!item.published && <span className="draft-badge">ฉบับร่าง</span>}
              <small>
                ปีงบประมาณ {item.fiscal_year} · {item.category}
              </small>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              {item.published_at && (
                <small>
                  เผยแพร่{" "}
                  {new Date(item.published_at).toLocaleDateString("th-TH")}
                </small>
              )}
            </div>
            <div className="document-actions">
              <button
                className="primary"
                disabled={!item.file_id}
                onClick={() => onDownload(item)}
              >
                ดาวน์โหลด PDF
              </button>
              {staff && (
                <button className="secondary" onClick={() => onEdit(item)}>
                  แก้ไข
                </button>
              )}
            </div>
          </article>
              ))}
            </div>
          </details>
        ))}
            </div>
          </details>
        ))}
      </div>
      {!filtered.length && (
        <div className="empty">
          <FileText />
          <h3>{items.length ? "ไม่พบเอกสารที่ค้นหา" : "ยังไม่มีเอกสารเผยแพร่"}</h3>
          <p>
            {items.length
              ? "ลองเปลี่ยนคำค้นหรือปีงบประมาณ"
              : "เอกสารที่เผยแพร่จะแสดงที่นี่ พร้อมปีงบประมาณและไฟล์ดาวน์โหลด"}
          </p>
        </div>
      )}
    </>
  );
}
const directoryIcons = [Building2, HeartPulse, ClipboardList, ChartColumn, Wallet, UsersRound];

export function LinkList({
  items,
  staff,
  onEdit,
}: {
  items: Content[];
  staff: boolean;
  onEdit: (item: Content) => void;
}) {
  const categories = [
    ...linkCategories,
    ...legacyLinkCategories.filter((category) => items.some((item) => item.category === category)),
    ...Array.from(new Set(items.map((item) => item.category))).filter(
      (category) => category && ![...linkCategories, ...legacyLinkCategories].some((known) => known === category),
    ),
  ];
  return (
    <>
      <div className="link-intro">
        <LinkIcon />
        <p>รวมลิงก์แยกตามหมวดงานของโรงพยาบาล</p>
      </div>
      <div className="directory-grid">
        {categories.map((category, index) => {
          const Icon = directoryIcons[index] ?? ExternalLink;
          const entries = items.filter((item) => item.category === category);
          return (
            <section className="directory-card" key={category}>
              <div className="directory-heading">
                <span className="directory-icon"><Icon size={24} /></span>
                <div>
                  <span className="directory-number">หมวด {String(index + 1).padStart(2, "0")}</span>
                  <h2>{category}</h2>
                </div>
              </div>
              <p className="directory-count">{entries.length} ลิงก์</p>
              {entries.map((item) => (
                <div className="link-entry" key={item.id}>
                  {!item.published && <span className="draft-badge">ฉบับร่าง</span>}
                  <a href={item.external_url ?? "#"} target="_blank" rel="noopener noreferrer">
                    {item.title} <ExternalLink size={15} />
                  </a>
                  {item.body && <p>{item.body}</p>}
                  {staff && <button className="inline-edit" onClick={() => onEdit(item)}>แก้ไขลิงก์</button>}
                </div>
              ))}
              {!entries.length && <p className="directory-empty">ยังไม่มีลิงก์ที่เผยแพร่</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
