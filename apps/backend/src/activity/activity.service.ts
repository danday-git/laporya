import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { authorizedTicket } from '../common/ticket-access.js';
import type { SessionUser } from '../common/types/session.types.js';
@Injectable()
export class ActivityService {
  constructor(private readonly db: PrismaService) {}
  /** Ownership is checked before looking up historical category/assignee labels. */
  async list(id: string, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    const events = await this.db.ticketActivity.findMany({
      where: { ticketId: id },
      include: { actor: { select: { id: true, name: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return this.displayNames(events);
  }
  /** Retrieve the actual recent workspace events for support roles. */
  async recent() {
    const events = await this.db.ticketActivity.findMany({
      take: 50,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        actor: { select: { name: true } },
        ticket: { select: { id: true, ticketNumber: true, subject: true } },
      },
    });
    return this.displayNames(events);
  }
  /** Keep raw IDs for audit accuracy and supply readable labels for the interface. */
  private async displayNames<
    T extends { fieldName: string | null; oldValue: string | null; newValue: string | null },
  >(events: T[]) {
    const ids = (field: string) => [
      ...new Set(
        events
          .filter((e) => e.fieldName === field)
          .flatMap((e) => [e.oldValue, e.newValue])
          .filter((v): v is string => !!v),
      ),
    ];
    const [categories, users] = await Promise.all([
      this.db.category.findMany({
        where: { id: { in: ids('category_id') } },
        select: { id: true, name: true },
      }),
      this.db.user.findMany({
        where: { id: { in: ids('assignee_id') } },
        select: { id: true, name: true },
      }),
    ]);
    return events.map((e) => {
      const values =
        e.fieldName === 'category_id' ? categories : e.fieldName === 'assignee_id' ? users : null;
      if (!values) return e;
      const name = (v: string | null) =>
        v ? (values.find((row) => row.id === v)?.name ?? 'Data sebelumnya') : 'Belum ditugaskan';
      return { ...e, oldDisplay: name(e.oldValue), newDisplay: name(e.newValue) };
    });
  }
  /** Called by TicketService inside the same transaction as the property update. */
  recordChange(
    tx: Prisma.TransactionClient,
    ticketId: string,
    actorId: string,
    changes: { fieldName: string; oldValue: string | null; newValue: string | null }[],
  ) {
    return tx.ticketActivity.createMany({
      data: changes.map((change) => ({ ...change, ticketId, actorId, action: 'UPDATED' })),
    });
  }
}
