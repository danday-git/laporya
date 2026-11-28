import { tr } from './i18n';
import axios, { AxiosError, type AxiosResponse } from 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    suppressErrorToast?: boolean;
  }
}

// Relative URLs keep session cookies on the frontend origin through the proxy.
const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1';
let csrfToken = '';
export function setCsrfToken(token: string) {
  csrfToken = token;
}

/**
 * Axios instance utama untuk semua request ke backend Lapor YA!
 * - Sertakan cookie pada setiap request (credentials: 'include')
 * - Base URL dari VITE_API_URL
 */
export const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // kirimkan HttpOnly session cookie pada setiap request
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});
api.interceptors.request.use((config) => {
  if (!['get', 'head', 'options'].includes(config.method ?? 'get') && csrfToken)
    config.headers.set('X-CSRF-Token', csrfToken);
  return config;
});

let toastErrorHandler: ((message: string) => void) | null = null;

/**
 * Daftarkan handler eksternal untuk menampilkan toast error 5xx.
 * Dipanggil satu kali dari App.tsx setelah komponen Toast diinisialisasi.
 */
export function registerToastErrorHandler(handler: (message: string) => void) {
  toastErrorHandler = handler;
}

function showToastError(message: string) {
  if (toastErrorHandler) {
    toastErrorHandler(message);
  } else {
    // Fallback sebelum handler didaftarkan
    console.error('[API Error]', message);
  }
}

// ──────────────────────────────────────────────
// Response interceptor
// ──────────────────────────────────────────────

api.interceptors.response.use(
  // Respons sukses — teruskan apa adanya
  (response: AxiosResponse) => response,

  // Respons error — tangani 401 dan 5xx
  (error: AxiosError) => {
    const status = error.response?.status;

    if (status === 401) {
      // Session tidak valid atau sudah berakhir → redirect ke /login
      // Hindari redirect berulang jika sudah berada di halaman login
      if (!window.location.pathname.startsWith('/login')) {
        window.dispatchEvent(new Event('lapor-session-expired'));
      }
      return Promise.reject(error);
    }

    if (status !== undefined && status >= 500) {
      // Login and chat display their own errors beside the affected controls.
      const url = error.config?.url;
      if (!error.config?.suppressErrorToast && url !== '/auth/login' && url !== '/chat' && !url?.startsWith('/chat/')) {
        showToastError(getErrorMessage(error));
      }
      return Promise.reject(error);
    }

    // Error lain (4xx selain 401) — lempar ke pemanggil untuk ditangani
    return Promise.reject(error);
  },
);

// ──────────────────────────────────────────────
// Tipe respons error standar dari backend
// ──────────────────────────────────────────────

export interface ApiError {
  statusCode: number;
  error: string;
  message: string;
  details?: Record<string, string[]>;
  timestamp: string;
  path: string;
}

/**
 * Type guard: periksa apakah error adalah AxiosError dengan body ApiError.
 */
export function isApiError(error: unknown): error is AxiosError<ApiError> {
  return axios.isAxiosError(error) && error.response?.data != null;
}

/**
 * Ambil pesan error yang aman untuk ditampilkan ke pengguna.
 * Jika bukan ApiError, kembalikan pesan generik.
 */
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as Partial<ApiError> | undefined;
    if (status === 422 || status === 400) {
      const messages = Object.values(data?.details ?? {})
        .flat()
        .filter((value) => typeof value === 'string');
      if (messages.length) return tr([...new Set(messages)].map((message) => tr(message)).join(' '));
    }
    if (typeof data?.message === 'string' && data.message.trim()) return tr(data.message);
    if (status === 503)
      return tr('Layanan sedang tidak tersedia. Coba lagi beberapa saat; jika masih gagal, hubungi admin.');
    if (status && status >= 500)
      return tr('Permintaan belum berhasil diproses karena server sedang bermasalah. Coba lagi beberapa saat; jika masih gagal, hubungi admin.');
    if (status === 401) return tr('Sesi Anda sudah berakhir. Silakan masuk kembali untuk melanjutkan.');
    if (status === 403)
      return tr('Anda belum memiliki akses untuk tindakan ini. Hubungi admin untuk memeriksa izin akun.');
    if (status === 404)
      return tr('Data tersebut sudah tidak tersedia. Muat ulang halaman untuk melihat data terbaru.');
    if (status === 409)
      return tr('Data sudah digunakan atau baru saja berubah. Muat ulang data sebelum mencoba lagi.');
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return tr('Server membutuhkan waktu terlalu lama untuk merespons. Periksa kembali data sebelum mengulangi tindakan agar tidak terkirim dua kali.');
    if (status) return tr('Permintaan belum berhasil. Periksa isian Anda, lalu coba lagi.');
  }
  return tr('Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.');
}

export default api;
