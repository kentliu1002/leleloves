import { NextResponse } from 'next/server'
import { readFiles } from '../../../../lib/task-plan.mjs'
import { readBuffers, recognizeTasks } from '../../../../lib/task-ai.mjs'
import { createHomeworkAI } from '../../../../lib/homework-ai.mjs'

export const runtime = 'nodejs'
export const maxDuration = 120

// Draft recognition never creates homework or runs the legacy publish handler.
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const content = body.contentProvided === false ? '' : String(body.content || '').trim()
    const files = readFiles(body)
    if ((!content && !files.length) || content.length > 20000)
      return NextResponse.json({error:'请检查文字和附件'}, {status:400})
    const ai = createHomeworkAI({oidcToken:request.headers.get('x-vercel-oidc-token') || ''})
    const tasks = await recognizeTasks(content, files, await readBuffers(files), ai, fetch, body.candidates)
    return NextResponse.json({success:true,tasks})
  } catch (e:any) {
    console.error('[draft]', e.message?.startsWith('识别服务 HTTP') ? e.message : e.name)
    return NextResponse.json({error:'暂时无法识别，请重试或手动填写任务'}, {status:422})
  }
}
