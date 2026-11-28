import {
  BadRequestException, Injectable, Module, ServiceUnavailableException, StreamableFile,
  UnprocessableEntityException, type CanActivate, type NestInterceptor, type ExecutionContext,
  type CallHandler,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { catchError, throwError } from 'rxjs';
import { ImageStorageService, MAX_COMMENT_IMAGES, MAX_IMAGE_BYTES } from './image-storage.service.js';

// Map transport limits to useful Indonesian feedback without changing other endpoints.
@Injectable()
export class ImageUploadErrors implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const message = error instanceof Error ? error.message : '';
        if (/Too many files|Unexpected field/i.test(message))
          return throwError(
            () =>
              new UnprocessableEntityException(
                'Maksimal 10 gambar per pengiriman. Gunakan kolom gambar yang tersedia.',
              ),
          );
        if (/File too large/i.test(message))
          return throwError(
            () =>
              new UnprocessableEntityException(
                'Setiap gambar maksimal 5 MB. Pilih file yang lebih kecil.',
              ),
          );
        if (/Too many parts|Too many fields|Field value too long/i.test(message))
          return throwError(
            () =>
              new UnprocessableEntityException(
                'Data pengiriman terlalu besar atau tidak sesuai. Kurangi lampiran atau teks lalu coba lagi.',
              ),
          );
        if (
          /Multipart|Unexpected end of form|Malformed part header|Boundary not found/i.test(message)
        )
          return throwError(
            () =>
              new UnprocessableEntityException(
                'Unggahan gambar belum lengkap atau tidak dapat dibaca. Pilih kembali gambar lalu coba kirim lagi.',
              ),
          );
        return throwError(() => error);
      }),
    );
  }
}

const uploadSlot = Symbol('commentUploadSlot');
export type UploadRequest = Request & {
  [uploadSlot]?: { released: boolean; processing: boolean; release: () => void };
};

@Injectable()
export class ImageUploadCapacity implements CanActivate {
  // shortcut: per-process capacity; coordinate limits and private storage before deploying multiple replicas.
  private static uploads = 0;
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<UploadRequest>();
    if (request.is('multipart/form-data')) {
      const response = context.switchToHttp().getResponse<Response>();
      if (request.aborted || response.destroyed)
        throw new BadRequestException('Koneksi unggahan terputus. Coba kirim kembali.');
      if (ImageUploadCapacity.uploads >= 2)
        throw new ServiceUnavailableException('Unggahan sedang penuh. Teks dan gambar tetap ada; coba kirim kembali beberapa saat lagi.');
      ImageUploadCapacity.uploads++;
      const slot = {
        released: false,
        processing: false,
        release: () => {
          if (slot.released) return;
          slot.released = true;
          ImageUploadCapacity.uploads--;
        },
      };
      request[uploadSlot] = slot;
      const releaseIfIdle = () => { if (!slot.processing) slot.release(); };
      response.once('finish', releaseIfIdle);
      response.once('close', releaseIfIdle);
    }
    return true;
  }
}

export function imageFilesInterceptor(fields: number) {
  return FilesInterceptor('images', MAX_COMMENT_IMAGES, {
    limits: {
      files: MAX_COMMENT_IMAGES,
      fileSize: MAX_IMAGE_BYTES,
      fields,
      fieldSize: 24 * 1024,
      // Busboy also counts the boundary after the final part.
      parts: fields + MAX_COMMENT_IMAGES + 1,
    },
  });
}

export async function processUpload<T>(request: UploadRequest, action: () => Promise<T>) {
  const slot = request[uploadSlot];
  if (!slot) return action();
  if (slot.released)
    throw new BadRequestException('Koneksi unggahan terputus. Coba kirim kembali.');
  slot.processing = true;
  try {
    return await action();
  } finally {
    slot.release();
  }
}

export function streamImage(response: Response, image: Awaited<ReturnType<ImageStorageService['read']>>) {
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  return new StreamableFile(image.stream, {
    type: 'image/webp',
    length: image.size,
    disposition: 'inline; filename="image.webp"',
  });
}

@Module({
  providers: [ImageStorageService, ImageUploadCapacity, ImageUploadErrors],
  exports: [ImageStorageService, ImageUploadCapacity, ImageUploadErrors],
})
export class ImageUploadModule {}
