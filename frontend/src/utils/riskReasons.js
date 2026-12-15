// Derives the human-readable risk reasons from an appointment's `factors`.
// Kept tiny and shared so the table's expand row and the card stay in sync.
export function getRiskReasons(item) {
  const f = item?.factors || {};
  const out = [];

  if (f.priorNoShowCount) {
    out.push({
      text: `${f.priorNoShowCount} prior no-show${f.priorNoShowCount > 1 ? 's' : ''}`,
      color: 'error',
    });
  }
  if (f.priorCancelledCount) {
    out.push({
      text: `${f.priorCancelledCount} prior cancel${f.priorCancelledCount > 1 ? 's' : ''}`,
      color: 'warning',
    });
  }
  // Only surface "no reminder" when it's actually timely to act.
  if (f.remindersSent === 0 && (f.hoursUntil ?? Infinity) <= 48) {
    out.push({ text: 'No reminder sent', color: 'grey' });
  }
  if ((f.hoursUntil ?? Infinity) <= 24) {
    out.push({ text: 'Within 24h', color: 'warning' });
  }

  return out;
}