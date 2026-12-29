import test from "node:test";
import assert from "node:assert/strict";
import { SetupError, setupErrorMessage } from "../scripts/setup-errors.mjs";
test("bootstrap errors show actionable, explicitly safe configuration messages", () => {
  assert.equal(
    setupErrorMessage(new SetupError("กรุณาตั้งค่า: ADMIN_USERNAME")),
    "กรุณาตั้งค่า: ADMIN_USERNAME",
  );
  assert.match(setupErrorMessage({ code: "P2022" }), /prisma migrate deploy/);
  assert.match(setupErrorMessage({ code: "P2002" }), /ซ้ำ/);
});
test("database and unexpected errors never print raw credentials or driver messages", () => {
  const raw = "postgresql://user:secret@database.example/db";
  for (const code of ["P1000", "P1001", "UNKNOWN", undefined]) {
    const error = new Error(raw);
    error.code = code;
    const message = setupErrorMessage(error);
    assert.ok(!message.includes("secret"));
    assert.ok(!message.includes(raw));
  }
});
test("Supabase routing errors identify the missing project without echoing the connection string", () => {
  const error = {
    code: "P2039",
    meta: {
      driverAdapterError: {
        cause: {
          originalMessage:
            "(ENOTFOUND) tenant/user postgres.project-private-ref not found",
        },
      },
    },
  };
  const message = setupErrorMessage(error);
  assert.match(message, /Connect/);
  assert.ok(!message.includes("project-private-ref"));
});
