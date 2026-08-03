import { NextResponse } from "next/server";
import { placeOrder, OrderError, type PlaceOrderInput } from "@/lib/orders";
import { toOrderDTO } from "@/lib/serialize";

export async function POST(request: Request) {
  let body: PlaceOrderInput;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  try {
    const order = await placeOrder(body);
    return NextResponse.json({ order: toOrderDTO(order) });
  } catch (err) {
    if (err instanceof OrderError) {
      return NextResponse.json({ error: err.code, details: err.details }, { status: 400 });
    }
    console.error(err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
