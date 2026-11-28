import { applyDecorators } from '@nestjs/common';
import { ApiResponse, ApiHeader } from '@nestjs/swagger';
/** Common safe response envelopes, inherited by each documented controller operation. */
export const ApiErrors = () => applyDecorators(
  ApiHeader({ name: 'X-CSRF-Token', required: false, description: 'Wajib pada mutasi sesudah login; gunakan csrfToken dari login atau auth/me.' }),
  ApiResponse({ status: 401, description: 'Sesi tidak tersedia, berakhir, atau akun nonaktif.' }),
  ApiResponse({ status: 403, description: 'Role, kepemilikan, origin, atau token CSRF tidak diizinkan.' }),
  ApiResponse({ status: 404, description: 'Data tidak ditemukan.' }),
  ApiResponse({ status: 409, description: 'Data duplikat, versi tiket berubah, atau admin terakhir.' }),
  ApiResponse({ status: 422, description: 'Input tidak valid; details berisi pesan per field.' }),
  ApiResponse({ status: 500, description: 'Kesalahan server dengan pesan aman.' }),
);
