import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { MAX_PROOF_RELAY_BYTES } from '../../../../lib/homework-proof.mjs'

export const runtime = 'nodejs'
export const maxDuration = 30

const storage = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20000) }) } }
).storage.from('attachments')

export async function POST(request: Request) {
  const fileName = new URL(request.url).searchParams.get('name') || ''
  if (!/^proof-\d{13}-[a-z0-9]{1,24}\.[a-z0-9]{1,10}$/.test(fileName)) {
    return NextResponse.json({ error: '打卡照片文件名无效' }, { status: 400 })
  }
  const contentType = request.headers.get('content-type')?.toLowerCase() || ''
  if (!/^image\/(jpeg|png|webp|avif|gif|bmp|tiff|heic|heif|heic-sequence|heif-sequence)$/.test(contentType)) {
    return NextResponse.json({ error: '备用上传不支持这张照片的格式' }, { status: 415 })
  }
  if (Number(request.headers.get('content-length')) > MAX_PROOF_RELAY_BYTES) {
    return NextResponse.json({ error: '照片超过备用上传大小上限' }, { status: 413 })
  }

  try {
    const photo = await request.arrayBuffer()
    if (photo.byteLength === 0) return NextResponse.json({ error: '打卡照片为空' }, { status: 400 })
    if (photo.byteLength > MAX_PROOF_RELAY_BYTES) {
      return NextResponse.json({ error: '照片超过备用上传大小上限' }, { status: 413 })
    }
    const { error } = await storage.upload(fileName, photo, { contentType, upsert: false })
    if (error) {
      if (error.statusCode !== '409') throw error
      // The browser may have lost the response to a successful direct upload.
      const { data: { publicUrl } } = storage.getPublicUrl(fileName)
      const existing = await fetch(publicUrl, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      if (!existing.ok || Number(existing.headers.get('content-length')) !== photo.byteLength ||
          !Buffer.from(await existing.arrayBuffer()).equals(Buffer.from(photo))) {
        throw error
      }
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[homework-proof] relay upload failed:', error instanceof Error ? error.message : 'storage error')
    return NextResponse.json({ error: '照片上传失败，请再点一次「完成打卡」' }, { status: 502 })
  }
}
