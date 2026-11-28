import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Membungkus semua respons sukses dalam format konsisten:
 * {
 *   data: T,
 *   timestamp: string,
 * }
 *
 * Untuk respons yang sudah mengandung field `data` (pagination), tidak dibungkus ulang.
 */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, unknown> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((data) => {
        if (data instanceof StreamableFile) return data;
        // Jika response sudah dalam format paginasi { data, total, page, ... }
        // biarkan apa adanya, hanya tambahkan timestamp
        if (
          data !== null &&
          typeof data === 'object' &&
          !Array.isArray(data) &&
          'data' in data &&
          ('total' in data || 'page' in data)
        ) {
          return {
            ...data,
            timestamp: new Date().toISOString(),
          };
        }

        return {
          data,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
