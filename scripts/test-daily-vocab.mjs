import assert from 'node:assert/strict'
import { availableSemesterWords, selectSemesterWords } from '../lib/semester-vocab.mjs'

const date = '2026-10-30'
const terms = availableSemesterWords(date).slice(0, 20).map((w, i) => ({ id: i + 1, word: w.word, topic: '2026秋课本' }))
const learned = terms.slice(0, 12).map(w => ({ word_id: w.id, correct: true, date: '2026-10-29' }))
const daily = selectSemesterWords(terms, learned, date, 10, () => 0, true)
assert.equal(daily.newWords.length, 5)
assert.equal(daily.reviewWords.length, 10)
assert.ok(daily.newWords.every(w => w.id > 12))
assert.ok(daily.reviewWords.every(w => w.id <= 12))
assert.equal(new Set([...daily.newWords, ...daily.reviewWords].map(w => w.id)).size, 15)
const anotherDraw = selectSemesterWords(terms, learned, date, 10, () => 0.9, true)
assert.notDeepEqual(daily.reviewWords.map(w => w.id), anotherDraw.reviewWords.map(w => w.id))
// A shortage in either category must not increase the other category's quota.
const shortage = selectSemesterWords(terms.slice(0, 14), learned, date, 10, () => 0, true)
assert.equal(shortage.newWords.length, 2)
assert.equal(shortage.reviewWords.length, 10)
const reviewOnly = selectSemesterWords(terms.slice(0, 12), learned, date, 10, () => 0, true)
assert.equal(reviewOnly.newWords.length, 0)
assert.equal(reviewOnly.reviewWords.length, 10)
const noHistory = selectSemesterWords(terms, [], date, 10, () => 0, true)
assert.equal(noHistory.newWords.length, 5)
assert.equal(noHistory.reviewWords.length, 0)
// Extra groups retain their existing ten-word selection.
assert.equal(selectSemesterWords(terms, [], date).newWords.length, 10)

// Neither daily tasks nor extra groups may fill review slots from other textbooks.
const mixed = [...terms, { id: 100, word: 'legacy', topic: '外研教材' }]
for (const isDaily of [false, true]) {
  const scoped = selectSemesterWords(mixed, [], date, 20, () => 0, isDaily)
  assert.equal(scoped.reviewWords.length, 0)
  assert.ok([...scoped.newWords, ...scoped.reviewWords].every(w => w.topic === '2026秋课本'))
}

const { dailyVocabProgress } = await import('../lib/daily-vocab.mjs')
const session = { date, review_word_ids: [1, 2, 3, 4, 5], new_word_ids: [11, 12, 13, 14, 15] }
const attempt = (word_id, kind = 'review', correct = true, day = date) => ({ date: day, word_id, kind, correct })
const reviews = session.review_word_ids.map(id => attempt(id))
assert.deepEqual(dailyVocabProgress(session, []), { reviewPassed: false, newPassed: false })
assert.equal(dailyVocabProgress(session, [...reviews.slice(0, 4), attempt(5, 'review', false)]).reviewPassed, false)
assert.equal(dailyVocabProgress(session, [...reviews.slice(0, 4), attempt(5, 'new')]).reviewPassed, false)
assert.equal(dailyVocabProgress(session, [...reviews.slice(0, 4), attempt(5, 'review', true, '2026-10-29')]).reviewPassed, false)
assert.equal(dailyVocabProgress(session, Array(5).fill(attempt(1))).reviewPassed, false)
assert.deepEqual(dailyVocabProgress(session, reviews), { reviewPassed: true, newPassed: false })
assert.deepEqual(dailyVocabProgress(session, [...reviews, ...session.new_word_ids.map(id => attempt(id, 'new'))]), { reviewPassed: true, newPassed: true })
assert.deepEqual(dailyVocabProgress({ date, review_word_ids: [], new_word_ids: [] }, []), { reviewPassed: true, newPassed: true })
console.log('daily vocabulary quotas and unlock tests passed')

const { historicalVocabStatus } = await import('../lib/daily-vocab.mjs')
const history = [{ date: '2026-11-02', completed: true }, { date: '2026-11-01', completed: false }]
assert.equal(historicalVocabStatus(history, '2026-11-02'), true)
assert.equal(historicalVocabStatus(history, '2026-11-01'), false)
assert.equal(historicalVocabStatus(history, '2026-10-31'), false)
assert.equal(historicalVocabStatus(null, '2026-11-02'), null)
console.log('historical vocabulary completion tests passed')

const { vocabularyStreak, buildVocabCalendar } = await import('../lib/daily-vocab.mjs')
const completed = ['2026-11-03', '2026-11-02', '2026-11-01', '2026-10-30']
assert.equal(vocabularyStreak(completed, '2026-11-03', true), 4)
assert.equal(vocabularyStreak(completed.slice(1), '2026-11-03', true), 3)
assert.equal(vocabularyStreak(completed.slice(1), '2026-11-03', false), 0)
assert.equal(vocabularyStreak(completed, '2026-10-31', false), 1)
assert.equal(vocabularyStreak(['2027-01-01', '2026-12-31'], '2027-01-01', true), 2)
assert.equal(vocabularyStreak([], '2026-11-03', true), 0)
const longRun = Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(2026, 10, 3 - i)).toISOString().slice(0, 10))
assert.equal(vocabularyStreak(longRun, '2026-11-03', true), 35)
console.log('vocabulary streak tests passed')

