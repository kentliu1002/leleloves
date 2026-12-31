import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import * as progress from '../lib/daily-vocab.mjs'
import * as semesterVocab from '../lib/semester-vocab.mjs'
import * as points from '../lib/vocab-points.mjs'

const require = createRequire(import.meta.url)
const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const reviews = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, word: `old${index + 1}`, topic: '2026秋课本' }))
const newWords = [11, 12, 13, 14, 15].map(id => ({ id, word: `new${id}`, topic: '2026秋课本' }))
const session = () => ({ date, review_word_ids: reviews.map(w => w.id), new_word_ids: newWords.map(w => w.id), completed_at: null })
const rows = { holidays: [], recurring_homework: [], workday_overrides: [], vocab_daily: [], vocab_attempts: [], vocabulary: [...reviews, ...newWords], points_log: [], homework: [{ id: 1, created_at: `${date}T09:00:00+08:00`, is_completed: true }] }
let groupSelections = 0
const db = {
  from(table) {
    let filters = [], operation = 'select', payload, start = 0, end
    const result = () => {
      const matches = row => filters.every(test => test(row))
      if (operation === 'insert') rows[table].push({ id: rows[table].length + 1, ...payload })
      const selected = rows[table].filter(matches)
      if (operation === 'update') selected.forEach(row => Object.assign(row, payload))
      return { data: selected.slice(start, end), error: null }
    }
    const query = {
      select() { return query },
      order() { return query },
      range(from, to) { start = from; end = to + 1; return query },
      eq(key, value) { filters.push(row => row[key] === value); return query },
      in(key, values) { filters.push(row => values.includes(row[key])); return query },
      limit() { return query },
      gte(key, value) { filters.push(row => row[key] >= value); return query },
      lt(key, value) { filters.push(row => row[key] < value); return query },
      insert(value) { operation = 'insert'; payload = value; return query },
      update(value) { operation = 'update'; payload = value; return query },
      async single() { const r = result(); return { ...r, data: r.data[0] || null } },
      async maybeSingle() { return query.single() },
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject) }
    }
    return query
  }
}
function loadRoute(name) {
  const source = readFileSync(new URL(`../app/api/${name.startsWith('homework/') ? name : `vocab/${name}`}/route.ts`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } })
  const module = { exports: {} }
  const dependencies = id => {
    if (id === '@supabase/supabase-js') return { createClient: () => db }
    if (id === '@vercel/functions') return { waitUntil() {} }
    if (id.endsWith('/daily-vocab.mjs')) return progress
    if (id.endsWith('/vocab-points.mjs')) return points
    if (id.endsWith('/semester-vocab.json')) return { default: { topic: '2026秋课本' } }
    if (id.endsWith('/semester-vocab.mjs')) return { ...semesterVocab, getSemesterGroup: async (_, day, daily) => {
      assert.equal(day, date)
      assert.equal(daily, true)
      groupSelections++
      return { newWords, reviewWords: reviews }
    } }
    return require(id)
  }
  new Function('require', 'module', 'exports', outputText)(dependencies, module, module.exports)
  return module.exports
}
const { GET } = loadRoute('today')
const { POST } = loadRoute('complete')
const { POST: extraPost } = loadRoute('extra')
const { POST: homeworkPost } = loadRoute('homework/complete')
let response = await GET()
assert.equal(response.status, 200)
let body = await response.json()
assert.deepEqual(body.reviewWords, reviews)
assert.equal(body.reviewPassed, false)
assert.deepEqual(body.newWords, [])
assert.equal(rows.vocab_daily.length, 1)
assert.equal((await POST()).status, 403)
assert.equal(rows.points_log.length, 0)
assert.equal(rows.vocab_daily[0].completed_at, null)
rows.vocab_attempts = reviews.slice(0, 9).map(w => ({ date, word_id: w.id, kind: 'review', correct: true }))
body = await (await GET()).json()
assert.equal(body.reviewPassed, false)
assert.deepEqual(body.reviewWords, reviews)
assert.equal(groupSelections, 1)
rows.vocab_attempts.push({ date, word_id: 10, kind: 'review', correct: true })
body = await (await GET()).json()
assert.equal(body.reviewPassed, true)
assert.deepEqual(body.newWords, newWords)
assert.equal(rows.vocab_daily.length, 1)
assert.equal((await POST()).status, 403)
rows.vocab_attempts.push(...newWords.map(w => ({ date, word_id: w.id, kind: 'new', correct: true })))
rows.homework[0].is_completed = false
assert.equal((await POST()).status, 200)
assert.equal(rows.points_log.length, 1)
assert.equal(rows.points_log[0].points, 0)
assert.equal((await extraPost()).status, 200)
assert.deepEqual(rows.points_log.map(r => r.points), [0, 0])
assert.equal((await POST()).status, 200)
assert.equal(rows.points_log.length, 2)
const completion = await homeworkPost(new Request('https://example.test/api/homework/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 1 }) }))
assert.equal(completion.status, 200)
assert.deepEqual(rows.points_log.map(r => r.points), [1, 1])
assert.equal((await POST()).status, 200)
assert.deepEqual(rows.points_log.map(r => r.points), [1, 1])
assert.equal((await (await GET()).json()).completedToday, true)
// Old, unfinished ten-new-word sessions adopt the new quotas once.
rows.vocab_daily = [{ ...session(), new_word_ids: Array.from({ length: 10 }, (_, i) => i + 11), review_word_ids: [] }]
rows.vocab_attempts = []
body = await (await GET()).json()
assert.deepEqual(body.reviewWords, reviews)
assert.equal(body.newWords.length, 0)
assert.equal(rows.vocab_daily[0].new_word_ids.length, 5)
// Cached, unfinished sessions must also stop serving words from another textbook.
rows.vocabulary.push({ id: 100, word: 'legacy', topic: '外研教材' })
rows.vocab_daily = [{ ...session(), review_word_ids: [100, 2, 3, 4, 5] }]
body = await (await GET()).json()
assert.ok(body.reviewWords.every(w => w.topic === '2026秋课本'))
assert.deepEqual(rows.vocab_daily[0].review_word_ids, reviews.map(w => w.id))
// Keep the review list for a daily task already assigned under the five-word quota.
rows.vocab_daily = [{ ...session(), review_word_ids: [1, 2, 3, 4, 5], new_word_ids: [] }]
const selectionsBeforeExisting = groupSelections
assert.deepEqual((await (await GET()).json()).reviewWords, reviews.slice(0, 5))
rows.vocab_daily[0].completed_at = 'already completed'
body = await (await GET()).json()
assert.equal(body.completedToday, true)
assert.deepEqual(body.reviewWords, reviews.slice(0, 5))
assert.equal(groupSelections, selectionsBeforeExisting)
// With no new words assigned, all ten reviews are required to complete the day.
rows.vocab_daily = [{ ...session(), new_word_ids: [] }]
rows.vocab_attempts = reviews.slice(0, 9).map(w => ({ date, word_id: w.id, kind: 'review', correct: true }))
assert.equal((await POST()).status, 403)
rows.vocab_attempts.push({ date, word_id: 10, kind: 'review', correct: true })
assert.equal((await POST()).status, 200)
assert.equal((await (await GET()).json()).completedToday, true)
console.log('daily vocabulary API lock, reload, migration and completion tests passed')

// Each hint or skip belongs to a single failed review. Retried requests must not create attempts.
const attempt = loadRoute('attempt')
const submit = async (id, correct, trackReview = true, kind = 'review') =>
  (await attempt.POST({ json: async () => ({ wordId: id, kind, correct, attempt_no: 1, trackReview }) })).json()
const action = (token, action) => attempt.PATCH({ json: async () => ({ token, action }) })
rows.vocab_daily = [session()]
rows.vocab_attempts = []
const wrong = await submit(1, false)
assert.ok(wrong.token, 'failed daily review returns an action token')
assert.equal((await action(wrong.token, 'correct')).status, 400)
assert.equal((await action(null, 'hint')).status, 400)
assert.equal((await action(wrong.token, 'hint')).status, 200)
await action(wrong.token, 'hint')
await action(wrong.token, 'skip')
assert.equal(rows.vocab_attempts[0].review_action, 'hint')
assert.equal(rows.vocab_attempts[0].correct, false)
assert.equal(rows.vocab_attempts.length, 1)
assert.equal((await POST()).status, 403)
const again = await submit(1, false)
await action(again.token, 'skip')
assert.equal(rows.vocab_attempts[1].review_action, 'skip')
assert.ok(!(await submit(1, true)).token)
await submit(2, true)
await submit(3, false)
assert.ok(!(await submit(11, false, false, 'new')).token)
assert.ok(!(await submit(99, false, false)).token)
console.log('daily vocabulary action tests passed')

// A reload can reset attempt_no, and voluntary practice may repeat an assigned word.
const stats = loadRoute('stats')
const dayBefore = n => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0, 10)
rows.workday_overrides = []
rows.vocab_daily.push({ ...session(), date: dayBefore(1), completed_at: dayBefore(1) + 'T12:00:00Z' },
  { ...session(), date: dayBefore(2) }, { ...session(), date: dayBefore(14) })
rows.vocab_daily.reverse() // readVocabRows requests ascending date order
rows.vocab_attempts.push(
  { date: dayBefore(1), created_at: dayBefore(1) + 'T11:00:00Z', kind: 'review', word_id: 1, correct: false, attempt_no: 1 },
  { date: dayBefore(1), created_at: dayBefore(1) + 'T11:01:00Z', kind: 'review', word_id: 1, correct: true, attempt_no: 2 },
  { date: dayBefore(1), created_at: dayBefore(1) + 'T13:00:00Z', kind: 'review', word_id: 2, correct: true, attempt_no: 1 }
)
rows.vocab_attempts.unshift(...Array.from({ length: 1000 }, () => ({ date: dayBefore(30), kind: 'new', word_id: 101, correct: true })))
const report = await (await stats.GET()).json()
assert.equal(report.today, date)
assert.equal(report.recentDays.length, 3)
assert.deepEqual(report.recentDays[0].reviewStats, {
  attempted: 3, firstCorrect: 1, passed: 2, hints: 1, skips: 1, missedWords: ['old1','old3']
})
assert.deepEqual(report.recentDays[1].reviewStats, {
  attempted: 1, firstCorrect: 0, passed: 1, hints: null, skips: null, missedWords: ['old1']
})
assert.equal(report.recentDays[2].reviewStats.attempted, 0)
assert.equal(report.reviewFirstTotal, 4)
assert.equal(report.reviewFirstAcc, 25)
assert.equal(report.streaks[date], 1)
assert.ok(!JSON.stringify(report).includes(wrong.token))
console.log('daily vocabulary reporting, historical compatibility and paging tests passed')
const finish = (id, fields={})=> homeworkPost(new Request('https://example.test/api/homework/complete',{method:'POST',body:JSON.stringify({id,...fields})}))
rows.homework.push({id:99,submit_type:'print',task_meta:{},is_completed:false,created_at:date})
assert.equal((await finish(99)).status,400)
assert.equal(rows.homework.at(-1).is_completed,false)
rows.homework.push({id:100,submit_type:'notice',is_completed:false,created_at:date})
assert.equal((await finish(100)).status,200)
assert.equal(rows.homework.at(-1).is_completed,true)
const undo=id=>homeworkPost(new Request('https://example.test/api/homework/complete',{method:'POST',body:JSON.stringify({id,undo:true})}))
assert.equal((await undo(100)).status,200)
assert.equal(rows.homework.at(-1).is_completed,false)
assert.equal((await undo(99)).status,400)

// 学生明确确认后，各种作业均可无附件打卡，重复点击不改变完成时间。
for (const kind of ['photo','audio','print','suggest','offline']) {
  const row = {id:kind,submit_type:kind,task_meta:{},is_completed:false,created_at:date}
  rows.homework.push(row)
  assert.equal((await finish(kind,{confirmed:true})).status,200,kind)
  assert.equal(row.is_completed,true)
  assert.ok(row.completed_at)
  assert.ok(!row.proof_image)
  const completedAt = row.completed_at
  assert.equal((await finish(kind,{confirmed:true})).status,200)
  assert.equal(row.completed_at,completedAt)
}
rows.homework.push({id:'ref',submit_type:'reference',is_completed:false})
assert.equal((await finish('ref',{confirmed:true})).status,400)
assert.equal((await finish(99,{confirmed:true,proof_urls:['https://example.test/invalid']})).status,400)
assert.equal(rows.homework.find(r=>r.id===99).is_completed,false)

// 强制使用北京时间跨年，防止测试只在元旦当天有效。
rows.holidays = [{name:'元旦',start_date:'2027-01-01',end_date:'2027-01-03'}]
const realNow = Date.now
try {
  Date.now = () => Date.parse('2027-01-03T12:00:00+08:00')
  rows.vocab_daily = [{ ...session(),date:'2026-12-30',completed_at:'2026-12-30T08:00:00Z' },
    { ...session(),date:'2026-12-31' },{ ...session(),date:'2027-01-01',completed_at:'2027-01-01T08:00:00Z' }]
  rows.vocab_attempts = []
  rows.points_log = [{id:1,date:'2027-01-01',source:'vocab_bonus',points:0}]
  rows.homework = [{id:1,created_at:'2026-12-31T10:00:00+08:00',is_completed:false}]
  assert.equal((await (await GET()).json()).completedToday,true)
  assert.equal(rows.vocab_daily.length,3)
  const holidayStats = await (await stats.GET()).json()
  assert.equal(holidayStats.todayStatus.completed,true)
  assert.equal(holidayStats.streaks['2027-01-03'],2)
  assert.equal((await POST()).status,200)
  assert.equal(rows.points_log.length,1)
  assert.equal(rows.points_log[0].points,0)
  assert.equal((await extraPost()).status,200)
  assert.equal((await finish(1)).status,200)
  assert.deepEqual(rows.points_log.map(x=>x.points),[1,1])
  assert.equal((await POST()).status,200)
  assert.equal(rows.points_log.length,2)
  Date.now = () => Date.parse('2027-01-04T00:00:00+08:00')
  assert.equal((await extraPost()).status,403)
  assert.equal((await stats.GET()).status,200)
  assert.equal((await (await stats.GET()).json()).todayStatus.completed,false)
} finally { Date.now=realNow }

// 四个可选打卡日均可从 20 接到 21，后续访问不能再生成必做任务或积分。
for (const picked of ['2026-12-31','2027-01-01','2027-01-02','2027-01-03']) {
  try {
    Date.now = () => Date.parse(picked+'T12:00:00+08:00')
    rows.vocab_daily = Array.from({length:20},(_,i)=>({
      ...session(), date:new Date(Date.parse('2026-12-30')-i*86400000).toISOString().slice(0,10), completed_at:'done'
    })).reverse()
    rows.vocab_daily.push({...session(),date:picked,new_word_ids:[]})
    rows.points_log=[]
    rows.homework=[]
    rows.vocab_attempts=[]
    assert.equal((await (await stats.GET()).json()).streaks[picked],20)
    assert.equal((await POST()).status,403)
    rows.vocab_attempts=reviews.map(w=>({date:picked,word_id:w.id,kind:'review',correct:true}))
    assert.equal((await POST()).status,200)
    Date.now = () => Date.parse('2027-01-03T23:59:59+08:00')
    const state=await (await GET()).json()
    assert.ok(state.completedToday && state.holidayLabel==='元旦假期')
    assert.equal((await POST()).status,200)
    assert.equal(rows.points_log.length,1)
    assert.equal(rows.points_log[0].date,picked)
    assert.equal(rows.vocab_daily.length,21)
    Date.now = () => Date.parse('2027-01-04T00:00:00+08:00')
    const after=await (await stats.GET()).json()
    assert.equal(after.streaks['2027-01-04'],21)
    assert.equal(after.streaks['2026-12-31'],picked==='2026-12-31'?21:20)
  } finally { Date.now=realNow }
}

// 自动读取其他节日，跨日复用同一次打卡，寒暑假固定作业优先。
try {
  Date.now = () => Date.parse('2027-05-05T12:00:00+08:00')
  rows.holidays = [{name:'劳动节',start_date:'2027-05-01',end_date:'2027-05-05',source:'government'}]
  rows.vocab_daily = [{...session(),date:'2027-04-30',completed_at:'done'}]
  rows.homework = [{id:1,created_at:'2027-05-04T10:00:00+08:00',is_completed:true}]
  rows.points_log = []
  const task = await (await GET()).json()
  assert.equal(task.holidayLabel,'劳动节假期')
  assert.equal(task.completedToday,true)
  assert.equal((await POST()).status,200)
  assert.equal((await POST()).status,200)
  assert.deepEqual(rows.points_log.map(x=>[x.date,x.points]),[['2027-04-30',1]])
  const result = await (await stats.GET()).json()
  assert.equal(result.streaks['2027-05-05'],1)
  assert.equal(result.holidays['2027-05-02'].completed,true)
  assert.equal(result.recentDays.length,1)
  rows.recurring_homework = [{name:'寒假',start_date:'2027-04-29',end_date:'2027-05-06',enabled:true}]
  assert.equal((await (await stats.GET()).json()).todayStatus.completed,false)
  assert.equal((await extraPost()).status,403)
} finally { Date.now=realNow }
