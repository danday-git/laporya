import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { CreateUserDto } from '../common/dto.js';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const dto = plainToInstance(CreateUserDto, { ...JSON.parse(input), role: 'ADMIN' });
  if (validateSync(dto).length)
    throw new Error('Data admin tidak valid. Periksa nama, email, dan panjang kata sandi.');
  const passwordHash = await argon2.hash(dto.password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
  });
  const db = new PrismaClient();
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8172001)`;
      if (await tx.user.count({ where: { role: 'ADMIN', isActive: true } }))
        throw new Error('Admin aktif sudah tersedia. Gunakan halaman pengelolaan pengguna.');
      const user = await tx.user.create({
        data: { name: dto.name, email: dto.email, role: 'ADMIN', passwordHash },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'CREATED',
          entity: 'USER',
          entityId: user.id,
          details: { source: 'bootstrap', name: user.name, role: user.role },
        },
      });
    });
    console.log('Admin awal berhasil dibuat.');
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Pembuatan admin gagal.');
  process.exitCode = 1;
});
