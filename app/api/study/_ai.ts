import { createHomeworkAI } from '../../../lib/homework-ai.mjs'

interface CallAIOptions {
  messages: any[]
  oidcToken?: string
  structured?: boolean
  photo?: boolean
  temperature?: number
}

export async function callStudyAI({ messages, oidcToken, structured = false, photo = false, temperature = 0.3 }: CallAIOptions): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY || ''
  const ai = createHomeworkAI({ apiKey, oidcToken })
  if (!ai.isVertex) {
    if (process.env.VERCEL_ENV === 'production') throw new Error('学习 AI 的 Vertex 配置缺失')
    if (!apiKey) throw new Error('请在环境变量中配置 OPENAI_API_KEY')
  }

  const endpoint = ai.isVertex
    ? ai.endpoint
    : `${(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`
  const model = ai.isVertex ? ai.model : (process.env.OPENAI_MODEL || 'gpt-4o-mini')
  const options = ai.isVertex
    ? {
      reasoning_effort: 'low',
      max_completion_tokens: structured ? 12288 : 2048,
      ...(structured ? { response_format: { type: 'json_object' } } : {})
    }
    : { temperature }
  const body = JSON.stringify({ model, messages, ...options })
  // The mini program allows 25s for text questions and 45s for photos/PDFs/organization.
  const deadline = Date.now() + (ai.isVertex ? (structured || photo ? 38000 : 21000) : 50000)
  // Dense photos/PDFs can finish successfully after the standard 17s attempt.
  const vertexAttemptTime = photo ? 28000 : !structured ? 13000 : 17000
  const attemptTime = ai.isVertex ? vertexAttemptTime : 50000
  const token = await ai.getToken()
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const timeoutMessage = '学习 AI 响应超时，请稍后重试'

  for (let attempt = 0; ; attempt++) {
    const canRetry = ai.isVertex && attempt === 0
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 650))
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error(timeoutMessage)

    try {
      const res = await fetch(endpoint, {
        method: 'POST', headers, body,
        signal: AbortSignal.timeout(Math.min(attemptTime, remaining))
      })
      if (!res.ok) {
        console.error(`[study-ai] ${new URL(endpoint).host} HTTP ${res.status}`)
        if (canRetry && (res.status === 429 || res.status >= 500)) {
          await res.body?.cancel()
          continue
        }
        throw new Error(`学习 AI 请求失败 (HTTP ${res.status})`)
      }
      const data = await res.json()
      const content = String(data?.choices?.[0]?.message?.content || '').trim()
      if (!content) throw new Error('学习 AI 返回内容为空')
      return content
    } catch (error) {
      const timedOut = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)
      if (canRetry && (timedOut || error instanceof TypeError)) continue
      if (timedOut) throw new Error(timeoutMessage)
      throw error
    }
  }
}
