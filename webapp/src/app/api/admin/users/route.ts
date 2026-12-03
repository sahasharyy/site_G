import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-guard";
import { hashPassword, type AdminRole, MIN_PASSWORD_LENGTH } from "@/lib/admin-auth";

export async function GET() {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const rows = await prisma.adminUser.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json({
    // Whether two-factor is set up — never the secret itself.
    users: rows.map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      createdAt: u.createdAt.toISOString(),
      twoFactor: u.totpSecret !== null,
    })),
  });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  let body: { username?: unknown; password?: unknown; role?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role: AdminRole = body.role === "OWNER" ? "OWNER" : "EDITOR";

  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    return NextResponse.json({ error: "Ім'я користувача: 3–32 символи (a–z, 0–9, . _ -)" }, { status: 400 });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json({ error: `Пароль має містити щонайменше ${MIN_PASSWORD_LENGTH} символів` }, { status: 400 });
  }
  if (await prisma.adminUser.findUnique({ where: { username } })) {
    return NextResponse.json({ error: `Користувач "${username}" уже існує` }, { status: 409 });
  }

  const created = await prisma.adminUser.create({
    data: { username, passwordHash: hashPassword(password), role },
  });
  return NextResponse.json({
    user: { id: created.id, username: created.username, role: created.role, createdAt: created.createdAt.toISOString(), twoFactor: false },
  });
}
