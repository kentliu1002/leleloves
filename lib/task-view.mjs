export const isWork = row => !['notice','relay','reference'].includes(row.submit_type)

export function splitTasks(rows) {
  const bySubject = new Map(), notices = [], work = []
  const ordered = [...rows].sort((a,b) => (a.created_at || '').localeCompare(b.created_at || '') ||
    (a.task_meta?.position || 0) - (b.task_meta?.position || 0))
  for (const item of ordered) {
    if (['notice','relay'].includes(item.submit_type)) {
      notices.push(item)
      continue
    }
    const subject = item.subject || '其它'
    if (!bySubject.has(subject)) bySubject.set(subject, { subject, tasks: [], references: [] })
    const group = bySubject.get(subject)
    if (!isWork(item)) group.references.push(item)
    else {
      group.tasks.push(item)
      work.push(item)
    }
  }
  return { groups: [...bySubject.values()], notices, work }
}
