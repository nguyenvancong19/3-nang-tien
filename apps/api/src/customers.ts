import { Controller, Get, Post, Body, Query } from "@nestjs/common";
import { z } from "zod";
import { db, label, check } from "./core";
import { Live } from "./live";
export function phoneKey(phone: string) {
  return phone.replace(/[^0-9]/g, "").replace(/^84(?=\d{9,10}$)/, "0");
}
export const contact = z.strictObject({
  phone: label.transform(phoneKey).pipe(z.string().regex(/^0\d{9,10}$/)),
  name: label.nullish(),
  address: z.string().trim().min(1).max(500).nullish(),
  notes: z.array(label).max(30).optional(),
});
@Controller("customers")
export class Customers {
  constructor(private live: Live) {}
  @Get() async list(@Query("q") q = "") {
    const query = z.string().trim().max(150).parse(q);
    return db.customer.findMany({
      where: query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              ...(phoneKey(query)
                ? [{ phone: { startsWith: phoneKey(query) } }]
                : []),
            ],
          }
        : {},
      orderBy: { updatedAt: "desc" },
      take: 20,
    });
  }
  @Post() async save(@Body() input: unknown) {
    const data = contact.parse(input);
    const saved = await db.customer.upsert({
      where: { phone: data.phone },
      create: data,
      update: data,
    });
    this.live.server.emit("customers:changed", saved.id);
    return saved;
  }
}
