import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { ADMIN_COOKIE, createSessionToken, hashPassword, verifyPassword } from "@/lib/admin-auth";

export async function POST(request: Request) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const username = String(body.username ?? "admin").trim() || "admin";
  const password = String(body.password ?? "");

  let user = await prisma.adminUser.findUnique({ where: { username } });

  // Bootstrap: if no admin accounts exist yet, the env ADMIN_PASSWORD creates
  // the initial OWNER on first successful login (covers DBs migrated but not seeded).
  if (!user) {
    const count = await prisma.adminUser.count();
    if (count === 0) {
      const envUser = process.env.ADMIN_USERNAME || "admin";
      const envPass = process.env.ADMIN_PASSWORD || "geberit-admin";
      if (username === envUser && password === envPass) {
        user = await prisma.adminUser.create({
          data: { username: envUser, passwordHash: hashPassword(envPass), role: "OWNER" },
        });
      }
    }
  }

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  }

  const store = await cookies();
  store.set(ADMIN_COOKIE, createSessionToken({ uid: user.id, role: user.role }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
  });
  return NextResponse.json({ ok: true, role: user.role });
}
