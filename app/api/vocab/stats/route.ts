import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { vocabularyStreak, loadVocabCalendar } from '../../../../lib/daily-vocab.mjs'
import { dailyQuizAttempts, firstAnswers, readVocabRows } from '../../../../lib/semester-vocab.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET() {
  try {
    const now = Date.now() + 8 * 3600_000
    const dayAgo = (n: number) => new Date(now - n * 86400_000).toISOString().slice(0, 10)
    const today = dayAgo(0)
    const [all, sessions, calendar] = await Promise.all([
      readVocabRows(supabase, 'vocab_attempts', 'id,date,word_id,kind,created_at,correct,review_action'),
      readVocabRows(supabase, 'vocab_daily', 'date,new_word_ids,review_word_ids,completed_at'),
      loadVocabCalendar(supabase)
    ])
    const holidays: Record<string, { label: string, completed: boolean }> = {}
    const completedDates = sessions.filter(d => d.completed_at && d.date <= today).map(d => d.date)
    const streaks: Record<string, number> = {}
    for (let i = 0; i < 7; i++) {
      const day = dayAgo(i)
      const period = calendar.holidays.get(day)
      if (period) {
        holidays[day] = { label: period.label, completed: period.dates.some(d => completedDates.includes(d)) }
      }
      // 回看假期中途的日期时，保留当时的连续次数，到截止日再判断是否中断。
      const pending = i === 0 || (period && day !== period.dates.at(-1))
      streaks[day] = vocabularyStreak(completedDates, day, pending, calendar.workdays, calendar.holidays)
    }

    const masteredCount = new Set(all.filter(a => a.correct).map(a => a.word_id)).size
    const byDay = new Map<string, typeof all>()
    for (const a of all) {
      if (!byDay.has(a.date)) byDay.set(a.date, [])
      byDay.get(a.date)!.push(a)
    }
    // 同日刷新可能重置 attempt_no。与抽题一致，按时间取必做题的首次作答。
    const history = sessions.filter(d => d.date <= today).map(d => {
      const attempts = byDay.get(d.date) || []
      const reviews = dailyQuizAttempts(d, attempts, 'review')
      const first = firstAnswers(reviews)
      const newFirst = firstAnswers(dailyQuizAttempts(d, attempts, 'new'))
      return { d, reviews, first, newFirst }
    })
    const reviewFirst = history.flatMap(day => day.first)
    const newFirst = history.flatMap(day => day.newFirst)
    const accuracy = (rows: typeof all) => rows.length
      ? Math.round(rows.filter(a => a.correct).length / rows.length * 100) : 0

    const recent = history.filter(({ d }) => d.date >= dayAgo(13)).reverse()
    const wordIds = Array.from(new Set(recent.flatMap(({ d }) => [
      ...(d.new_word_ids || []), ...(d.review_word_ids || [])
    ])))
    const { data: words, error } = await supabase.from('vocabulary')
      .select('id,word,meaning_zh,topic').in('id', wordIds.length ? wordIds : [-1])
    if (error) throw error
    const wordMap = new Map((words || []).map(w => [w.id, w]))
    const recentDays = recent.map(({ d, reviews, first }) => {
      const tracked = reviews.length > 0 && reviews.every(a => a.review_action != null)
      return {
        date: d.date,
        completed: !!d.completed_at,
        newCount: (d.new_word_ids || []).length,
        reviewCount: (d.review_word_ids || []).length,
        newWords: (d.new_word_ids || []).map((id: number) => wordMap.get(id)).filter(Boolean),
        reviewWords: (d.review_word_ids || []).map((id: number) => wordMap.get(id)).filter(Boolean),
        reviewStats: {
          attempted: first.length,
          firstCorrect: first.filter(a => a.correct).length,
          passed: new Set(reviews.filter(a => a.correct).map(a => a.word_id)).size,
          hints: tracked ? reviews.filter(a => a.review_action === 'hint').length : null,
          skips: tracked ? reviews.filter(a => a.review_action === 'skip').length : null,
          missedWords: first.filter(a => !a.correct).map(a => wordMap.get(a.word_id)?.word).filter(Boolean)
        }
      }
    })
    const dates = calendar.holidays.get(today)?.dates || [today]
    const todayStatus = recentDays.find(d => d.completed && dates.includes(d.date))
      || recentDays.find(d => d.date === today)
      || { newCount: 0, reviewCount: 0, completed: false }

    return NextResponse.json({
      today,
      masteredCount,
      reviewFirstAcc: accuracy(reviewFirst),
      newFirstAcc: accuracy(newFirst),
      reviewFirstTotal: reviewFirst.length,
      newFirstTotal: newFirst.length,
      recentDays,
      holidays,
      streaks,
      todayStatus
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
