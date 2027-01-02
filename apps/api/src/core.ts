import { PrismaClient, Prisma } from "@prisma/client";
import { JwtService } from "@nestjs/jwt";
import {
  UnauthorizedException,
  ServiceUnavailableException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { hashSync } from "bcryptjs";
import { z } from "zod";

export const db = new PrismaClient();
export const person = { id: true, name: true };
export const profile = { ...person, username: true, role: true, locked: true };
export type Account = Prisma.UserGetPayload<{ select: typeof profile }>;
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32)
  throw Error("JWT_SECRET requires 32 characters");
export const jwt = new JwtService({ secret, signOptions: { expiresIn: "7d" } });
export async function authenticate(token: string) {
  let claims: { sub: string; v: number; exp: number };
  try {
    claims = jwt.verify(token);
    if (
      typeof claims.sub !== "string" ||
      !Number.isInteger(claims.v) ||
      !Number.isFinite(claims.exp)
    )
      throw new UnauthorizedException();
  } catch {
    throw new UnauthorizedException();
  }
  // A transient database outage must never invalidate a valid session.
  const user = await db.user
    .findUnique({
      where: { id: claims.sub, sessionVersion: claims.v, locked: false },
      select: profile,
    })
    .catch(() => {
      throw new ServiceUnavailableException(
        "Chưa kết nối được dữ liệu. Vui lòng thử lại.",
      );
    });
  if (!user) throw new UnauthorizedException();
  return { user, exp: claims.exp };
}
export const password = z
  .string()
  .min(8)
  .max(72)
  .refine((s) => Buffer.byteLength(s) <= 72);
export const label = z.string().trim().min(1).max(150);
export const money = z.number().int().min(0).max(999999999);
export const qty = z
  .number()
  .positive()
  .max(999999)
  .refine((n) => new Prisma.Decimal(n).decimalPlaces() <= 3);
export function check(ok: unknown): asserts ok {
  if (!ok)
    throw new BadRequestException("Dữ liệu hoặc trạng thái không hợp lệ");
}
export async function transaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let i = 0; ; i++) {
    try {
      return await db.$transaction(fn, { isolationLevel: "Serializable" });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2034" && i < 4) continue;
        if (["P2034", "P2002", "P2003"].includes(e.code))
          throw new ConflictException();
        if (e.code === "P2025") throw new BadRequestException();
      }
      throw e;
    }
  }
}
export async function initialize() {
  await db.appSetting.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {},
  });
  if (!(await db.user.findUnique({ where: { username: "admin" } }))) {
    const passwordHash = hashSync(
      password.parse(process.env.ADMIN_PASSWORD),
      12,
    );
    await db.user.upsert({
      where: { username: "admin" },
      update: {},
      create: {
        username: "admin",
        role: "ADMIN",
        name: "Quản trị",
        passwordHash,
      },
    });
  }
}
export function today() {
  return new Date(
    new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10),
  );
}
export function available(row: Prisma.DailyInventoryGetPayload<{}>) {
  return row.received
    .minus(row.reserved)
    .minus(row.sold)
    .minus(row.discarded)
    .minus(row.transferredOut);
}
