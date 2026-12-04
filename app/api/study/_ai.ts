import { createHomeworkAI } from '../../../lib/homework-ai.mjs'

interface CallAIOptions {
  messages: any[]
  oidcToken?: string
  structured?: boolean
  temperature?: number
}

export async function callStudyAI({ messages, oidcToken, structured = false, temperature = 0.3 }: CallAIOptions): Promise<string> {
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
    ? { reasoning_effort: 'low', ...(structured ? { response_format: { type: 'json_object' } } : {}) }
    : { temperature }

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 50000)

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await ai.getToken()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ model, messages, ...options }),
      signal: ctrl.signal
    })
    if (!res.ok) {
      console.error(`[study-ai] ${new URL(endpoint).host} HTTP ${res.status}`)
      throw new Error(`学习 AI 请求失败 (HTTP ${res.status})`)
    }

    const data = await res.json()
    const content = String(data?.choices?.[0]?.message?.content || '').trim()
    if (!content) {
      throw new Error('学习 AI 返回内容为空')
    }
    return content
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new Error('学习 AI 响应超时，请稍后重试')
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}
