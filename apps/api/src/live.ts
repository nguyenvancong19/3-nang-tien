import { ServiceUnavailableException } from "@nestjs/common";
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  WsException,
} from "@nestjs/websockets";
import { Alerts } from "./push";
import { attach } from "./photos";
import { transaction, check } from "./core";
import { Socket, Server } from "socket.io";
import { authenticate, db, label, person, Account } from "./core";
import { z } from "zod";

export async function send(user: Account, input: unknown) {
  const { body = "", photoId } = z
    .strictObject({
      body: z.string().trim().max(2000).optional(),
      photoId: label.optional(),
      // Accept older clients but always publish in the family chat.
      orderId: label.nullish(),
    })
    .parse(input);
  check(body || photoId);
  return transaction(async (tx) => {
    if (photoId) await attach(tx, user.id, [photoId]);
    return tx.message.create({
      data: { body, photoId, senderId: user.id },
      include: { sender: { select: person } },
    });
  });
}
@WebSocketGateway({ maxHttpBufferSize: 16384 })
export class Live {
  constructor(private alerts: Alerts) {}
  broadcast(message: Awaited<ReturnType<typeof send>>) {
    this.server.emit("message:new", message);
    this.alerts.notify(
      "chat",
      "Nhóm gia đình",
      message.sender.name + " đã gửi tin nhắn",
      message.senderId,
    );
  }
  @WebSocketServer() server!: Server;
  afterInit(server: Server) {
    server.use(async (socket, next) => {
      try {
        const origin = socket.handshake.headers.origin;
        if (origin && origin !== process.env.PUBLIC_ORIGIN) throw Error();
        const token = socket.handshake.auth.token;
        const session = await authenticate(token);
        if (session.user.role !== "USER") throw Error();
        socket.data = { ...session, token };
        next();
      } catch (e) {
        next(
          Error(
            e instanceof ServiceUnavailableException
              ? "Temporarily unavailable"
              : "Unauthorized",
          ),
        );
      }
    });
  }
  handleConnection(socket: Socket) {
    const { exp, user } = socket.data;
    socket.join(user.id);
    const timer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, exp * 1000 - Date.now()),
    );
    socket.once("disconnect", () => {
      clearTimeout(timer);
      this.presence();
    });
    this.presence();
  }
  presence() {
    this.server.emit("presence", [
      ...new Set(
        [...this.server.sockets.sockets.values()].map((s) => s.data.user.id),
      ),
    ]);
  }
  orders(id: string) {
    this.server.emit("orders:changed", id);
    this.server.emit("settlements:changed");
    this.server.emit("inventory:changed");
  }
  @SubscribeMessage("message:send")
  async message(socket: Socket, input: unknown) {
    try {
      const { user } = await authenticate(socket.data.token);
      const message = await send(user, input);
      this.broadcast(message);
      return message;
    } catch {
      throw new WsException("Không gửi được tin");
    }
  }
}
