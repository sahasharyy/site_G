import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-guard";
import { hashPassword, type AdminRole } from "@/lib/admin-auth";

export async function GET() {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const rows = await prisma.adminUser.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json({
    users: rows.map((u) => ({ id: u.id, username: u.username, role: u.role, createdAt: u.createdAt.toISOString() })),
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
    return NextResponse.json({ error: "Username must be 3–32 chars (a–z, 0–9, . _ -)" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
  }
  if (await prisma.adminUser.findUnique({ where: { username } })) {
    return NextResponse.json({ error: `User "${username}" already exists` }, { status: 409 });
  }

  const created = await prisma.adminUser.create({
    data: { username, passwordHash: hashPassword(password), role },
  });
  return NextResponse.json({ user: { id: created.id, username: created.username, role: created.role, createdAt: created.createdAt.toISOString() } });
}
