import {
  Controller,
  Get,
  Delete,
  Post,
  Patch,
  Req,
  Param,
  Query,
  Body,
  UnauthorizedException,
  BadRequestException,
  HttpException,
} from "@nestjs/common";
import { compare, hash } from "bcryptjs";
import { z } from "zod";
import {
  Account,
  db,
  profile,
  person,
  jwt,
  password,
  label,
  check,
  money,
  qty,
  available,
  today,
  transaction,
} from "./core";
import { Alerts } from "./push";
import { Live, send } from "./live";
const username = z.string().regex(/^[a-z0-9_.-]{2,40}$/);
const list = z
  .array(label)
  .max(100)
  .refine((a) => new Set(a).size === a.length);
const settings = z
  .strictObject({
    shopName: label,
    shopAddress: z.string().trim().min(1).max(500).nullable(),
    logo: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .nullable(),
    themeColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    fontSizeScale: z.number().min(0.8).max(2),
    categories: list,
    units: list,
    showCost: z.boolean(),
    bankId: z
      .string()
      .regex(/^[A-Za-z0-9]{2,20}$/)
      .nullable(),
    accountNo: z
      .string()
      .regex(/^[0-9]{6,19}$/)
      .nullable(),
    accountName: label.nullable(),
    lowStockThreshold: z.union([qty, z.literal(0)]),
    quickNotes: list,
    fields: z.array(z.enum(["name", "phone", "address", "notes"])),
  })
  .partial();
const attempts = new Map<string, { count: number; end: number }>();
function limitAttempts(key: string) {
  for (const [name, entry] of attempts)
    if (entry.end < Date.now()) attempts.delete(name);
  const entry = attempts.get(key) ?? { count: 0, end: Date.now() + 60000 };
  attempts.set(key, entry);
  if (++entry.count > 10) throw new HttpException("Thử lại sau", 429);
}
@Controller()
export class Api {
  constructor(
    private live: Live,
    private alerts: Alerts,
  ) {}
  @Post("auth/login") async login(@Body() input: unknown) {
    const credentials = z.object({ username, password }).parse(input);
    const key = credentials.username;
    limitAttempts(key);
    const user = await db.user.findUnique({
      where: { username: key },
      select: { ...profile, passwordHash: true, sessionVersion: true },
    });
    if (
      !user ||
      user.locked ||
      !(await compare(credentials.password, user.passwordHash))
    )
      throw new UnauthorizedException();
    attempts.delete(key);
    const { passwordHash, sessionVersion, ...account } = user;
    return {
      user: account,
      token: jwt.sign({ sub: user.id, v: sessionVersion }),
    };
  }
  @Get("auth/me") me(@Req() req: { user: Account }) {
    return req.user;
  }
  @Get("settings") settings() {
    return db.appSetting.findUniqueOrThrow({ where: { id: 1 } });
  }
  @Patch("admin/settings") async update(@Body() body: unknown) {
    const data = settings.parse(body);
    if ("bankId" in data || "accountNo" in data || "accountName" in data) {
      const values = [data.bankId, data.accountNo, data.accountName];
      check(values.every((v) => v === null) || values.every((v) => !!v));
    }
    const saved = await db.appSetting.update({ where: { id: 1 }, data });
    this.live.server.emit("settings:changed", saved);
    return saved;
  }
  @Get("admin/users") users() {
    return db.user.findMany({ where: { deletedAt: null }, select: profile });
  }
  @Post("admin/users") async add(@Body() input: unknown) {
    const data = z
      .strictObject({ username, password, name: label })
      .parse(input);
    const passwordHash = await hash(data.password, 12);
    return transaction(async (tx) => {
      check(
        (await tx.user.count({ where: { role: "USER", deletedAt: null } })) < 5,
      );
      return tx.user.create({
        data: { username: data.username, name: data.name, passwordHash },
        select: profile,
      });
    });
  }
  @Patch("admin/users/:id") async updateUser(
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { password: plain, ...values } = z
      .strictObject({
        username: username.optional(),
        name: label.optional(),
        password: password.optional(),
        locked: z.boolean().optional(),
      })
      .parse(body);
    const passwordHash = plain ? await hash(plain, 12) : undefined;
    const user = await db.user.update({
      where: { id, role: "USER", deletedAt: null },
      data: { ...values, passwordHash, sessionVersion: { increment: 1 } },
      select: profile,
    });
    if (values.locked || plain)
      await db.pushSubscription.deleteMany({ where: { userId: id } });
    this.live.server.in(id).disconnectSockets(true);
    return user;
  }
  @Delete("admin/users/:id") async removeUser(@Param("id") id: string) {
    // Preserve foreign keys on orders, messages and cash settlements.
    await transaction(async (tx) => {
      await tx.user.update({
        where: { id, role: "USER", deletedAt: null },
        data: {
          deletedAt: new Date(),
          locked: true,
          passwordHash: "",
          username: "deleted:" + id,
          sessionVersion: { increment: 1 },
        },
      });
      await tx.pushSubscription.deleteMany({ where: { userId: id } });
    });
    this.live.server.in(id).disconnectSockets(true);
    return { id };
  }

