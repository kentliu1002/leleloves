export function dailyVocabProgress(daily, attempts) {
  const passed = kind => new Set(attempts
    .filter(a => a.date === daily.date && a.kind === kind && a.correct)
    .map(a => a.word_id))
  const reviews = passed('review')
  const newWords = passed('new')
  return {
    reviewPassed: (daily.review_word_ids || []).every(id => reviews.has(id)),
    newPassed: (daily.new_word_ids || []).every(id => newWords.has(id))
  }
}

// 仅本次元旦，沿用首页从放假前一天开始的作业周期。
export const newYearDates = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']

export function vocabDates(date) {
  return newYearDates.includes(date) ? newYearDates : [date]
}

export async function requiredSession(db, date) {
  const dates = vocabDates(date).filter(day => day <= date)
  const { data, error } = await db.from('vocab_daily').select('*').in('date', dates)
  if (error) throw error
  return data.find(row => row.completed_at) || data.find(row => row.date === date)
}

export function historicalVocabStatus(recentDays, date) {
  return recentDays ? recentDays.some(day => vocabDates(date).includes(day.date) && day.completed) : null
}

export function vocabularyStreak(completedDates, date, allowYesterday = false, workdays = []) {
  const completed = new Set(completedDates)
  const overrides = new Set(workdays)
  const shift = (value, days) => {
    const day = new Date(`${value}T00:00:00Z`)
    day.setUTCDate(day.getUTCDate() + days)
    return day.toISOString().slice(0, 10)
  }
  let cursor = date
  let count = 0
  while (true) {
    if (newYearDates.includes(cursor)) {
      const done = newYearDates.filter(day => day <= date && completed.has(day)).length
      if (!done && !(allowYesterday && newYearDates.includes(date))) break
      count += done
      cursor = shift(newYearDates[0], -1)
      continue
    }
    const weekday = new Date(`${cursor}T00:00:00Z`).getUTCDay()
    if (weekday === 5 || weekday === 6 || weekday === 0) {
      const friday = shift(cursor, weekday === 0 ? -2 : 5 - weekday)
      const saturday = shift(friday, 1)
      const sunday = shift(friday, 2)
      if (!overrides.has(saturday) && !overrides.has(sunday)) {
        const done = [friday, saturday, sunday].filter(day => day <= date && completed.has(day)).length
        // 今天仍在周末时，允许等到周末结束再完成一次。
        if (!done && !(allowYesterday && date >= friday && date <= sunday)) break
        count += done
        cursor = shift(friday, -1)
        continue
      }
    }
    if (completed.has(cursor)) count++
    else if (!(allowYesterday && cursor === date)) break
    cursor = shift(cursor, -1)
  }
  return count
}
