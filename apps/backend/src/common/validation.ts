import type { ValidationError } from 'class-validator';

const labels: Record<string, string> = {
  subject: 'Judul', description: 'Deskripsi', body: 'Balasan', name: 'Nama', email: 'Email',
  password: 'Kata sandi', status: 'Status', priority: 'Prioritas', category_id: 'Kategori',
  assignee_id: 'Petugas', role: 'Peran', page: 'Halaman', limit: 'Batas hasil', version: 'Versi',
  is_active: 'Status aktif', firstResponseHours: 'Target respons pertama', resolutionHours: 'Target penyelesaian',
  targets: 'Target SLA', from: 'Tanggal awal', to: 'Tanggal akhir', created_from: 'Tanggal awal', created_to: 'Tanggal akhir',
};

export function validationDetails(errors: ValidationError[], prefix = ''): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const error of errors) {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    const label = labels[error.property] ?? error.property;
    if (error.constraints) details[path] = Object.entries(error.constraints).map(([key, message]) => {
      if (!/must|should|property.*exist|has failed/i.test(message)) return message;
      if (key === 'isEmail') return 'Masukkan email yang valid.';
      if (key === 'isString') return `${label} harus berupa teks.`;
      if (key === 'isBoolean') return `${label} harus berupa nilai benar/salah.`;
      if (key === 'isDateString') return `${label} harus berupa tanggal kalender yang valid.`;
      if (key === 'isInt' || key === 'min' || key === 'max')
        return `${label} harus berupa angka bulat dalam rentang yang diizinkan.`;
      return `${label} tidak valid. Periksa nilai atau pilihan yang diberikan.`;
    });
    Object.assign(details, validationDetails(error.children ?? [], path));
  }
  return details;
}
