import { tr, useLanguage } from '../lib/i18n';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock } from 'lucide-react';
import { read } from '../lib/service';
import type { ReminderResponse } from '../lib/types';

export function ReminderButton() {
  useLanguage();
  const query = useQuery({
    queryKey: ['reminders', 'badge'],
    queryFn: ({ signal }) => read<ReminderResponse>('/reminders', signal),
    refetchInterval: 30_000,
  });
  const count = query.data?.dueCount ?? 0;
  return (
    <Link
      className="icon-button notification-trigger"
      to="/reminders"
      title={tr("Pengingat")}
      aria-label={tr("Pengingat{0}", count ? `, ${count} perlu dicek` : '')}
    >
      <AlarmClock size={18} aria-hidden="true" />
      {!!count && <span className="notification-count">{count > 9 ? '9+' : count}</span>}
    </Link>
  );
}