  @Patch("auth/me") async changeName(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const { name } = z.strictObject({ name: label }).parse(input);
    return db.user.update({
      where: { id: req.user.id, role: "USER", locked: false, deletedAt: null },
      data: { name },
      select: profile,
    });
  }

  @Patch("auth/password") async changeOwnPassword(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const data = z
      .strictObject({
        currentPassword: password,
        newPassword: password,
        confirmPassword: password,
      })
      .parse(input);
    if (data.newPassword !== data.confirmPassword)
      throw new BadRequestException("Mật khẩu xác nhận không khớp");
    if (data.currentPassword === data.newPassword)
      throw new BadRequestException("Mật khẩu mới phải khác mật khẩu hiện tại");
    const attemptKey = "password:" + req.user.id;
    limitAttempts(attemptKey);
    const current = await db.user.findUniqueOrThrow({
      where: { id: req.user.id, locked: false, deletedAt: null },
      select: { passwordHash: true, sessionVersion: true },
    });
    if (!(await compare(data.currentPassword, current.passwordHash)))
      throw new BadRequestException("Mật khẩu hiện tại không đúng");
    const passwordHash = await hash(data.newPassword, 12);
    await transaction(async (tx) => {
      await tx.user.update({
        where: {
          id: req.user.id,
          locked: false,
          sessionVersion: current.sessionVersion,
        },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
      await tx.pushSubscription.deleteMany({ where: { userId: req.user.id } });
    });
    attempts.delete(attemptKey);
    this.live.server.in(req.user.id).disconnectSockets(true);
    return { changed: true };
  }
  @Get("admin/logs") logs(@Query("orderId") orderId?: string) {
    return db.auditLog.findMany({
      where: { orderId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { actor: { select: person } },
    });
  }
  @Get("products") products() {
    return db.product.findMany({ orderBy: { name: "asc" } });
  }
  @Post("products") async product(@Body() input: unknown) {
    const data = z
      .strictObject({ name: label, category: label, unit: label })
      .parse(input);
    const config = await this.settings();
    check(
      config.categories.includes(data.category) &&
        config.units.includes(data.unit),
    );
    const product = await db.product.create({ data });
    this.live.server.emit("products:changed");
    return product;
  }
  @Get("inventory") async inventory(@Query("day") date?: string) {
    const day = date ? new Date(z.iso.date().parse(date)) : today();
    const [config, rows] = await Promise.all([
      this.settings(),
      db.dailyInventory.findMany({
        where: { day },
        include: { product: true },
      }),
    ]);
    return rows.map((row) => ({
      ...row,
      cost: config.showCost ? row.cost : undefined,
      available: available(row),
    }));
  }
  @Post("inventory") async receive(@Body() input: unknown) {
    const { productId, quantity, cost, price } = z
      .strictObject({
        productId: label,
        quantity: qty,
        cost: money,
        price: money,
      })
      .parse(input);
    const day = today();
    const row = await transaction(async (tx) => {
      await tx.product.findUniqueOrThrow({
        where: { id: productId, active: true },
      });
      return tx.dailyInventory.upsert({
        where: { day_productId: { day, productId } },
        create: { day, productId, received: quantity, cost, price },
        update: { received: { increment: quantity }, cost, price },
      });
    });
    this.live.server.emit("inventory:changed");
    if (row.received.equals(quantity))
      void this.alerts
        .low([{ inventoryId: row.id }])
        .catch(() => console.warn("Stock alert failed"));
    return { id: row.id, available: available(row) };
  }
  @Get("messages") history(
    @Query("orderId") orderId?: string,
    @Query("before") before?: string,
  ) {
    return db.message.findMany({
      where: {
        orderId,
        createdAt: before
          ? { lt: new Date(z.iso.datetime().parse(before)) }
          : undefined,
      },
      include: { sender: { select: person } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }
  @Post("messages") async message(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const message = await send(req.user, input);
    this.live.broadcast(message);
    return message;
  }
}
