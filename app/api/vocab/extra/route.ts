import { requiredSession } from '../../../../lib/daily-vocab.mjs'
import { releaseVocabPoints } from '../../../../lib/vocab-points.mjs'
import { getSemesterGroup } from '../../../../lib/semester-vocab.mjs'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// 北京日期 YYYY-MM-DD
function bjToday(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
}

const MAX_EXTRA_PER_DAY = 3

async function countExtraToday(today: string): Promise<number> {
  const { data } = await supabase
    .from('points_log').select('id')
    .eq('date', today).eq('source', 'vocab_extra')
  return (data || []).length
}

// 校验是否可以开/记额外组：硬性必须已完成；返回 { ok, status, extraGroupsToday }
async function guard(today: string): Promise<
  { ok: true; extraGroupsToday: number; dates: string[] } |
  { ok: false; status: number; error: string; extraGroupsToday: number }
> {
  const { daily, dates } = await requiredSession(supabase, today)
  if (!daily?.completed_at) {
    return { ok: false, status: 403, error: '请先完成今日硬性单词任务', extraGroupsToday: 0 }
  }
  const extraGroupsToday = await countExtraToday(today)
  if (extraGroupsToday >= MAX_EXTRA_PER_DAY) {
    return { ok: false, status: 429, error: '今日额外组已达上限', extraGroupsToday }
  }
  return { ok: true, extraGroupsToday, dates }
}

// GET：仅从本学期已开放词中选取新词和复习词，共最多 10 个
export async function GET() {
  try {
    const today = bjToday()
    const g = await guard(today)
    if (g.ok === false) {
      return NextResponse.json(
        { error: g.error, extraGroupsToday: g.extraGroupsToday, maxPerDay: MAX_EXTRA_PER_DAY },
        { status: g.status }
      )
    }

    const { newWords, reviewWords } = await getSemesterGroup(supabase, today)

    return NextResponse.json({
      newWords,
      reviewWords,
      extraGroupsToday: g.extraGroupsToday,
      maxPerDay: MAX_EXTRA_PER_DAY
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// POST：完成额外一组 → 加 1 分
export async function POST() {
  try {
    const today = bjToday()
    const g = await guard(today)
    if (g.ok === false) {
      return NextResponse.json(
        { error: g.error, extraGroupsToday: g.extraGroupsToday, maxPerDay: MAX_EXTRA_PER_DAY },
        { status: g.status }
      )
    }

    const { error } = await supabase.from('points_log').insert({
      date: today,
      day_type: 'manual',
      points: 0,
      reason: '额外单词任务完成，等待其他作业完成后 +1',
      source: 'vocab_extra',
      homework_ids: []
    })
    if (error) throw error
    const pointsAwarded = await releaseVocabPoints(supabase, g.dates)

    return NextResponse.json({
      pointsAwarded,
      success: true,
      extraGroupsToday: g.extraGroupsToday + 1,
      maxPerDay: MAX_EXTRA_PER_DAY
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
