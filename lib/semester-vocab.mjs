import curriculum from './semester-vocab.json' with { type: 'json' }

export const DAILY_NEW_WORD_LIMIT = 5
export const DAILY_REVIEW_WORD_LIMIT = 10
const DAILY_MISSED_LIMIT = 6

export function availableSemesterWords(date) {
  const days = Math.floor((Date.parse(`${date}T00:00:00+08:00`) - Date.parse(`${curriculum.nextUnitStart}T00:00:00+08:00`)) / 86400000)
  return curriculum.units.flatMap(unit => {
    if (unit.unit === 1) return unit.words
    const activeDays = Math.min(7, Math.max(0, days - (unit.unit - 2) * 7 + 1))
    return unit.words.slice(0, Math.ceil(unit.words.length * activeDays / 7))
  })
}

function byAttemptTime(a, b) {
  return Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function dailyQuizAttempts(daily, attempts, kind) {
  const assigned = new Set((kind === 'review' ? daily.review_word_ids : daily.new_word_ids) || [])
  return attempts.filter(a => a.date === daily.date && a.kind === kind && assigned.has(a.word_id) &&
    (!daily.completed_at || Date.parse(a.created_at) <= Date.parse(daily.completed_at))).sort(byAttemptTime)
}

export function firstAnswers(ordered) {
  const first = new Map()
  for (const a of ordered) if (!first.has(a.word_id)) first.set(a.word_id, a)
  return [...first.values()]
}

function shuffle(pool, random) {
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

function dailyReviews(pool, attempts, date, random, sessions) {
  const byDate = new Map()
  for (const a of attempts) {
    if (a.kind !== 'review' || a.date < curriculum.anchorDate || a.date >= date) continue
    if (!byDate.has(a.date)) byDate.set(a.date, [])
    byDate.get(a.date).push(a)
  }
  const missed = new Map()
  for (const day of [...byDate.keys()].sort()) {
    const rows = byDate.get(day)
    const daily = sessions?.get(day)
    if (sessions && !daily) continue
    const ordered = daily ? dailyQuizAttempts(daily, rows, 'review') : rows.sort(byAttemptTime)
    for (const a of firstAnswers(ordered)) {
      if (a.correct) missed.delete(a.word_id)
      else missed.set(a.word_id, { day, count: (missed.get(a.word_id)?.count || 0) + 1 })
    }
  }

  // 近两周及连续首答错误的词增加抽中机会，抽出后仍只出现一次。
  const recent = new Date(Date.parse(date) - 14 * 86400000).toISOString().slice(0, 10)
  const tickets = pool.flatMap(w => {
    const miss = missed.get(w.id)
    return miss ? Array(Math.min(miss.count, 3) + Number(miss.day >= recent)).fill(w) : []
  })
  const weak = [...new Set(shuffle(tickets, random))]
  const others = shuffle(pool.filter(w => !missed.has(w.id)), random)
  const picks = [...weak.slice(0, DAILY_MISSED_LIMIT), ...others, ...weak.slice(DAILY_MISSED_LIMIT)]
  return shuffle(picks.slice(0, DAILY_REVIEW_WORD_LIMIT), random)
}

export function selectSemesterWords(words, attempts, date, size = 10, random = Math.random, daily = false, sessions = null) {
  const available = availableSemesterWords(date)
  const termWords = new Map(words.filter(w => w.topic === curriculum.topic).map(w => [w.word, w]))
  const ordered = available.map(w => termWords.get(w.word)).filter(Boolean)
  const passed = new Set(attempts.filter(a => a.correct && a.date >= curriculum.anchorDate).map(a => a.word_id))
  const newWords = ordered.filter(w => !passed.has(w.id)).slice(0, daily ? DAILY_NEW_WORD_LIMIT : size)
  const selected = new Set(newWords.map(w => w.word.toLowerCase()))
  const reviewed = ordered.filter(w => {
    const key = w.word.toLowerCase()
    if (!passed.has(w.id) || selected.has(key)) return false
    selected.add(key)
    return true
  })
  if (daily) return { newWords, reviewWords: dailyReviews(reviewed, attempts, date, random, sessions) }

  const reviewLimit = size - newWords.length
  const unitByWord = new Map(curriculum.units.flatMap(u => u.words.map(w => [w.word, u.unit])))
  const currentUnit = Math.max(...available.map(w => unitByWord.get(w.word)))
  const pools = [
    reviewed.filter(w => unitByWord.get(w.word) === currentUnit),
    reviewed.filter(w => unitByWord.get(w.word) === currentUnit - 1)
  ]
  const reviewWords = []
  for (const pool of pools) {
    reviewWords.push(...shuffle(pool, random).slice(0, reviewLimit - reviewWords.length))
    if (reviewWords.length >= reviewLimit) break
  }
  return { newWords, reviewWords }
}

export async function readVocabRows(db, table, columns, since = null) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const query = db.from(table).select(columns).order(table === 'vocab_daily' ? 'date' : 'id')
    if (since) query.gte('date', since)
    const { data, error } = await query.range(offset, offset + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

export async function getSemesterGroup(db, date, daily = false) {
  const [words, attempts, dailies] = await Promise.all([
    readVocabRows(db, 'vocabulary', '*'),
    readVocabRows(db, 'vocab_attempts', 'id,word_id,correct,date,kind,created_at', curriculum.anchorDate),
    daily ? readVocabRows(db, 'vocab_daily', 'date,review_word_ids,completed_at', curriculum.anchorDate) : null
  ])
  if (!words.some(w => w.topic === curriculum.topic)) throw new Error('本学期词库尚未导入')
  const sessions = dailies && new Map(dailies.map(d => [d.date, d]))
  return selectSemesterWords(words, attempts, date, 10, Math.random, daily, sessions)
}