// 周五至周日只完成一天，也能接续周四和周一；次数只计实际完成日.
const friday = '2026-11-20', saturday = '2026-11-21', sunday = '2026-11-22', monday = '2026-11-23'
assert.equal(vocabularyStreak([friday, saturday, monday], monday), 3)
assert.equal(vocabularyStreak([friday, sunday, monday], monday), 3)
assert.equal(vocabularyStreak([friday, saturday, sunday, monday], monday), 4)
assert.equal(vocabularyStreak([friday, monday], monday), 2)
assert.equal(vocabularyStreak([friday], saturday, true), 1)
assert.equal(vocabularyStreak([friday], sunday, true), 1)
assert.equal(vocabularyStreak([friday], sunday), 1)
assert.equal(vocabularyStreak([friday, saturday], sunday, true), 2)
assert.equal(vocabularyStreak([friday, saturday], monday, true), 2)
assert.equal(vocabularyStreak([sunday, monday], monday), 2)
assert.equal(vocabularyStreak([friday, sunday, monday], monday, false, [saturday]), 2)
// 历史周六不能把周日的完成次数提前算进去。
assert.equal(vocabularyStreak([friday, sunday], saturday), 1)
assert.equal(vocabularyStreak(['2026-12-31','2027-01-01','2027-01-03','2027-01-04'], '2027-01-04'), 4)
console.log('weekend vocabulary continuity tests passed')

const thursday = '2026-11-19'
for (const weekendDay of [friday, saturday, sunday]) {
  assert.equal(vocabularyStreak([thursday, weekendDay, monday], monday), 3)
}
assert.equal(vocabularyStreak([thursday, monday], monday), 1)
assert.equal(vocabularyStreak([thursday], friday, true), 1)
assert.equal(vocabularyStreak([thursday], sunday, true), 1)
assert.equal(vocabularyStreak([thursday], sunday), 0)
assert.equal(vocabularyStreak([thursday, friday], monday, true), 2)
assert.equal(vocabularyStreak([thursday, saturday, sunday, monday], monday), 4)
console.log('Friday to Sunday vocabulary continuity tests passed')

// 元旦按首页的假期作业周期算，假期内只需一次，1 月 4 日重新要求打卡。
const holiday = ['2026-12-31','2027-01-01','2027-01-02','2027-01-03']
const before = Array.from({length:20},(_,i)=>new Date(Date.parse('2026-12-30')-i*86400000).toISOString().slice(0,10))
const { holidays, workdays } = buildVocabCalendar([
  {name:'元旦',start_date:'2027-01-01',end_date:'2027-01-03'},
  {name:'春节',start_date:'2027-02-05',end_date:'2027-02-13'},
  {name:'清明节',start_date:'2027-04-03',end_date:'2027-04-05'},
  {name:'端午节',start_date:'2027-06-09',end_date:'2027-06-09'},
  {name:'暑假',start_date:'2027-07-01',end_date:'2027-08-31'},
  {name:'秋假',start_date:'2027-09-01',end_date:'2027-09-03'},
  {name:'停用',start_date:'2027-09-13',end_date:'2027-09-14',is_disabled:true},
  {name:'国庆节',start_date:'2027-10-01',end_date:'2027-10-07'}
], [{date:'2027-09-30'},{date:'2027-04-04',is_disabled:true}],
[{name:'2027寒假',start_date:'2027-01-25',end_date:'2027-02-15'}])
const streak = (days,date,pending=false) => vocabularyStreak(days,date,pending,workdays,holidays)
for (const day of holiday) {
  assert.equal(streak(before, day, true),20)
  assert.equal(streak([...before,day], '2027-01-03', true),21)
  assert.equal(streak([...before,day], '2027-01-04', true),21)
  assert.equal(streak([...before,day,'2027-01-04'], '2027-01-04'),22)
}
assert.equal(streak(before, '2027-01-04', true),0)
assert.equal(streak([...before,'2027-01-03'], '2027-01-01', true),20)
assert.deepEqual(holidays.get('2027-01-01').dates,holiday)
for (const day of ['2027-02-06','2027-07-12','2027-08-31','2027-09-14','2027-09-30']) {
  assert.equal(holidays.has(day),false)
}
assert.equal(holidays.get('2027-09-01').label,'秋假')
assert.equal(holidays.get('2027-10-07').dates.length,7)
assert.deepEqual(holidays.get('2027-06-09').dates,['2027-06-08','2027-06-09'])
assert.equal(streak(['2027-04-01'],'2027-04-05',true),1)
assert.equal(streak(['2027-04-01'],'2027-04-06',true),0)
assert.equal(streak(['2027-04-01','2027-04-03','2027-04-06'],'2027-04-06'),3)
assert.equal(streak(['2027-06-07','2027-06-09'],'2027-06-10',true),2)
assert.equal(streak(['2027-07-05','2027-07-07'],'2027-07-07'),1)
// 秋假在周五结束，连续打卡不再额外要求周六、周日补一次。
assert.equal(streak(['2027-09-03','2027-09-06'],'2027-09-06'),2)
assert.equal(streak(['2027-09-01','2027-09-05','2027-09-06'],'2027-09-06'),3)
assert.equal(streak(['2027-09-05','2027-09-06'],'2027-09-06'),2)
console.log('short holiday and school vacation tests passed')
