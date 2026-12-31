import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { io } from "socket.io-client";
import { once } from "node:events";
assert.equal(process.env.TEST_DATABASE, "isolated");
import * as push from "web-push";
import { randomBytes } from "node:crypto";
assert.equal(
  process.env.DATABASE_URL,
  "postgresql://postgres:test@127.0.0.1:55441/postgres",
);
const vapid = push.generateVAPIDKeys();
Object.assign(process.env, {
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
  VAPID_SUBJECT: "mailto:test@example.org",
  PORT: "3101",
});
const delivered = [];

const { start } = await import("./dist/main.js");
const app = await start();
const { Alerts } = await import("./dist/push.js");
app.get(Alerts).send = async (sub, payload) => {
  const generated = push.generateRequestDetails(sub, payload);
  assert(generated.body.length > 0);
  delivered.push(JSON.parse(payload).kind);
};
const db = new PrismaClient();
const host = "http://127.0.0.1:3101";
let token = "",
  socket;
async function call(path, data, method = data ? "POST" : "GET", fail = false) {
  const file = data instanceof FormData;
  const res = await fetch(host + "/api/" + path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      ...(file ? {} : { "Content-Type": "application/json" }),
    },
    body: file ? data : JSON.stringify(data),
  });
  if (fail) {
    assert(
      [400, 403, 404, 409, 413, 503].includes(res.status),
      path + " " + res.status,
    );
    return;
  }
  if (!res.ok) throw Error(path + " " + res.status + " " + (await res.text()));
  return res.headers.get("content-type").includes("image")
    ? Buffer.from(await res.arrayBuffer())
    : res.json();
}
try {
  const manager = await call("auth/login", {
    username: "admin",
    password: process.env.ADMIN_PASSWORD,
  });
  token = manager.token;
  const sender = "phase2sender";
  if (!(await call("admin/users")).some((u) => u.username === sender))
    await call("admin/users", {
      username: sender,
      name: "Sender",
      password: process.env.ADMIN_PASSWORD,
    });
  const login = await call("auth/login", {
    username: sender,
    password: process.env.ADMIN_PASSWORD,
  });
  token = login.token;
  socket = io(host, {
    timeout: 4000,
    reconnection: false,
    auth: { token },
    extraHeaders: { Origin: process.env.PUBLIC_ORIGIN },
  });
  await Promise.race([
    once(socket, "connect"),
    once(socket, "connect_error").then(([e]) => {
      throw e;
    }),
  ]);
  token = manager.token;
  const key = Date.now().toString();
  const username = "phase2device";
  if (!(await call("admin/users")).some((u) => u.username === username))
    await call("admin/users", {
      name: "Minh",
      username,
      password: process.env.ADMIN_PASSWORD,
    });
  const receiver = await call("auth/login", {
    username,
    password: process.env.ADMIN_PASSWORD,
  });
  const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/" + key,
    keys: {
      p256dh: push.generateVAPIDKeys().publicKey,
      auth: randomBytes(16).toString("base64url"),
    },
  };
  token = receiver.token;
  await call("push/subscriptions", sub);
  await call("push/test", { endpoint: sub.endpoint });
  assert.equal(delivered.pop(), "chat");
  await call(
    "push/test",
    { endpoint: sub.endpoint + "-unknown" },
    "POST",
    true,
  );
  await call(
    "push/subscriptions",
    { ...sub, endpoint: "http://localhost:3101/" },
    "POST",
    true,
  );
  token = login.token;
  const product = await call("products", {
    name: key,
    unit: "kg",
    category: "Cá",
  });
  const productId = product.id;
  const yesterday = new Date(
    new Date(Date.now() + 25200000 - 86400000).toISOString().slice(0, 10),
  );
  const old = await db.dailyInventory.create({
    data: {
      day: yesterday,
      productId,
      received: 6,
      reserved: 1,
      cost: 100,
      price: 300,
    },
  });
  const move = { items: [{ sourceId: old.id, quantity: 5, price: 200 }] };
  const results = await Promise.allSettled([
    call("inventory/transfers", move),
    call("inventory/transfers", move),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const stock = async () =>
    (await call("inventory")).find((i) => i.productId === productId);
  const inventoryId = (await stock()).id;
  const lost = once(socket, "inventory:changed");
  await call("inventory/" + inventoryId + "/shrinkage", {
    quantity: 0.5,
    reason: "DEAD",
  });
  await lost;
  assert.equal(+(await stock()).available, 4.5);
  await call(
    "inventory/" + inventoryId + "/shrinkage",
    { quantity: 5, reason: "WEIGHT" },
    "POST",
    true,
  );
  console.log("stock OK");
  const file = new FormData();
  file.append(
    "file",
    new Blob([
      await sharp({
        create: { width: 120, height: 120, channels: 3, background: "red" },
      })
        .png()
        .toBuffer(),
    ]),
    "photo.png",
  );
  const photo = await call("photos", file);
  assert((await call("photos/" + photo.id)).length < 300000);
  const event = once(socket, "message:new");
  await call("messages", { photoId: photo.id });
  assert.equal((await event)[0].photoId, photo.id);
  await call("messages", { photoId: photo.id }, "POST", true);
  const bad = new FormData();
  bad.append("file", new Blob(["invalid"]), "x.png");
  await call("photos", bad, "POST", true);
  const pic = await call("photos", file);
  token = receiver.token;
  await call("photos/" + pic.id, undefined, "GET", true);
  token = login.token;
  console.log("upload OK");
  await call(
    "admin/settings",
    {
      bankId: "970436",
      accountNo: "123456789",
      accountName: "NGUYEN VAN A",
      lowStockThreshold: 4,
    },
    "PATCH",
  );
  const phone = "09" + key.slice(-8);
  const create = () =>
    call("orders", {
      requestId: crypto.randomUUID(),
      phone,
      name: "Lan",
      address: "Huế",
      mapPin: "https://maps.app.goo.gl/somePin",
      items: [{ inventoryId, quantity: 1.2 }],
    });
  const o = await create();
  const path = "orders/" + o.id;
  const repeat = await call("orders", {
    requestId: o.requestId,
    items: [{ inventoryId, quantity: 1.2 }],
  });
  assert.equal(o.id, repeat.id);
  const profile = await call("customers", {
    phone,
    name: "Lan",
    notes: ["Không đá"],
  });
  assert.deepEqual(profile.notes, ["Không đá"]);
  const patch = (data) => call(path, data, "PATCH");
  assert.equal((await call("customers?q=" + phone))[0].name, "Lan");
  const bill = await call(path + "/bill");
  assert.equal(new URL(bill.qrUrl).searchParams.get("amount"), "240");
  assert.equal(new URL(bill.qrUrl).searchParams.get("addInfo"), o.id);
  const edit = await patch({
    action: "edit",
    updatedAt: o.updatedAt,
    photoIds: [pic.id],
    items: [{ inventoryId, quantity: 1 }],
  });
  assert.equal(edit.photoIds[0], pic.id);
  const cancelled = await patch({ action: "cancel", restocked: true });
  await call(path + "/undo", { undoId: cancelled.undoId });
  assert.equal(+(await stock()).available, 3.5);
  await patch({ action: "delete", restocked: false });
  assert((await call("orders/trash")).some((i) => i.id === o.id));
  await call(path + "/restore", {});
  await call(path + "/undo", { undoId: cancelled.undoId }, "POST", true);
  const billPhoto = await call("photos", file);
  assert.equal(
    (await call(path + "/photos", { photoIds: [billPhoto.id] })).photoIds
      .length,
    2,
  );
  await patch({ action: "claim" });
  const done = await patch({ action: "complete", payment: "CASH" });
  await call(path + "/undo", { undoId: done.undoId });
  await patch({ action: "complete", payment: "TRANSFER" });
  const day = new Date(Date.now() + 25200000).toISOString().slice(0, 10);
  const group = (await call("settlements")).pending.find((d) =>
    d.orderIds.includes(o.id),
  );
  const input = { driverId: group.driver.id, day, orderIds: [o.id] };
  const attempts = await Promise.allSettled([
    call("settlements", input),
    call("settlements", input),
  ]);
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  const saved = attempts.find((a) => a.status === "fulfilled").value;
  assert.equal(+saved.transfer, 200);
  await call("settlements", input, "POST", true);
  assert.equal(
    (await call("reports")).drivers.find((r) => r.id === group.driver.id)
      .pendingTransfer,
    0,
  );
  await call("orders/" + o.id + "/undo", { undoId: done.undoId }, "POST", true);
  const extra = await create();
  const expired = await call(
    "orders/" + extra.id,
    { action: "cancel", restocked: true },
    "PATCH",
  );
  await db.auditLog.update({
    where: { id: expired.undoId },
    data: { createdAt: new Date(Date.now() - 9000) },
  });
  await call(
    "orders/" + extra.id + "/undo",
    { undoId: expired.undoId },
    "POST",
    true,
  );

  const toCancel = await create();
  const restoreCandidate = await call(
    "orders/" + toCancel.id,
    { action: "cancel", restocked: true },
    "PATCH",
  );
  const reserveAll = await call("orders", {
    requestId: crypto.randomUUID(),
    items: [{ inventoryId, quantity: +(await stock()).available }],
  });
  await call("orders/" + reserveAll.id, { action: "claim" }, "PATCH");
  await call(
    "orders/" + reserveAll.id,
    { action: "complete", payment: "CASH" },
    "PATCH",
  );
  assert.equal(+(await stock()).available, 0);
  await call(
    "orders/" + toCancel.id + "/undo",
    { undoId: restoreCandidate.undoId },
    "POST",
    true,
  );
  assert.equal(+(await stock()).available, 0);
  for (let i = 0; i < 50 && new Set(delivered).size < 3; i++)
    await new Promise((resolve) => setTimeout(resolve, 40));
  for (const kind of ["chat", "order", "stock"])
    assert(delivered.includes(kind), JSON.stringify(delivered));
  token = receiver.token;
  await call("push/subscriptions", { endpoint: sub.endpoint }, "DELETE");
  assert.equal(
    await db.pushSubscription.count({ where: { endpoint: sub.endpoint } }),
    0,
  );
  console.log("order, expiry, settlement, three push events OK");
} finally {
  socket?.close();
  await app.close();
  await db.$disconnect();
}
