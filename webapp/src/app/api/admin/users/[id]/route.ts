import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-guard";
import { hashPassword, type AdminRole, MIN_PASSWORD_LENGTH } from "@/lib/admin-auth";
import { revokeAllSessions } from "@/lib/admin-session";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const target = await prisma.adminUser.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "not_found" }, { status: 404 });

  let body: { password?: unknown; role?: unknown; resetTwoFactor?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const data: {
    passwordHash?: string;
    role?: AdminRole;
    totpSecret?: null;
    totpPendingSecret?: null;
    totpLastStep?: null;
    totpEnabledAt?: null;
  } = {};

  // A lost or replaced phone: the account sets two-factor up again at its
  // next sign-in, and is signed out everywhere now — whoever has the old
  // phone must not keep a session either.
  if (body.resetTwoFactor === true) {
    Object.assign(data, { totpSecret: null, totpPendingSecret: null, totpLastStep: null, totpEnabledAt: null });
  }

  if (body.password != null) {
    const password = String(body.password);
    if (password.length < MIN_PASSWORD_LENGTH)
      return NextResponse.json({ error: `Пароль має містити щонайменше ${MIN_PASSWORD_LENGTH} символів` }, { status: 400 });
    data.passwordHash = hashPassword(password);
  }

  if (body.role != null) {
    const role: AdminRole = body.role === "OWNER" ? "OWNER" : "EDITOR";
    // Don't allow demoting the last remaining owner.
    if (target.role === "OWNER" && role !== "OWNER") {
      const owners = await prisma.adminUser.count({ where: { role: "OWNER" } });
      if (owners <= 1) return NextResponse.json({ error: "Має лишитися хоча б один власник" }, { status: 400 });
    }
    data.role = role;
  }

  const updated = await prisma.adminUser.update({ where: { id: userId }, data });

  // A password change signs the account out everywhere. Otherwise changing it
  // does nothing about whoever prompted the change — they are still holding a
  // working session, which is the one situation a password change exists for.
  // A role change needs no revocation: the role is read from the row on every
  // request, so a demotion already applies immediately.
  if (data.passwordHash || body.resetTwoFactor === true) await revokeAllSessions(prisma, userId);

  return NextResponse.json({
    user: {
      id: updated.id,
      username: updated.username,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
      twoFactor: updated.totpSecret !== null,
    },
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (userId === session.uid) return NextResponse.json({ error: "Не можна видалити власний обліковий запис" }, { status: 400 });

  const target = await prisma.adminUser.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (target.role === "OWNER") {
    const owners = await prisma.adminUser.count({ where: { role: "OWNER" } });
    if (owners <= 1) return NextResponse.json({ error: "Має лишитися хоча б один власник" }, { status: 400 });
  }

  // Sessions cascade with the user, so a deleted account's sessions cease to
  // resolve on the next request rather than lingering until they expire.
  await prisma.adminUser.delete({ where: { id: userId } });
  return NextResponse.json({ ok: true });
}
