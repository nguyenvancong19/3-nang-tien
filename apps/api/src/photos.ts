import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Req,
  Param,
  UseInterceptors,
  UploadedFile,
  StreamableFile,
  Header,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import sharp from "sharp";
import { Prisma } from "@prisma/client";
import { db, check, Account } from "./core";

export async function attach(
  tx: Prisma.TransactionClient,
  ownerId: string,
  ids: string[],
) {
  if (!ids.length) return;
  const result = await tx.photo.updateMany({
    where: { id: { in: ids }, ownerId, attached: false },
    data: { attached: true },
  });
  check(result.count === ids.length);
}
@Controller("photos")
export class Photos {
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 300000, files: 1, parts: 2 },
    }),
  )
  async upload(
    @UploadedFile() file: { buffer: Buffer },
    @Req() req: { user: Account },
  ) {
    check(file?.buffer?.length && file.buffer.length < 300000);
    const bytes = await shrink(file.buffer);
    await db.photo.deleteMany({
      where: {
        attached: false,
        createdAt: { lt: new Date(Date.now() - 86400000) },
      },
    });
    return db.photo.create({
      data: { ownerId: req.user.id, bytes: new Uint8Array(bytes) },
      select: { id: true },
    });
  }
  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async read(@Param("id") id: string, @Req() req: { user: Account }) {
    const photo = await db.photo.findUniqueOrThrow({
      where: { id, OR: [{ ownerId: req.user.id }, { attached: true }] },
      select: { bytes: true },
    });
    return new StreamableFile(Buffer.from(photo.bytes), { type: "image/jpeg" });
  }
}
async function shrink(buffer: Buffer) {
  try {
    const image = sharp(buffer, {
      limitInputPixels: 16000000,
      failOn: "error",
    });
    const meta = await image.metadata();
    check(["jpeg", "webp", "png"].includes(meta.format) && !meta.pages);
    for (const size of [1600, 1024, 640]) {
      const bytes = await image
        .clone()
        .rotate()
        .resize(size, size, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 78 })
        .toBuffer();
      if (bytes.length < 300000) return bytes;
    }
  } catch {
    check(false);
  }
  throw new BadRequestException("Ảnh quá lớn");
}
