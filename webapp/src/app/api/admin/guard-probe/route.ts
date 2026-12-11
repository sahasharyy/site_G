import { NextResponse } from "next/server";

/**
 * A route with **no guard of its own**, on purpose.
 *
 * CLAUDE.md requires that a new route under `/api/admin` be protected by
 * default — "Новий маршрут має бути захищений за замовчуванням" — and the only
 * honest way to check that is to have a route that does nothing to protect
 * itself and confirm it is still unreachable. If someone moves the guard back
 * into the individual routes, this one will start answering and the test that
 * calls it will fail.
 *
 * It returns nothing sensitive, so it is not itself a risk if the guard ever
 * does fail; the failing test is the point.
 */
export async function GET() {
  return NextResponse.json({ reached: true });
}
