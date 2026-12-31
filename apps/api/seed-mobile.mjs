import { PrismaClient } from "@prisma/client";
import { hashSync } from "bcryptjs";
import assert from "node:assert/strict";
assert.equal(process.env.TEST_DATABASE, "isolated");
assert.equal(
  process.env.DATABASE_URL,
  "postgresql://postgres:test@127.0.0.1:55443/seafood",
);
const db = new PrismaClient();
try {
  assert.equal(await db.product.count(), 0, "Require empty test database");
  const day = new Date(
    new Date(Date.now() + 25200000).toISOString().slice(0, 10),
  );
  for (const [name, category, quantity, price, offset] of [
    ["Cua gạch", "Cua", 4.5, 350000, 1],
    ["Tôm sú", "Tôm", 8, 210000, 0],
    ["Cá bớp", "Cá", 3, 160000, 0],
  ]) {
    const product = await db.product.create({
      data: { name, category, unit: "kg" },
    });
    await db.dailyInventory.create({
      data: {
        productId: product.id,
        day: new Date(+day - offset * 86400000),
        received: quantity,
        price,
        cost: 90000,
      },
    });
  }
  await db.customer.create({
    data: {
      name: "Chị Lan",
      phone: "0901234567",
      address: "21 Lê Lợi, Huế",
      notes: ["Làm sạch", "Ít đá"],
    },
  });
  await db.user.create({
    data: {
      username: "minh",
      name: "Minh",
      passwordHash: hashSync("isolated-password", 10),
    },
  });
} finally {
  await db.$disconnect();
}
