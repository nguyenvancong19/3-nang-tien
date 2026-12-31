import { Controller, Get, Post, Body, Param, Query, Req } from "@nestjs/common";
import { LossReason, Prisma } from "@prisma/client";
import { z } from "zod";
import {
  db,
  transaction,
  available,
  today,
  qty,
  check,
  label,
  money,
  person,
  Account,
} from "./core";
import { Live } from "./live";
import { Alerts } from "./push";

const dayValue = z.iso.date().transform((d) => new Date(d));
function stock(row: Prisma.DailyInventoryGetPayload<{}>) {
  const { cost, ...data } = row;
  return { ...data, available: available(row) };
}
@Controller()
export class Operations {
  constructor(
    private live: Live,
    private alerts: Alerts,
  ) {}
  @Get("inventory/shrinkages") history(@Query("day") day?: string) {
    return db.inventoryShrinkage.findMany({
      where: { inventory: { day: day ? dayValue.parse(day) : today() } },
      include: {
        actor: { select: person },
        inventory: { select: { product: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }
  @Post("inventory/:id/shrinkage") async loss(
    @Param("id") inventoryId: string,
    @Req() req: { user: Account },
    @Body() body: unknown,
  ) {
    const input = z
      .strictObject({
        reason: z.enum(LossReason),
        quantity: qty,
        note: label.nullish(),
      })
      .parse(body);
    const result = await transaction(async (tx) => {
      const row = await tx.dailyInventory.update({
        where: { id: inventoryId, day: today() },
        data: { discarded: { increment: input.quantity } },
      });
      check(available(row).gte(0));
      const entry = await tx.inventoryShrinkage.create({
        data: { inventoryId, actorId: req.user.id, ...input },
      });
      return { entry, available: available(row) };
    });
    this.live.server.emit("inventory:changed");
    this.alerts
      .low([{ inventoryId, quantity: input.quantity }])
      .catch(() => console.warn("Stock alert failed"));
    return result;
  }
  @Get("inventory/transfers") async transfers(@Query("day") day?: string) {
    return db.inventoryTransfer.findMany({
      where: { destination: { day: day ? dayValue.parse(day) : today() } },
      include: {
        actor: { select: person },
        source: { select: { day: true, product: true } },
      },
    });
  }
  @Post("inventory/transfers") async transfer(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const { items } = z
      .strictObject({
        items: z
          .array(
            z.strictObject({ sourceId: label, quantity: qty, price: money }),
          )
          .min(1)
          .max(100),
      })
      .parse(input);
    check(new Set(items.map((i) => i.sourceId)).size === items.length);
    const day = today();
    const result = await transaction(async (tx) => {
      const rows = [];
      const added: string[] = [];
      for (const { sourceId, quantity, price } of items) {
        const source = await tx.dailyInventory.update({
          where: { id: sourceId, day: new Date(+day - 86400000) },
          data: { transferredOut: { increment: quantity } },
        });
        check(available(source).gte(0));
        const { productId, cost } = source;
        const key = { day_productId: { day, productId } };
        const old = await tx.dailyInventory.findUnique({ where: key });
        const weighted = old
          ? old.cost
              .mul(old.received)
              .plus(cost.mul(quantity))
              .div(old.received.plus(quantity))
              .round()
          : cost;
        const destination = await tx.dailyInventory.upsert({
          where: key,
          create: { day, productId, cost, price, received: quantity },
          update: { received: { increment: quantity }, cost: weighted, price },
        });
        await tx.inventoryTransfer.create({
          data: {
            sourceId,
            destinationId: destination.id,
            quantity,
            price,
            actorId: req.user.id,
          },
        });
        if (!old) added.push(destination.id);
        rows.push(stock(destination));
      }
      return { rows, added };
    });
    this.live.server.emit("inventory:changed");
    void this.alerts
      .low(result.added.map((inventoryId) => ({ inventoryId })))
      .catch(() => console.warn("Stock alert failed"));
    return result.rows;
  }
  @Get("settlements") async list(@Query("day") date?: string) {
    const day = date ? dayValue.parse(date) : today();
    const completedAt = {
      gte: new Date(+day - 25200000),
      lt: new Date(+day + 86400000 - 25200000),
    };
    const [orders, history] = await db.$transaction(
      [
        db.order.findMany({
          where: {
            status: "COMPLETED",
            deletedAt: null,
            settlementId: null,
            completedAt,
          },
          include: { driver: { select: person }, items: true },
        }),
        db.cashSettlement.findMany({
          where: { day },
          include: {
            driver: { select: person },
            actor: { select: person },
            orders: { select: { id: true } },
          },
          orderBy: { settledAt: "desc" },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    const pending = new Map<
      string,
      {
        driver: { id: string; name: string };
        cash: number;
        transfer: number;
        orderIds: string[];
      }
    >();
    for (const o of orders) {
      if (!o.driver) continue;
      const group = pending.get(o.driver.id) ?? {
        driver: o.driver,
        cash: 0,
        transfer: 0,
        orderIds: [] as string[],
      };
      group.orderIds.push(o.id);
      group[o.payment === "CASH" ? "cash" : "transfer"] += o.items.reduce(
        (sum, i) => sum + i.quantity.mul(i.price).round().toNumber(),
        0,
      );
      pending.set(o.driver.id, group);
    }
    return { day, pending: [...pending.values()], history };
  }
  @Post("settlements") async settle(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const { driverId, orderIds, day } = z
      .strictObject({
        driverId: label,
        day: dayValue,
        orderIds: z.array(label).min(1).max(2000),
      })
      .parse(input);
    const result = await transaction(async (tx) => {
      const orders = await tx.order.findMany({
        where: {
          id: { in: orderIds },
          driverId,
          deletedAt: null,
          settlementId: null,
          status: "COMPLETED",
          completedAt: {
            gte: new Date(+day - 25200000),
            lt: new Date(+day + 61200000),
          },
        },
        include: { items: true },
      });
      check(orders.length === orderIds.length);
      let cash = 0,
        transfer = 0;
      for (const order of orders) {
        const value = order.items.reduce(
          (sum, i) => sum + i.quantity.mul(i.price).round().toNumber(),
          0,
        );
        if (order.payment === "CASH") cash += value;
        else transfer += value;
      }
      const saved = await tx.cashSettlement.create({
        data: { day, driverId, cash, transfer, settledBy: req.user.id },
      });
      const updated = await tx.order.updateMany({
        where: { id: { in: orderIds }, settlementId: null },
        data: { settlementId: saved.id },
      });
      check(updated.count === orders.length);
      return saved;
    });
    this.live.server.emit("settlements:changed");
    this.live.server.emit("reports:changed");
    return result;
  }
}
