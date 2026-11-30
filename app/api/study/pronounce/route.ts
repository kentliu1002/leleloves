import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'
export const maxDuration = 15
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const rawWord = (searchParams.get('word') || '').trim()
    const type = searchParams.get('type') === '1' ? '1' : '2' // 2=US, 1=UK

    if (!rawWord || rawWord.length > 60 || !/^[a-zA-Z0-9\s\-'.]+$/.test(rawWord)) {
      return NextResponse.json({ error: 'Invalid word' }, { status: 400 })
    }

    const upstream = await fetch(
      `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(rawWord)}&type=${type}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
        },
        signal: AbortSignal.timeout(8000)
      }
    )

    if (!upstream.ok) {
      return NextResponse.json({ error: `Upstream ${upstream.status}` }, { status: 502 })
    }

    const buf = await upstream.arrayBuffer()
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Pronunciation error' }, { status: 502 })
  }
}
