import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  Query,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  available,
  check,
  db,
  label,
  money,
  person,
  qty,
  today,
  transaction,
  Account,
} from "./core";
import { Alerts } from "./push";
import { attach } from "./photos";
import { contact } from "./customers";
import { Live } from "./live";

async function linkCustomer(
  tx: Prisma.TransactionClient,
  customer: {
    name?: string | null;
    phone?: string | null;
    address?: string | null;
  },
) {
  const { name, phone, address } = customer;
  if (!phone) return null;
  const parsed = contact.shape.phone.safeParse(phone);
  if (!parsed.success) return null;
  const saved = await tx.customer.upsert({
    where: { phone: parsed.data },
    create: { phone: parsed.data, name, address },
    update: { name: name || undefined, address: address || undefined },
  });
  return saved.id;
}
const line = z.strictObject({
  inventoryId: label,
  quantity: qty,
  price: money.optional(),
});
const attachments = z
  .array(label)
  .max(12)
  .refine((ids) => new Set(ids).size === ids.length);
const form = z.strictObject({
  name: label.nullish(),
  phone: label.nullish(),
  photoIds: attachments.optional(),
  address: z.string().trim().min(1).max(500).nullish(),
  mapPin: z
    .url({
      protocol: /^https$/,
      hostname:
        /^(maps\.app\.goo\.gl|maps\.google\.com|(www\.)?google\.com(\.vn)?)$/,
    })
    .max(2048)
    .refine((value) => {
      const url = new URL(value);
      return (
        !url.username &&
        !url.password &&
        !url.port &&
        (url.hostname === "maps.app.goo.gl" ||
          url.hostname === "maps.google.com" ||
          url.pathname.startsWith("/maps/"))
      );
    })
    .nullish(),
  notes: z.array(label).max(30).optional(),
  items: z.array(line).min(1).max(60),
});
const command = z.discriminatedUnion("action", [
  form.extend({ action: z.literal("edit"), updatedAt: z.iso.datetime() }),
  z.strictObject({ action: z.literal("claim") }),
  z.strictObject({
    action: z.literal("complete"),
    payment: z.enum(["CASH", "TRANSFER"]),
  }),
  z.strictObject({ action: z.literal("cancel"), restocked: z.boolean() }),
  z.strictObject({ action: z.literal("delete"), restocked: z.boolean() }),
]);
export const include = {
  creator: { select: person },
  driver: { select: person },
  items: { include: { inventory: { select: { product: true } } } },
};
type Sale = Prisma.OrderGetPayload<{ include: typeof include }>;
function amount(order: Sale, key: "price" | "cost") {
  return order.items.reduce(
    (sum, item) => sum + item.quantity.mul(item[key]).round().toNumber(),
    0,
  );
}
export function view(order: Sale) {
  return {
    ...order,
    total: amount(order, "price"),
    items: order.items.map(({ cost, ...item }) => ({
      ...item,
      subtotal: item.quantity.mul(item.price).round().toNumber(),
    })),
  };
}
async function reserve(
  tx: Prisma.TransactionClient,
  items: z.infer<typeof form>["items"],
  old?: Sale,
) {
  check(new Set(items.map((i) => i.inventoryId)).size === items.length);
  return Promise.all(
    items.map(async ({ inventoryId, quantity, price }) => {
      const stock = await tx.dailyInventory.update({
        where: { id: inventoryId },
        data: { reserved: { increment: quantity } },
      });
      const previous = old?.items.find((i) => i.inventoryId === inventoryId);
      check((previous || +stock.day === +today()) && available(stock).gte(0));
      return {
        inventoryId,
        quantity,
        price: price ?? previous?.price ?? stock.price,
        cost: previous?.cost ?? stock.cost,
      };
    }),
  );
}
@Controller()
export class Orders {
  constructor(
    private live: Live,
    private alerts: Alerts,
  ) {}
  @Get("orders") async list(@Query("day") day?: string) {
    const start = new Date(
      +z.iso
        .date()
        .transform((s) => new Date(s))
        .parse(day ?? today().toISOString().slice(0, 10)) - 25200000,
    );
    return (
      await db.order.findMany({
        where: {
          deletedAt: null,
          OR: [
            { createdAt: { gte: start, lt: new Date(+start + 86400000) } },
            ...(!day
              ? [
                  { status: "PENDING" as const },
                  { status: "DELIVERING" as const },
                ]
              : []),
          ],
        },
        include,
        orderBy: { createdAt: "desc" },
      })
    ).map(view);
  }
  @Get("orders/trash") async trash() {
    return (
      await db.order.findMany({
        where: { deletedAt: { not: null } },
        include,
        orderBy: { deletedAt: "desc" },
        take: 100,
      })
    ).map(view);
  }
  @Get("orders/:id") async detail(@Param("id") id: string) {
    return view(
      await db.order.findUniqueOrThrow({
        where: { id, deletedAt: null },
        include,
      }),
    );
  }
  @Post("orders") async create(
    @Body() body: unknown,
    @Req() req: { user: Account },
  ) {
    const {
      requestId,
      items,
      notes = [],
      photoIds = [],
      ...customer
    } = form.extend({ requestId: label }).parse(body);
    const creatorId = req.user.id;
    const created = await transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { requestId },
        include,
      });
      if (existing) {
        check(existing.creatorId === creatorId && !existing.deletedAt);
        return { order: existing, fresh: false };
      }
      await attach(tx, creatorId, photoIds);
      const customerId = await linkCustomer(tx, customer);
      const order = await tx.order.create({
        data: {
          requestId,
          creatorId,
          customerId,
          photoIds,
          notes,
          ...customer,
          items: { create: await reserve(tx, items) },
        },
        include,
      });
      await tx.auditLog.create({
        data: {
          actorId: creatorId,
          orderId: order.id,
          action: "create",
          after: JSON.parse(JSON.stringify(order)),
        },
      });
      return { order, fresh: true };
    });
    const result = created.order;
    if (created.fresh) {
      this.live.orders(result.id);
      this.alerts.notify(
        "order",
        "Có đơn mới chờ giao",
        "Đơn " + result.id,
        creatorId,
      );
      if (result.customerId)
        this.live.server.emit("customers:changed", result.customerId);
      void this.alerts
        .low(result.items)
        .catch(() => console.warn("Stock alert failed"));
    }
    return view(result);
  }
  @Post("orders/:id/photos") async photos(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() req: { user: Account },
  ) {
    const { photoIds } = z
      .strictObject({ photoIds: attachments.min(1) })
      .parse(body);
    const actorId = req.user.id;
    const saved = await transaction(async (tx) => {
      const before = await tx.order.findUniqueOrThrow({
        where: { id, deletedAt: null },
      });
      check(
        before.status !== "CANCELLED" &&
          before.photoIds.length + photoIds.length <= 12,
      );
      await attach(tx, actorId, photoIds);
      const after = await tx.order.update({
        where: { id },
        data: { photoIds: { push: photoIds } },
        select: { id: true, photoIds: true, updatedAt: true },
      });
      await tx.auditLog.create({
        data: {
          orderId: id,
          actorId,
          action: "photos",
          before: { photoIds: before.photoIds },
          after,
        },
      });
      return after;
    });
    this.live.server.emit("orders:changed", id);
    return saved;
  }
  @Delete("orders/:id") remove(
    @Param("id") id: string,
    @Body() body: object,
    @Req() req: { user: Account },
  ) {
    return this.change(id, { ...body, action: "delete" }, req);
  }
  @Patch("orders/:id") async change(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() req: { user: Account },
  ) {
    const input = command.parse(body);
    const actorId = req.user.id;
    const result = await transaction(async (tx) => {
      const before = await tx.order.findUniqueOrThrow({
        where: { id, deletedAt: null },
        include,
      });
      const pending = before.status === "PENDING";
      const delivering = before.status === "DELIVERING";
      const data: Prisma.OrderUncheckedUpdateInput = {
        updatedAt: new Date(Math.max(Date.now(), +before.updatedAt + 1)),
      };
      if (input.action === "claim") {
        check(pending);
        data.driverId = actorId;
        data.status = "DELIVERING";
      } else if (input.action === "delete" && before.status === "CANCELLED") {
        data.deletedAt = new Date();
      } else {
        check(pending || delivering);
        for (const item of before.items) {
          const quantity = item.quantity;
          await tx.dailyInventory.update({
            where: { id: item.inventoryId },
            data: {
              reserved: { decrement: quantity },
              sold:
                input.action === "complete"
                  ? { increment: quantity }
                  : undefined,
              discarded:
                "restocked" in input && !input.restocked
                  ? { increment: quantity }
                  : undefined,
            },
          });
        }
        if (input.action === "edit") {
          const { items, updatedAt, action, ...customer } = input;
          check(updatedAt === before.updatedAt.toISOString());
          if (customer.photoIds)
            await attach(
              tx,
              actorId,
              customer.photoIds.filter((id) => !before.photoIds.includes(id)),
            );
          if (customer.phone !== undefined)
            data.customerId = await linkCustomer(tx, {
              ...before,
              ...customer,
            });
          const lines = await reserve(tx, items, before);
          await tx.orderItem.deleteMany({ where: { orderId: id } });
          Object.assign(data, customer, { items: { create: lines } });
        } else if (input.action === "complete") {
          check(delivering && before.driverId === actorId);
          Object.assign(data, {
            status: "COMPLETED",
            payment: input.payment,
            completedAt: new Date(),
          });
        } else {
          data.status = "CANCELLED";
          data.restocked = input.restocked;
          if (input.action === "delete") data.deletedAt = new Date();
        }
      }
      const after = await tx.order.update({ where: { id }, data, include });
      const log = await tx.auditLog.create({
        data: {
          actorId,
          orderId: id,
          action: input.action,
          before: JSON.parse(JSON.stringify(before)),
          after: JSON.parse(JSON.stringify(after)),
        },
      });
      const changes =
        input.action === "edit"
          ? after.items.map((i) => ({
              inventoryId: i.inventoryId,
              quantity: i.quantity.minus(
                before.items.find((line) => line.inventoryId === i.inventoryId)
                  ?.quantity ?? 0,
              ),
            }))
          : [];
      return { after, log, changes };
    });
    this.live.orders(id);
    if (input.action === "edit") {
      this.live.server.emit("customers:changed", result.after.customerId);
      void this.alerts
        .low(result.changes)
        .catch(() => console.warn("Stock alert failed"));
    }
    return {
      ...view(result.after),
      ...(["cancel", "complete", "delete"].includes(input.action)
        ? {
            undoId: result.log.id,
            undoUntil: new Date(+result.log.createdAt + 8000),
          }
        : {}),
    };
  }
  @Get("reports") async reports(@Query("period") period = "today") {
    const range = z.enum(["today", "yesterday", "week", "month"]).parse(period);
    const start = today();
    if (range === "week")
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    if (range === "month") start.setUTCDate(1);
    const end = +today() - 25200000 + (range === "yesterday" ? 0 : 86400000);
    const dates = {
      gte: new Date(+start - 25200000 - (range === "yesterday" ? 86400000 : 0)),
      lt: new Date(end),
    };
    const orders = await db.order.findMany({
      where: {
        deletedAt: null,
        status: { not: "CANCELLED" },
        OR: [{ createdAt: dates }, { completedAt: dates }],
      },
      include,
    });
    const cashByDriver = new Map<
      string,
      {
        id: string;
        name: string;
        cash: number;
        transfer: number;
        pendingCash: number;
        pendingTransfer: number;
      }
    >();
    let total = 0,
      cash = 0,
      transfer = 0,
      grossProfit = 0;
    for (const order of orders) {
      const value = amount(order, "price");
      if (order.createdAt >= dates.gte && order.createdAt < dates.lt)
        total += value;
      if (
        !order.completedAt ||
        order.completedAt < dates.gte ||
        order.completedAt >= dates.lt ||
        !order.driver
      )
        continue;
      grossProfit += value - amount(order, "cost");
      const driver = cashByDriver.get(order.driver.id) ?? {
        ...order.driver,
        cash: 0,
        transfer: 0,
        pendingCash: 0,
        pendingTransfer: 0,
      };
      if (order.payment === "TRANSFER") {
        transfer += value;
        driver.transfer += value;
        if (!order.settlementId) driver.pendingTransfer += value;
      } else {
        cash += value;
        driver.cash += value;
        if (!order.settlementId) driver.pendingCash += value;
      }
      cashByDriver.set(driver.id, driver);
    }
    return {
      total,
      cash,
      transfer,
      collected: cash + transfer,
      grossProfit,
      drivers: [...cashByDriver.values()],
    };
  }
}
