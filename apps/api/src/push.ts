import {
  Controller,
  Get,
  Post,
  Delete,
  Req,
  Body,
  Injectable,
  ServiceUnavailableException,
  BadRequestException,
} from "@nestjs/common";
import { z } from "zod";
import * as push from "web-push";
import { Account, db, available, today } from "./core";

const endpoint = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((s) => {
    const url = new URL(s);
    return (
      url.pathname.length > 1 &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        url.hostname,
      )
    );
  });
const keys = z.strictObject({
  p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
@Injectable()
export class Alerts {
  readonly publicKey = process.env.VAPID_PUBLIC_KEY;
  constructor() {
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (this.publicKey && privateKey) {
      const subject = process.env.VAPID_SUBJECT || process.env.PUBLIC_ORIGIN;
      if (!subject || !/^(https:\/\/|mailto:)/.test(subject))
        throw Error("Set VAPID_SUBJECT to mailto: or HTTPS");
      push.setVapidDetails(subject, this.publicKey, privateKey);
      console.info("Web Push configured for family notifications");
    } else if (this.publicKey || privateKey) throw Error("Missing VAPID key");
  }
  notify(
    kind: "order" | "chat" | "stock",
    title: string,
    body: string,
    except?: string,
  ) {
    if (!this.publicKey) return;
    void this.deliver(
      JSON.stringify({ kind, title, body, url: "/?tab=" + kind }),
      except,
    ).catch(() => console.warn("Push subscription lookup failed"));
  }
  send = push.sendNotification;
  private async deliver(payload: string, except?: string) {
    const subscriptions = await db.pushSubscription.findMany({
      where: {
        user: { locked: false, role: "USER" },
        userId: except ? { not: except } : undefined,
      },
    });
    await Promise.all(
      subscriptions.map(async ({ id, endpoint, p256dh, auth, updatedAt }) => {
        try {
          await this.send({ endpoint, keys: { p256dh, auth } }, payload, {
            TTL: 300,
            timeout: 5000,
          });
        } catch (e) {
          if (
            e instanceof push.WebPushError &&
            [404, 410].includes(e.statusCode)
          )
            await db.pushSubscription.deleteMany({ where: { id, updatedAt } });
          else console.warn("Push delivery failed");
        }
      }),
    );
  }
  async low(
    changes: {
      inventoryId: string;
      quantity?: number | import("@prisma/client").Prisma.Decimal;
    }[],
  ) {
    if (!this.publicKey || !changes.length) return;
    const config = await db.appSetting.findUniqueOrThrow({ where: { id: 1 } });
    if (config.lowStockThreshold.isZero()) return;
    const deltas = new Map(changes.map((i) => [i.inventoryId, i.quantity]));
    const ids = [...deltas.keys()];
    const rows = await db.dailyInventory.findMany({
      where: { id: { in: ids }, day: today() },
      include: { product: true },
    });
    for (const row of rows) {
      const left = available(row);
      const decrease = deltas.get(row.id);
      if (
        left.lt(config.lowStockThreshold) &&
        (decrease === undefined ||
          left.plus(decrease).gte(config.lowStockThreshold))
      )
        this.notify(
          "stock",
          "Sắp hết hàng",
          row.product.name + " còn " + left + " " + row.product.unit,
        );
    }
  }
}
@Controller("push")
export class Subscriptions {
  constructor(private alerts: Alerts) {}
  @Get("key") key() {
    return { publicKey: this.alerts.publicKey || null };
  }
  @Post("test") async test(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    const { endpoint: url } = z.strictObject({ endpoint }).parse(input);
    const subscription = await db.pushSubscription.findFirst({
      where: { userId: req.user.id, endpoint: url },
      select: { endpoint: true, p256dh: true, auth: true },
    });
    if (!subscription || !this.alerts.publicKey)
      throw new BadRequestException("Hãy bật lại thông báo trên thiết bị này.");
    const { endpoint: target, p256dh, auth } = subscription;
    try {
      await this.alerts.send(
        { endpoint: target, keys: { p256dh, auth } },
        JSON.stringify({
          kind: "chat",
          title: "Thông báo thử",
          body: "Thiết bị đã nhận được thông báo từ ứng dụng.",
          url: "/?tab=chat",
        }),
        { TTL: 60, timeout: 5000 },
      );
      return { sent: true };
    } catch {
      throw new ServiceUnavailableException(
        "Không gửi được. Hãy tắt và bật lại thông báo trên thiết bị này.",
      );
    }
  }
  @Post("subscriptions") async subscribe(
    @Req() req: { user: Account },
    @Body() input: unknown,
  ) {
    if (!this.alerts.publicKey)
      throw new ServiceUnavailableException("Chưa cấu hình Web Push");
    const data = z.object({ endpoint, keys }).parse(input);
    const values = { ...data.keys, userId: req.user.id };
    return db.pushSubscription.upsert({
      where: { endpoint: data.endpoint },
      create: { ...values, endpoint: data.endpoint },
      update: values,
      select: { id: true },
    });
  }
  @Delete("subscriptions") unsubscribe(
    @Req() req: { user: Account },
    @Body() body: unknown,
  ) {
    return db.pushSubscription.deleteMany({
      where: {
        userId: req.user.id,
        endpoint: z.object({ endpoint }).parse(body).endpoint,
      },
    });
  }
}
