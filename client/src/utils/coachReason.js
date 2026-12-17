// The guide's reason for its pick, from suggestCall()'s why (utils/botEngine.js).
export function coachReason(t, pick) {
  const w = pick && pick.why;
  if (!w) return pick ? pick.reason : '';
  const lineName = (id) => (id.startsWith('row-') ? t('coach.line.row', { n: Number(id.slice(4)) + 1 })
    : id.startsWith('col-') ? t('coach.line.col', { n: Number(id.slice(4)) + 1 })
      : t(id === 'diag-main' ? 'coach.line.diagMain' : 'coach.line.diagAnti'));
  const lines = (w.lines || []).map(lineName).join(t('coach.and'));
  return t(`coach.why.${w.kind}`, { count: w.count, line: lines, lines });
}
