import type { ConversationQuota } from '@validador/shared';

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "hoy a las 3:30 p.m." or "mañana a la 1:05 p.m.", in the visitor's own time zone. */
export const formatSlotTime = (iso: string, now = new Date()): string => {
  const date = new Date(iso);
  const time = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY);
  const day = days <= 0 ? 'hoy' : days === 1 ? 'mañana' : new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric' }).format(date);
  return `${day} ${date.getHours() % 12 === 1 ? 'a la' : 'a las'} ${time}`;
};

/** True when the account has a limit and has used all of it. */
export const isExhausted = (quota: ConversationQuota | null) => quota?.remaining === 0;

/** What is left of today's allowance, or null for accounts without a limit. */
export const describeRemaining = (quota: ConversationQuota | null): string | null => {
  if (!quota || quota.limit === null || quota.remaining === null) return null;
  return `Conversaciones disponibles hoy: ${quota.remaining} de ${quota.limit}`;
};

/** Why no new conversation can start and when one can. */
export const describeExhausted = (quota: ConversationQuota, now = new Date()): string => {
  const used = quota.limit === 1 ? 'tu conversación' : `tus ${quota.limit} conversaciones`;
  if (!quota.nextAvailableAt) return `Ya usaste ${used} de hoy.`;
  // The time already ends in a period ("p.m."), so the sentence must not add another one.
  const next = `Podrás iniciar otra ${formatSlotTime(quota.nextAvailableAt, now)}`;
  return `Ya usaste ${used} de hoy. ${next}${next.endsWith('.') ? '' : '.'}`;
};
