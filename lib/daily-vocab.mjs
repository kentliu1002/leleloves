import { mergeCalendarRows } from './china-calendar-sync.mjs'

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

function shift(value, days) {
  const day = new Date(value + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

export function buildVocabCalendar(rows, overrides, recurring) {
  const breaks = mergeCalendarRows(rows, 'holiday')
  const workdays = mergeCalendarRows(overrides, 'workday').map(row => row.date)
  const longBreak = row => /寒假|暑假|寒暑假/.test(row.name)
  const vacations = [...breaks, ...recurring].filter(longBreak)
  const excluded = day => workdays.includes(day) ||
    vacations.some(row => row.start_date <= day && day <= row.end_date)
  const holidays = new Map()
  // 与作业周期一致，包含放假前一天。寒暑假和调休上课日不能并入短假。
  for (const row of breaks.sort((a, b) => a.start_date.localeCompare(b.start_date))) {
    if (longBreak(row)) continue
    const label = /假期?$/.test(row.name) ? row.name : row.name + '假期'
    const start = excluded(row.start_date) ? row.start_date : shift(row.start_date, -1)
    let period
    for (let day = start; day <= row.end_date; day = shift(day, 1)) {
      if (excluded(day)) {
        period = null
        continue
      }
      if (holidays.has(day)) {
        period = holidays.get(day)
        continue
      }
      period ||= { label, dates: [] }
      period.dates.push(day)
      holidays.set(day, period)
    }
  }
  return { holidays, workdays }
}

export async function loadVocabCalendar(db) {
  const results = await Promise.all([
    db.from('holidays').select('name,start_date,end_date,source,is_disabled'),
    db.from('workday_overrides').select('date,source,is_disabled'),
    db.from('recurring_homework').select('name,start_date,end_date').eq('enabled', true)
  ])
  for (const { error } of results) if (error) throw error
  return buildVocabCalendar(results[0].data, results[1].data, results[2].data)
}

export async function vocabPeriod(db, date) {
  const { holidays } = await loadVocabCalendar(db)
  return holidays.get(date) || { dates: [date], label: null }
}

export async function requiredSession(db, date) {
  const { dates, label } = await vocabPeriod(db, date)
  const { data, error } = await db.from('vocab_daily').select('*').in('date', dates.filter(day => day <= date))
  if (error) throw error
  const daily = data.find(row => row.completed_at) || data.find(row => row.date === date)
  return { daily, dates, holidayLabel: label }
}

export function historicalVocabStatus(recentDays, date) {
  return recentDays ? recentDays.some(day => day.date === date && day.completed) : null
}

export function vocabularyStreak(completedDates, date, allowYesterday = false, workdays = [], holidays = new Map()) {
  const completed = new Set(completedDates)
  const overrides = new Set(workdays)
  let cursor = date
  let count = 0
  while (true) {
    let dates = holidays.get(cursor)?.dates
    const weekday = new Date(cursor + 'T00:00:00Z').getUTCDay()
    if (!dates && (weekday === 5 || weekday === 6 || weekday === 0)) {
      const friday = shift(cursor, weekday === 0 ? -2 : 5 - weekday)
      const weekend = [friday, shift(friday, 1), shift(friday, 2)]
      if (!overrides.has(weekend[1]) && !overrides.has(weekend[2])) {
        // 与短假重叠的周末由短假判断是否连续，其余日只累计实际打卡。
        if (weekend.some(day => day <= date && holidays.has(day))) {
          if (completed.has(cursor)) count++
          cursor = shift(cursor, -1)
          continue
        }
        dates = weekend
      }
    }
    dates ||= [cursor]
    const done = dates.filter(day => day <= cursor && completed.has(day)).length
    if (!done && !(allowYesterday && cursor === date)) break
    count += done
    cursor = shift(dates[0], -1)
  }
  return count
}
