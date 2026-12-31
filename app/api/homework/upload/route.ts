import { createClient } from '@supabase/supabase-js'
import { relayPart } from '../../../../lib/homework-upload.mjs'

export const runtime = 'nodejs'
export const maxDuration = 90

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const parts = createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!).storage.from('homework-upload-parts')
const target = createClient(url,anon).storage.from('attachments')

export async function POST(request: Request) {
  if (request.headers.get('apikey') !== anon)
    return Response.json({error:'请更新小程序后重新上传'}, {status:403})
  try {
    return await relayPart(request,parts,target)
  } catch (error) {
    console.error('[homework-upload]',error instanceof Error ? error.name : 'storage error')
    return Response.json({error:'网站中转未完成，请重试'}, {status:502})
  }
}
