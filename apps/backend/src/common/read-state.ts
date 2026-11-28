import type { Prisma } from '@prisma/client';

/** Called after changing the ticket row, so readers are serialized against that row lock. */
export async function recordTicketChange(
  tx: Prisma.TransactionClient,
  ticketId: string,
  actorId: string,
  version: number,
) {
  await tx.ticketRead.updateMany({
    where: { ticketId, userId: { not: actorId } },
    data: { isUnread: true },
  });
  await tx.ticketRead.upsert({
    where: { ticketId_userId: { ticketId, userId: actorId } },
    create: { ticketId, userId: actorId, version, isUnread: false },
    update: { version, isUnread: false, readAt: new Date() },
  });
}
