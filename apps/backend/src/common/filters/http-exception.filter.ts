import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/**
 * Format respons error yang konsisten untuk semua endpoint.
 *
 * Format:
 * {
 *   statusCode: number,
 *   error: string,     // kode error stabil (VALIDATION_ERROR, UNAUTHORIZED, dll.)
 *   message: string,   // pesan aman untuk pengguna (Bahasa Indonesia)
 *   details?: Record<string, string[]>,  // hanya untuk VALIDATION_ERROR
 *   timestamp: string,
 *   path: string,
 * }
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode: number;
    let errorCode: string;
    let message: string;
    let details: Record<string, string[]> | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      ({ errorCode, message, details } = this.resolveHttpException(statusCode, exceptionResponse));
      if (statusCode === HttpStatus.TOO_MANY_REQUESTS && request.route?.path === '/api/v1/auth/login') {
        message = 'Terlalu banyak percobaan masuk dalam waktu singkat. Tunggu 15 menit, lalu coba lagi.';
      }
    } else {
      // Error tidak terduga (500) — log detail, jangan kirim ke client
      statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
      errorCode = 'INTERNAL_ERROR';
      message =
        'Permintaan belum berhasil diproses karena server sedang bermasalah. Coba lagi beberapa saat; jika masih gagal, hubungi admin.';

      this.logger.error(
        `Unhandled exception in ${request.method} ${typeof request.route?.path === 'string' ? request.route.path : 'unmatched route'}`,
        exception instanceof Error ? exception.name : 'UnknownError',
      );
    }

    const body: Record<string, unknown> = {
      statusCode,
      error: errorCode,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    if (details) {
      body['details'] = details;
    }

    response.status(statusCode).json(body);
  }

  private resolveHttpException(
    statusCode: number,
    exceptionResponse: string | object,
  ): { errorCode: string; message: string; details?: Record<string, string[]> } {
    switch (statusCode) {
      case HttpStatus.UNPROCESSABLE_ENTITY:
      case 422: {
        // ValidationPipe throws 422 with array of constraint messages
        const details = this.extractValidationDetails(exceptionResponse);
        return {
          errorCode: 'VALIDATION_ERROR',
          message: this.extractMessage(
            exceptionResponse,
            'Beberapa isian belum sesuai. Periksa data yang Anda masukkan, lalu coba lagi.',
          ),
          details,
        };
      }

      case HttpStatus.BAD_REQUEST: {
        // 400 from ValidationPipe if errorHttpStatusCode not overridden
        const details = this.extractValidationDetails(exceptionResponse);
        if (details) {
          return {
            errorCode: 'VALIDATION_ERROR',
            message: 'Input tidak valid.',
            details,
          };
        }
        return {
          errorCode: 'BAD_REQUEST',
          message: this.extractMessage(exceptionResponse, 'Permintaan tidak valid.'),
        };
      }

      case HttpStatus.UNAUTHORIZED:
        return {
          errorCode: 'UNAUTHORIZED',
          message: this.extractMessage(
            exceptionResponse,
            'Sesi Anda sudah berakhir. Silakan masuk kembali untuk melanjutkan.',
          ),
        };

      case HttpStatus.FORBIDDEN:
        return {
          errorCode: 'FORBIDDEN',
          message: this.extractMessage(
            exceptionResponse,
            'Anda tidak memiliki izin untuk mengakses data ini.',
          ),
        };

      case HttpStatus.NOT_FOUND:
        return {
          errorCode: 'NOT_FOUND',
          message: this.extractMessage(
            exceptionResponse,
            'Data yang diminta sudah tidak tersedia atau telah dihapus. Muat ulang halaman untuk melihat data terbaru.',
          ),
        };

      case HttpStatus.CONFLICT:
        return {
          errorCode: 'CONFLICT',
          message: this.extractMessage(
            exceptionResponse,
            'Data tersebut sudah digunakan atau baru saja berubah. Muat ulang data sebelum mencoba lagi.',
          ),
        };

      case HttpStatus.TOO_MANY_REQUESTS:
        return {
          errorCode: 'TOO_MANY_REQUESTS',
          message:
            'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.',
        };

      case HttpStatus.INTERNAL_SERVER_ERROR:
        return {
          errorCode: 'INTERNAL_ERROR',
          message:
            'Permintaan belum berhasil diproses karena server sedang bermasalah. Coba lagi beberapa saat; jika masih gagal, hubungi admin.',
        };

      default:
        return {
          errorCode: 'ERROR',
          message: this.extractMessage(exceptionResponse, 'Terjadi kesalahan.'),
        };
    }
  }

  /**
   * Ekstrak pesan validasi per field dari respons ValidationPipe.
   * ValidationPipe menghasilkan format:
   * { message: string[], error: string, statusCode: number }
   * di mana setiap string dalam `message` adalah "field: constraint".
   */
  private extractValidationDetails(
    exceptionResponse: string | object,
  ): Record<string, string[]> | undefined {
    if (typeof exceptionResponse !== 'object' || exceptionResponse === null) {
      return undefined;
    }

    const resp = exceptionResponse as Record<string, unknown>;
    if (resp['details'] && typeof resp['details'] === 'object')
      return resp['details'] as Record<string, string[]>;

    // NestJS ValidationPipe format: { message: string[], error, statusCode }
    if (Array.isArray(resp['message'])) {
      const details: Record<string, string[]> = {};

      for (const msg of resp['message'] as unknown[]) {
        if (typeof msg === 'string') {
          // Format dari class-validator: biasanya "field must be..."
          // Kita kelompokkan berdasarkan field yang disebutkan
          details['_general'] = details['_general'] || [];
          details['_general'].push(msg);
        } else if (typeof msg === 'object' && msg !== null) {
          // Format terstruktur custom
          const m = msg as Record<string, unknown>;
          const field = String(m['field'] || m['property'] || '_general');
          details[field] = details[field] || [];
          details[field].push(String(m['message'] || m['constraints'] || msg));
        }
      }

      return Object.keys(details).length > 0 ? details : undefined;
    }

    return undefined;
  }

  private extractMessage(exceptionResponse: string | object, fallback: string): string {
    if (typeof exceptionResponse === 'string') {
      return /^(Unauthorized|Forbidden(?: resource)?|Not Found|Bad Request|Unprocessable Entity|Internal Server Error)$/i.test(
        exceptionResponse,
      )
        ? fallback
        : exceptionResponse;
    }
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const resp = exceptionResponse as Record<string, unknown>;
      if (typeof resp['message'] === 'string') {
        return this.extractMessage(resp['message'], fallback);
      }
    }
    return fallback;
  }
}
