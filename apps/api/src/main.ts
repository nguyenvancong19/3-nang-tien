import "reflect-metadata";
import { Recovery } from "./recovery";
import { Operations } from "./operations";
import { Alerts, Subscriptions } from "./push";
import { Photos } from "./photos";
import { Customers } from "./customers";
import { Module, HttpException, ForbiddenException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { Api } from "./api";
import { Orders } from "./orders";
import { Live } from "./live";
import { authenticate, initialize } from "./core";

@Module({
  controllers: [
    Api,
    Orders,
    Recovery,
    Operations,
    Subscriptions,
    Photos,
    Customers,
  ],
  providers: [Live, Alerts],
})
class App {}

const accountHandlers = new Set<Function>([
  Api.prototype.users,
  Api.prototype.add,
  Api.prototype.updateUser,
  Api.prototype.removeUser,
]);

export async function start() {
  await initialize();
  const app = await NestFactory.create(App, {
    logger: process.env.TEST_DATABASE === "isolated" ? false : undefined,
  });
  app.setGlobalPrefix("api");
  app.useGlobalGuards({
    async canActivate(ctx) {
      if (ctx.getType() !== "http" || ctx.getHandler() === Api.prototype.login)
        return true;
      const req = ctx.switchToHttp().getRequest();
      const { user } = await authenticate(
        req.headers.authorization?.match(/^Bearer (.+)$/)?.[1],
      );
      const handler = ctx.getHandler();
      if (
        handler !== Api.prototype.me &&
        handler !== Api.prototype.changeOwnPassword
      ) {
        const requiredRole = accountHandlers.has(handler) ? "ADMIN" : "USER";
        if (user.role !== requiredRole) throw new ForbiddenException();
      }
      req.user = user;
      return true;
    },
  });

  app.useGlobalFilters({
    catch(error, ctx) {
      const res = ctx.switchToHttp().getResponse();
      if (error instanceof ZodError)
        return res
          .status(400)
          .json({ errors: error.issues.map((i) => i.path) });
      if (error instanceof Prisma.PrismaClientKnownRequestError)
        return res
          .status(error.code === "P2025" ? 404 : 409)
          .json({ code: error.code });
      if (error instanceof HttpException)
        return res.status(error.getStatus()).json(error.getResponse());
      console.error(error);
      res.status(500).json({ message: "Lỗi máy chủ" });
    },
  });
  await app.listen(Number(process.env.PORT ?? 3001), "0.0.0.0");
  return app;
}
if (require.main === module)
  start().catch((e) => {
    console.error(e);
    process.exit(1);
  });
