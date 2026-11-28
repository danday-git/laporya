import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../database/prisma.service.js';
import type { SessionUser } from './types/session.types.js';
export const ticketInclude = {
  requester: { select: { id: true, name: true, email: true } },
  assignee: { select: { id: true, name: true } },
  category: true,
} as const;
export function visibleTickets(user: SessionUser): Prisma.TicketWhereInput {
  return user.role === 'EMPLOYEE'
    ? { OR: [{ requesterId: user.id }, { participants: { some: { userId: user.id } } }] }
    : {};
}
export async function authorizedTicket(
  db: PrismaService,
  reference: string | { id: string } | { ticketNumber: string },
  user: SessionUser,
) {
  const selector = typeof reference === 'string' ? { id: reference } : reference;
  const ticket = await db.ticket.findFirst({
    where: { ...selector, ...visibleTickets(user) },
    include: ticketInclude,
  });
  if (!ticket) throw new NotFoundException('Tiket tidak ditemukan atau tidak dapat diakses.');
  return ticket;
}
