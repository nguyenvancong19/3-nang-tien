import { io } from "socket.io-client";
import assert from "node:assert/strict";
import { once } from "node:events";
const host = "http://127.0.0.1:3101";
const key = Date.now().toString();
async function call(
  token,
  path,
  data,
  method = data ? "POST" : "GET",
  expected = method === "POST" ? 201 : 200,
) {
  const res = await fetch(host + "/api/" + path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  assert.equal(res.status, expected, path + JSON.stringify(result));
  return result;
}
assert.equal(process.env.TEST_DATABASE, "isolated");
const password = process.env.ADMIN_PASSWORD;
const admin = (await call("", "auth/login", { username: "admin", password }))
  .token;
const username = "test" + key;
const user = await call(admin, "admin/users", {
  username,
  password,
  name: "Test",
});
const token = (await call("", "auth/login", { username, password })).token;
await call(token, "admin/users", undefined, "GET", 403);
await call(token, "admin/users/" + user.id, { locked: true }, "PATCH", 403);
await call(
  token,
  "admin/users",
  { username: "blocked", password, name: "Test" },
  "POST",
  403,
);
for (const path of [
  "inventory",
  "orders",
  "admin/logs",
  "settings",
  "messages",
  "reports",
])
  await call(admin, path, undefined, "GET", 403);
await call(admin, "admin/settings", { shopName: key }, "PATCH", 403);
await call(admin, "products", {}, "POST", 403);
const otherName = "other" + key;
await call(admin, "admin/users", {
  username: otherName,
  password,
  name: "Other",
});
const other = (await call("", "auth/login", { username: otherName, password }))
  .token;
const [a, b, restricted] = [other, token, admin].map((token) =>
  io(host, { auth: { token }, reconnection: false }),
);
try {
  await Promise.all([
    once(a, "connect"),
    once(b, "connect"),
    once(restricted, "connect_error"),
  ]);
  const event = once(b, "settings:changed");
  await call(
    other,
    "admin/settings",
    { shopName: key, shopAddress: "TP Huế" },
    "PATCH",
  );
  assert.equal((await event)[0].shopName, key);
  const product = await call(token, "products", {
    name: key,
    unit: "kg",
    category: "Cá",
  });
  const stock = await call(token, "inventory", {
    productId: product.id,
    quantity: 1.2,
    cost: 100,
    price: 200,
  });
  const items = [{ inventoryId: stock.id, quantity: 0.8 }];
  await call(
    token,
    "orders",
    {
      requestId: crypto.randomUUID(),
      items,
      mapPin: "https://maps.app.goo.gl.fake.example/test",
    },
    "POST",
    400,
  );
  const create = () =>
    call(token, "orders", {
      requestId: crypto.randomUUID(),
      items,
      mapPin: "https://maps.app.goo.gl/test",
    });
  const changed = once(a, "inventory:changed");
  const results = await Promise.allSettled([create(), create()]);
  await changed;
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    results.find((r) => r.status === "rejected").reason.message,
    /Dữ liệu|409|P2034/,
  );
  const order = results.find((r) => r.status === "fulfilled").value;
  assert.equal(order.mapPin, "https://maps.app.goo.gl/test");
  const available = async () =>
    Number(
      (await call(other, "inventory")).find((r) => r.id === stock.id).available,
    );
  assert.equal(await available(), 0.4);
  const path = "orders/" + order.id;
  await call(
    token,
    path,
    {
      action: "edit",
      updatedAt: order.updatedAt,
      items: [{ inventoryId: stock.id, quantity: 0.5 }],
    },
    "PATCH",
  );
  assert.equal(await available(), 0.7);
  const claims = await Promise.allSettled(
    [token, other].map((t) => call(t, path, { action: "claim" }, "PATCH")),
  );
  assert.equal(claims.filter((r) => r.status === "fulfilled").length, 1);
  const driver = claims[0].status === "fulfilled" ? token : other;
  const shared = once(a, "message:new");
  await b.timeout(5000).emitWithAck("message:send", { body: key });
  assert.equal((await shared)[0].body, key);
  const received = once(b, "message:new");
  const start = Date.now();
  await a
    .timeout(5000)
    .emitWithAck("message:send", { body: key, orderId: order.id });
  const familyMessage = (await received)[0];
  assert.equal(familyMessage.body, key);
  assert.equal(familyMessage.orderId, null);
  assert(
    (await call(token, "messages")).some((m) => m.id === familyMessage.id),
  );
  console.log("Chat ms", Date.now() - start);
  assert(Date.now() - start < 5000);
  await call(driver, path, { action: "complete", payment: "CASH" }, "PATCH");
  assert.equal((await call(token, "reports")).cash, 100);
  assert(
    (await call(other, "admin/logs?orderId=" + order.id)).some(
      (log) => log.action === "edit",
    ),
  );
  const second = await call(token, "orders", {
    requestId: crypto.randomUUID(),
    items: [{ inventoryId: stock.id, quantity: 0.7 }],
  });
  await call(
    token,
    "orders/" + second.id,
    { action: "cancel", restocked: true },
    "PATCH",
  );
  assert.equal(await available(), 0.7);
  await call(admin, "admin/users/" + user.id, { locked: true }, "PATCH");
  await call(token, "auth/me", undefined, "GET", 401);
  const me = await call(admin, "auth/me");
  await call(admin, "admin/users/" + me.id, {}, "DELETE", 400);
  await call(token, "admin/users/" + user.id, {}, "DELETE", 401);
  await call(other, "admin/users/" + user.id, {}, "DELETE", 403);
  await call(admin, "admin/users/" + user.id, { locked: false }, "PATCH");
  const renamed = username + "x";
  const updated = await call(
    admin,
    "admin/users/" + user.id,
    { name: "Changed", username: renamed },
    "PATCH",
  );
  assert.equal(updated.name, "Changed");
  assert(!("passwordHash" in updated));
  const fresh = (await call("", "auth/login", { username: renamed, password }))
    .token;
  await call(admin, "admin/users/" + user.id, {}, "DELETE");
  await call(fresh, "auth/me", undefined, "GET", 401);
  await call("", "auth/login", { username: renamed, password }, "POST", 401);
  assert(!(await call(admin, "admin/users")).some((u) => u.id === user.id));
  await call(admin, "admin/users/" + user.id, { locked: false }, "PATCH", 404);
  await call(admin, "admin/users", {
    username: renamed,
    name: "New",
    password,
  });
  await call(admin, "auth/me", { name: "Test" }, "PATCH", 403);
  await call(other, "auth/me", { name: "   " }, "PATCH", 400);
  await call(
    other,
    "auth/me",
    { name: "Test", role: "ADMIN", id: user.id },
    "PATCH",
    400,
  );
  const profile = await call(
    other,
    "auth/me",
    { name: "  Lan Nguyễn  " },
    "PATCH",
  );
  assert.equal(profile.name, "Lan Nguyễn");
  assert.equal(profile.username, otherName);
  assert(!("passwordHash" in profile));
  const change = {
    currentPassword: password,
    newPassword: "new-" + password,
    confirmPassword: "new-" + password,
  };
  await call(
    other,
    "auth/password",
    { ...change, confirmPassword: "mismatch" },
    "PATCH",
    400,
  );
  await call(
    other,
    "auth/password",
    { ...change, currentPassword: "incorrect" },
    "PATCH",
    400,
  );
  await call(other, "auth/password", { ...change, id: me.id }, "PATCH", 400);
  await call(other, "auth/password", change, "PATCH");
  await call(other, "auth/me", undefined, "GET", 401);
  await call("", "auth/login", { username: otherName, password }, "POST", 401);
  const newSession = await call("", "auth/login", {
    username: otherName,
    password: change.newPassword,
  });
  assert.equal(newSession.user.role, "USER");
  await call(newSession.token, "admin/users", undefined, "GET", 403);
  await call(admin, "auth/password", change, "PATCH");
  await call(admin, "auth/me", undefined, "GET", 401);
  await call("", "auth/login", {
    username: "admin",
    password: "new-" + password,
  });
  console.log("OK");
} finally {
  a.close();
  b.close();
  restricted.close();
}
