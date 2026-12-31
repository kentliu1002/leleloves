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

export function materialView(row) {
  const meta = row.task_meta
  const seen = new Set([row.content,meta?.when,meta?.detail])
  const details = []
  for (const link of meta?.links || []) {
    for (const value of [link.source && link.title,link.when,link.detail]) {
      if (value && !seen.has(value)) {
        details.push(value)
        seen.add(value)
      }
    }
  }
  return details.join(' · ')
}
