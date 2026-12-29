export class SetupError extends Error {}
export function setupErrorMessage(error) {
  if (error instanceof SetupError) return error.message;
  const databaseMessage =
    error?.meta?.driverAdapterError?.cause?.originalMessage ??
    error?.meta?.driverAdapterError?.cause?.message ??
    "";
  if (/tenant\/user.*not found|tenant or user not found/i.test(databaseMessage))
    return "Supabase Pooler หาโปรเจกต์ไม่พบ กรุณาคัดลอก Session Pooler จากหน้า Connect ใหม่ (ตรวจ host และ project ref)";
  if (
    /MaxClientsInSessionMode|max client connections|too many clients/i.test(
      databaseMessage,
    )
  )
    return "จำนวนการเชื่อมต่อฐานข้อมูลเต็ม กรุณาปิดโปรแกรมที่ไม่ได้ใช้แล้วลองใหม่";
  const messages = {
    P1000: "ชื่อผู้ใช้หรือรหัสผ่านฐานข้อมูลไม่ถูกต้อง",
    P1001: "ติดต่อฐานข้อมูลไม่ได้ กรุณาตรวจ connection URL และเครือข่าย",
    P1010: "บัญชีฐานข้อมูลไม่มีสิทธิ์เข้าถึงข้อมูล",
    P2002: "ชื่อผู้ใช้หรืออีเมลซ้ำกับบัญชีที่มีอยู่แล้ว",
    P2021: "ยังไม่มีตารางบัญชี กรุณารัน npx prisma migrate deploy",
    P2022: "โครงสร้างตารางยังไม่ครบ กรุณารัน npx prisma migrate deploy",
  };
  return messages[error?.code] ?? "กรุณาตรวจการเชื่อมฐานข้อมูลและ migration";
}
