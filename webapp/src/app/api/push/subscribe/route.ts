import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

export async function POST(req: NextRequest) {
  const body = schema.parse(await req.json());
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    update: { p256dh: body.keys.p256dh, auth: body.keys.auth },
    create: { endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth },
  });
  return NextResponse.json({ id: sub.id }, { status: 201 });
}

const deleteSchema = z.object({ endpoint: z.string().url() });

export async function DELETE(req: NextRequest) {
  const body = deleteSchema.parse(await req.json());
  await prisma.pushSubscription.delete({ where: { endpoint: body.endpoint } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
