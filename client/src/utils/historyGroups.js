/**
 * Shared recency grouping for history surfaces (workspace drawer and library).
 * Buckets are deterministic so the same brief lands in the same group everywhere.
 */

const GROUPS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'Previous 7 days' },
  { id: 'month', label: 'Previous 30 days' },
  { id: 'older', label: 'Older' }
];

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function historyBucket(record, now = new Date()) {
  const raw = record?.updatedAt || record?.createdAt;
  if (!raw) return 'older';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return 'older';

  const today = startOfDay(now);
  const day = startOfDay(date);
  const diffDays = Math.round((today - day) / 86400000);

  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays <= 7) return 'week';
  if (diffDays <= 30) return 'month';
  return 'older';
}

export function groupHistory(records, now = new Date()) {
  const buckets = new Map(GROUPS.map((group) => [group.id, []]));
  for (const record of Array.isArray(records) ? records : []) {
    buckets.get(historyBucket(record, now)).push(record);
  }
  return GROUPS.map((group) => ({ ...group, items: buckets.get(group.id) })).filter(
    (group) => group.items.length > 0
  );
}

export function formatHistoryTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (historyBucket({ updatedAt: value }, now) === 'today') {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export { GROUPS as HISTORY_GROUPS };
