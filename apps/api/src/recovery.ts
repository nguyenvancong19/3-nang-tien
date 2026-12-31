import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  ConflictException,
} from "@nestjs/common";
import { z } from "zod";
import { db, transaction, check, available, Account, label } from "./core";
import { include, view } from "./orders";
import { Live } from "./live";
import { Alerts } from "./push";

const snapshot = z.object({
  status: z.enum(["PENDING", "DELIVERING", "CANCELLED"]),
  restocked: z.boolean().nullable(),
  deletedAt: z.null(),
});
@Controller("orders/:id")
export class Recovery {
  constructor(
    private live: Live,
    private alerts: Alerts,
  ) {}
  @Post("undo") undo(
    @Param("id") id: string,
    @Req() req: { user: Account },
    @Body() body: unknown,
  ) {
    return this.recover(
      id,
      req.user,
      z.strictObject({ undoId: label }).parse(body).undoId,
    );
  }
  @Post("restore") restore(
    @Param("id") id: string,
    @Req() req: { user: Account },
  ) {
    return this.recover(id, req.user);
  }
  private async recover(id: string, user: Account, undoId?: string) {
    const result = await transaction(async (tx) => {
      const current = await tx.order.findUniqueOrThrow({
        where: { id, settlementId: null },
        include,
      });
      const log = await tx.auditLog.findFirstOrThrow({
        where: { orderId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (undoId) {
        if (
          log.id !== undoId ||
          log.actorId !== user.id ||
          !["delete", "cancel", "complete"].includes(log.action) ||
          Date.now() - log.createdAt.getTime() > 8000
        )
          throw new ConflictException("Đã hết hạn hoặc đơn đã thay đổi");
      } else check(current.deletedAt && log.action === "delete");
      const before = snapshot.parse(log.before);
      const after = z
        .object({ updatedAt: z.string(), status: z.string() })
        .parse(log.after);
      check(
        after.updatedAt === current.updatedAt.toISOString() &&
          after.status === current.status,
      );
      if (before.status !== "CANCELLED") {
        check(current.status === "CANCELLED" || current.status === "COMPLETED");
        for (const item of current.items) {
          const quantity = item.quantity;
          const row = await tx.dailyInventory.update({
            where: { id: item.inventoryId },
            data: {
              reserved: { increment: quantity },
              sold:
                current.status === "COMPLETED"
                  ? { decrement: quantity }
                  : undefined,
              discarded:
                current.status === "CANCELLED" && !current.restocked
                  ? { decrement: quantity }
                  : undefined,
            },
          });
          if (available(row).lt(0) || row.sold.lt(0) || row.discarded.lt(0))
            throw new ConflictException("Kho không đủ để khôi phục đơn");
        }
      }
      const saved = await tx.order.update({
        where: { id },
        data: { ...before, completedAt: null, payment: null },
        include,
      });
      await tx.auditLog.create({
        data: {
          orderId: id,
          actorId: user.id,
          action: undoId ? "undo" : "restore",
          before: JSON.parse(JSON.stringify(current)),
          after: JSON.parse(JSON.stringify(saved)),
        },
      });
      return saved;
    });
    this.live.orders(id);
    if (result.restocked === null && result.status !== "CANCELLED")
      void this.alerts
        .low(result.items)
        .catch(() => console.warn("Stock alert failed"));
    return view(result);
  }
  @Get("bill") async bill(@Param("id") id: string) {
    const [config, order] = await Promise.all([
      db.appSetting.findUniqueOrThrow({ where: { id: 1 } }),
      db.order.findUniqueOrThrow({ where: { id, deletedAt: null }, include }),
    ]);
    const { items, total } = view(order);
    const format = (value: number) => value.toLocaleString("vi-VN") + " đ";
    const lines = items.map(
      (i) =>
        i.inventory.product.name +
        " · " +
        i.quantity +
        " " +
        i.inventory.product.unit +
        " × " +
        format(i.price.toNumber()) +
        " = " +
        format(i.subtotal),
    );
    const bill = [
      config.shopName,
      "Đơn #" + id,
      ...lines,
      "Tổng: " + format(total),
    ].join("\n");
    const { bankId, accountNo, accountName } = config;
    let qrUrl: string | null = null;
    if (
      bankId &&
      accountNo &&
      accountName &&
      total > 0 &&
      total < 1e13 &&
      order.status !== "CANCELLED"
    ) {
      const query = new URLSearchParams({
        amount: String(total),
        addInfo: id,
        accountName,
      });
      qrUrl =
        "https://img.vietqr.io/image/" +
        bankId +
        "-" +
        accountNo +
        "-compact2.png?" +
        query;
    }
    return { bill, orderId: id, total, qrUrl };
  }
}
