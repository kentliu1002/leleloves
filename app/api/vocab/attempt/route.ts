import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

function bjToday(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
}

export async function POST(request: Request) {
  try {
    const { wordId, kind, correct, attempt_no, trackReview } = await request.json()
    if (!wordId || !kind || typeof correct !== 'boolean' || !attempt_no) {
      return NextResponse.json({ error: '参数缺失' }, { status: 400 })
    }
    const tracked = kind === 'review' && trackReview === true
    const token = tracked && !correct ? randomUUID() : undefined
    const { error } = await supabase.from('vocab_attempts').insert({
      date: bjToday(),
      word_id: wordId,
      kind,
      correct,
      attempt_no,
      ...(tracked && { review_action: 'none', review_token: token })
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, token })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// 每次答错只能选择一次提示或跳过，重发不会增加次数，也不会改变答题结果。
export async function PATCH(request: Request) {
  const { token, action } = (await request.json().catch(() => null)) || {}
  if (typeof token !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token)
    || (action !== 'hint' && action !== 'skip')) {
    return NextResponse.json({ error: '无效的答题操作' }, { status: 400 })
  }
  const { error } = await supabase.from('vocab_attempts')
    .update({ review_action: action, review_token: null })
    .eq('review_token', token).eq('date', bjToday()).eq('kind', 'review')
    .eq('correct', false).eq('review_action', 'none')
  if (error) return NextResponse.json({ error: '操作记录保存失败' }, { status: 500 })
  return NextResponse.json({ success: true })
}
