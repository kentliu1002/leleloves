import { vocabDates } from './daily-vocab.mjs'
import { isWork } from './task-view.mjs'
// 单词积分先记为待发放；同一作业周期的其他作业全部完成后再计入总分。
export async function releaseVocabPoints(db, date) {
  const dates = vocabDates(date)
  const start = `${dates[0]}T00:00:00+08:00`
  const next = new Date(Date.parse(start) + dates.length * 86400000).toISOString()
  const { data: rows, error } = await db.from('homework')
    .select('id,is_completed,submit_type').gte('created_at', start).lt('created_at', next)
  if (error) throw error
  const homework = rows?.filter(isWork)
  if (!homework?.length || homework.some(item => !item.is_completed)) return false

  const { data: pending, error: pendingError } = await db.from('points_log')
    .select('id,source').in('date', dates).eq('points', 0).in('source', ['vocab_bonus', 'vocab_extra'])
  if (pendingError) throw pendingError
  for (const item of pending || []) {
    const reason = item.source === 'vocab_bonus' ? '附加任务：完成英语单词学习 +1' : '附加任务：额外背单词一组 +1'
    const { error: updateError } = await db.from('points_log').update({ points: 1, reason }).eq('id', item.id).eq('points', 0)
    if (updateError) throw updateError
  }
  return true
}
