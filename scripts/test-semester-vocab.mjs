import assert from 'node:assert/strict'
import { availableSemesterWords, dailyQuizAttempts, selectSemesterWords } from '../lib/semester-vocab.mjs'
assert.equal(availableSemesterWords('2026-09-13').length, 31)
assert.equal(availableSemesterWords('2026-09-14').length, 37)
assert.equal(availableSemesterWords('2026-09-20').length, 71)
assert.equal(availableSemesterWords('2026-09-21').length, 75)
assert.equal(availableSemesterWords('2026-10-18').length, 165)
const counts = Array.from({length:7}, (_,i) => availableSemesterWords(`2026-09-${14+i}`).length - availableSemesterWords(`2026-09-${13+i}`).length)
assert.deepEqual(counts, [6,6,6,5,6,6,5])
const words=[{id:1,word:'sport',topic:'2026秋课本'},{id:2,word:'jump',topic:'2026秋课本'},{id:3,word:'wash',topic:'2026秋课本'},{id:4,word:'apple',topic:'旧词'}]
let picked=selectSemesterWords(words,[],'2026-09-13',2,()=>0)
assert.deepEqual(picked.newWords.map(w=>w.id),[1,2])
assert.equal(picked.reviewWords.length,0)
picked=selectSemesterWords(words,[{word_id:1,correct:false,date:'2026-09-13'},{word_id:2,correct:true,date:'2026-09-01'}],'2026-09-13',3,()=>0)
assert.deepEqual(picked.newWords.map(w=>w.id),[1,2])
assert.deepEqual(picked.reviewWords.map(w=>w.id),[])
picked=selectSemesterWords(words,[{word_id:1,correct:true,date:'2026-09-13'},{word_id:2,correct:true,date:'2026-09-13'}],'2026-09-13',10,()=>0)
assert.equal(picked.newWords.length,0)
assert.ok(!picked.reviewWords.some(w=>w.id===3))
assert.equal(new Set(picked.reviewWords.map(w=>w.word)).size,picked.reviewWords.length)
console.log('semester scheduling tests passed')
// With Unit 1 covered, the first six Unit 2 words fill the new-word slots on Monday.
const monday=selectSemesterWords(words,[{word_id:1,correct:true,date:'2026-09-13'},{word_id:2,correct:true,date:'2026-09-13'}],'2026-09-14',10,()=>0)
assert.deepEqual(monday.newWords.map(w=>w.id),[3])
// Even with adversarial shuffle, the current unit precedes the previous unit.
const allPassed=words.map(w=>({word_id:w.id,correct:true,date:'2026-09-13'}))
const ranked=selectSemesterWords(words,allPassed,'2026-09-14',4,()=>0)
assert.equal(ranked.reviewWords[0].word,'wash')
assert.deepEqual(new Set(ranked.reviewWords.slice(1,3).map(w=>w.word)),new Set(['sport','jump']))
assert.equal(ranked.reviewWords.length,3)
assert.deepEqual(selectSemesterWords(words,allPassed,'2026-09-14',1,()=>0).reviewWords.map(w=>w.word),['wash'])

const today = '2026-12-29'
const terms = availableSemesterWords(today).slice(0, 20).map((w, i) => ({ ...w, id: i + 1, topic: '2026秋课本' }))
const studied = terms.map(w => ({ word_id: w.id, date: '2026-10-01', kind: 'new', correct: true }))
const review = (word_id, correct, date = '2026-12-26', time = '19:00:00') =>
  ({ word_id, date, kind: 'review', correct, created_at: `${date}T${time}+08:00` })
const draw = (attempts, random = () => 0, pool = terms) =>
  selectSemesterWords(pool, [...studied, ...attempts], today, 10, random, true).reviewWords.map(w => w.id)

// Six previously missed words and four other words, even after same-day corrections.
const misses = terms.slice(10).flatMap(w => [review(w.id, true, '2026-12-26', '19:01:00'), review(w.id, false)])
const ids = draw(misses)
assert.equal(ids.filter(id => id > 10).length, 6)
assert.equal(ids.length, 10)
assert.equal(new Set(ids).size, 10)
assert.notDeepEqual(ids.slice(0, 6), ids.filter(id => id > 10))
assert.notDeepEqual(new Set(draw(misses, () => 0.95)), new Set(ids))

// A later successful first response retires a miss. Same-day retries, new-word and future attempts do not.
const corrected = terms.slice(10, 18).map(w => review(w.id, true, '2026-12-27'))
const partial = draw([...corrected, ...misses, { ...review(19, true, '2026-12-27'), kind: 'new' }, review(20, true, today)])
assert.equal(partial.length, 10)
assert.deepEqual(new Set(partial.filter(id => id > 18)), new Set([19, 20]))
assert.deepEqual(new Set(draw([...corrected, ...misses], () => 0.95)), new Set([1,2,3,4,5,6,7,8,19,20]))
// When only two non-missed words remain, take eight weak words without duplicates.
const shortage = draw(terms.slice(2).map(w => review(w.id, false)))
assert.equal(new Set(shortage).size, 10)
assert.ok(shortage.includes(1) && shortage.includes(2))
assert.equal(draw(misses, () => 0, terms.slice(0, 4)).length, 4)

const daily = { date: '2026-12-26', review_word_ids: [1, 2], completed_at: '2026-12-26T11:02:00Z' }
const first = { ...review(1, false), id: 1 }
const retry = { ...review(1, true), id: 2 }
const second = review(2, true, daily.date, '19:02:00')
const mixed = [second, retry, first, review(1, false, daily.date, '19:03:00'), review(3, true),
  { ...first, kind: 'new' }, review(1, true, '2026-12-25')]
assert.deepEqual(dailyQuizAttempts(daily, mixed, 'review'), [first, retry, second])
assert.equal(dailyQuizAttempts({ ...daily, completed_at: null }, mixed, 'review').length, 4)
// Only first answers from assigned daily reviews affect the next draw, even with extra practice.
const sessions = new Map([[daily.date, { ...daily, review_word_ids: [19, 20] }]])
const scoped = selectSemesterWords(terms, [...studied, ...misses, review(20, true, '2026-12-27')],
  today, 10, () => 0.95, true, sessions)
assert.deepEqual(new Set(scoped.reviewWords.map(w => w.id)), new Set([1, 2, 3, 4, 5, 6, 7, 8, 19, 20]))
console.log('daily review prioritization and first-answer scope tests passed')
