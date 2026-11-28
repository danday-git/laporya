import {
  PrismaClient,
  Role,
  TicketStatus,
  TicketPriority,
  type User,
  type Category,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { DEMO_POOL, DEMO_REFUSAL, DEMO_SAFE_EMAIL_SQL, demoEmail } from '../src/demo/demo.config.js';
const db = new PrismaClient();
const publicDemo = process.env.PUBLIC_DEMO === 'true';

/**
 * Public demo only: wipe everything visitors could have written and start over.
 * Tables filled by migrations (SLA policy, workspace settings) are kept.
 */
async function resetDemoDatabase() {
  // Refuse before deleting anything if a real account is present.
  const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT count(*) AS n FROM users WHERE ${DEMO_SAFE_EMAIL_SQL}`);
  if (Number(n) > 0) throw new Error(DEMO_REFUSAL);
  const kept = new Set(['_prisma_migrations', 'sla_policies', 'workspace_settings']);
  const tables = (await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)
    .map((row) => row.tablename).filter((name) => !kept.has(name));
  // Names come from the catalog, never from input.
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((name) => `"${name}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await db.$executeRawUnsafe('ALTER SEQUENCE ticket_number_seq RESTART WITH 1001');
}
async function main() {
  if (process.env.NODE_ENV === 'production' && !publicDemo)
    throw new Error('Seed demo tidak dijalankan pada produksi.');
  if (process.env.DEMO_RESET === 'true') {
    if (!publicDemo) throw new Error('DEMO_RESET hanya berlaku bersama PUBLIC_DEMO=true.');
    await resetDemoDatabase();
  }
  // The public demo never has a usable password: guests enter through the guest endpoint.
  const password = publicDemo ? randomBytes(24).toString('hex') : process.env.SEED_PASSWORD;
  if (!password || password.length < 8)
    throw new Error('Tetapkan SEED_PASSWORD di environment, minimal 8 karakter.');
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
  });
  const accounts = [
    ['Administrator', 'admin@example.com', Role.ADMIN],
    ['Budi Santoso', 'support1@example.com', Role.IT_SUPPORT],
    ['Citra Dewi', 'support2@example.com', Role.IT_SUPPORT],
    ['Andi Prasetyo', 'employee1@example.com', Role.EMPLOYEE],
    ['Dewi Lestari', 'employee2@example.com', Role.EMPLOYEE],
    ['Eko Wibowo', 'employee3@example.com', Role.EMPLOYEE],
  ] as const;
  const guestAccounts: [string, string, Role][] = publicDemo
    ? (Object.entries(DEMO_POOL) as [keyof typeof DEMO_POOL, (typeof DEMO_POOL)[keyof typeof DEMO_POOL]][])
        .flatMap(([role, pool]) => Array.from({ length: pool.size }, (_, i) => [
          `${pool.label} ${i + 1}`, demoEmail(role, i + 1), Role[role],
        ] as [string, string, Role]))
    : [];
  const users: User[] = [];
  for (const [name, email, role] of [...accounts, ...guestAccounts])
    users.push(
      await db.user.upsert({
        where: { email },
        update: {},
        create: { name, email, role, passwordHash },
      }),
    );
  const categories: Category[] = [];
  for (const name of ['Perangkat & Printer', 'Aplikasi & Akun', 'Internet & Jaringan'])
    categories.push(await db.category.upsert({ where: { name }, update: {}, create: { name } }));
  for (const [name, members] of [
    ['Tim IT', [users[1].id, users[2].id]],
    ['Operasional', [users[3].id, users[4].id, users[5].id]],
  ] as const) {
    const group = await db.teamGroup.upsert({ where: { name }, update: {}, create: { name } });
    const existingMembers = await db.teamGroupMember.count({ where: { groupId: group.id } });
    if (!existingMembers)
      await db.teamGroupMember.createMany({
        data: members.map((userId) => ({ groupId: group.id, userId })),
      });
  }
  if ((await db.ticket.count()) === 0) {
    const subjects = [
      'Printer lantai 3 tidak merespons',
      'Tidak bisa membuka aplikasi HR',
      'Mouse wireless tidak terdeteksi',
      'VPN tidak tersambung dari rumah',
      'Excel berhenti saat membuka laporan',
      'Koneksi Wi-Fi sering terputus',
      'Email kantor tidak tersinkron',
      'Akses folder bersama ditolak',
      'Perlu instalasi aplikasi desain',
      'Monitor kedua tidak terdeteksi',
      'Konfigurasi akun karyawan baru',
      'Suara laptop tidak keluar',
    ];
    // Public demo: every guest employee owns a few tickets, so each role has something to open.
    const guestEmployees = users.filter((u) => u.email.startsWith('karyawan-'));
    const demoSubjects = [...subjects, 'Scanner ruang arsip tidak terbaca', 'Lupa kata sandi aplikasi absensi',
      'Proyektor ruang rapat tidak menyala', 'Kuota penyimpanan email hampir penuh', 'Laptop baru perlu dikonfigurasi',
      'Printer warna menghasilkan garis'];
    const total = publicDemo ? demoSubjects.length : subjects.length;
    for (let i = 0; i < total; i++) {
      const statuses = Object.values(TicketStatus);
      const status = publicDemo ? statuses[i % statuses.length] : statuses[Math.floor(i / 3)];
      const worked = publicDemo ? status !== TicketStatus.OPEN : i >= 3;
      const requester = publicDemo ? guestEmployees[i % guestEmployees.length] : users[3 + (i % 3)];
      const createdAt = new Date(Date.now() - (1 + (i % 6)) * 86400000);
      const resolvedAt = ['RESOLVED', 'CLOSED'].includes(status)
        ? new Date(createdAt.getTime() + (4 + i) * 3600000)
        : null;
      await db.$transaction(async (tx) => {
        const [{ n }] = await tx.$queryRaw<
          { n: bigint }[]
        >`SELECT nextval('ticket_number_seq') AS n`;
        const ticket = await tx.ticket.create({
          data: {
            ticketNumber: `HD-${n}`,
            subject: (publicDemo ? demoSubjects : subjects)[i],
            description: `${(publicDemo ? demoSubjects : subjects)[i]}. Kendala ini menghambat pekerjaan sejak pagi. Perangkat sudah dicoba dimulai ulang tetapi masalah masih terjadi. Mohon bantuan tim support untuk memeriksa.`,
            categoryId: categories[i % 3].id,
            requesterId: requester.id,
            assigneeId: worked ? users[1 + (i % 2)].id : null,
            status,
            // Public demo: spread priorities so every status shows a mix, not one priority per status.
            priority: Object.values(TicketPriority)[(publicDemo ? i + Math.floor(i / 4) : i) % 4],
            createdAt,
            updatedAt: resolvedAt ?? new Date(createdAt.getTime() + 3600000),
            resolvedAt,
            closedAt: status === 'CLOSED' ? new Date(resolvedAt!.getTime() + 3600000) : null,
          },
        });
        if (resolvedAt)
          await tx.ticketResolution.create({ data: { ticketId: ticket.id, resolvedAt, priority: ticket.priority } });
        await tx.ticketActivity.create({
          data: {
            ticketId: ticket.id,
            actorId: ticket.requesterId,
            action: 'CREATED',
            newValue: JSON.stringify({ subject: ticket.subject, status: 'OPEN' }),
            createdAt,
          },
        });
        if (worked) {
          await tx.ticketActivity.create({
            data: {
              ticketId: ticket.id,
              actorId: users[1].id,
              action: 'UPDATED',
              fieldName: 'status',
              oldValue: 'OPEN',
              newValue: status,
              createdAt: new Date(createdAt.getTime() + 3600000),
            },
          });
          await tx.comment.create({
            data: {
              ticketId: ticket.id,
              authorId: users[1].id,
              authorRoleAtCreation: users[1].role,
              body: 'Halo, laporan sudah kami terima. Tim support sedang memeriksa kendalanya. Kami akan memperbarui perkembangannya di sini.',
              createdAt: new Date(createdAt.getTime() + 1800000),
            },
          });
        }
      });
    }
  }
  console.log(
    publicDemo
      ? `Seed demo publik siap: ${guestAccounts.length} akun tamu, 3 kategori, 18 tiket fiktif. Tidak ada kata sandi yang dapat dipakai.`
      : 'Seed demo siap: 6 akun example.com, 3 kategori, minimal 12 tiket. Kata sandi berasal SEED_PASSWORD; tidak dicetak.',
  );
}
main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Seed gagal.');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
