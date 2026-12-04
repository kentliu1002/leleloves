import { createHomeworkAI, prepareHomeworkImage } from './homework-ai.mjs'

const subjects = ['语文', '数学', '英语', '科学', '历史', '地理', '政治']

export function subjectFromText(text) {
  const matches = subjects.filter(subject => text.includes(subject))
  if (matches.length === 1) return matches[0]
  if (matches.length > 1) return '其它'
  if (/习作|大作文纸|生字|日积月累|语基|语文基础/.test(text)) return '语文'
  if (/《(?:方帽子店|田忌赛马|(?:语文)?园地[一二三四五六七八九十0-9]+)》/.test(text)) return '语文'
  return '其它'
}

export async function recognizeSubject({ text = '', filename = '', imageUrl, apiKey, fallbackUrl, fallbackKey, oidcToken = '' }, request = fetch) {
  const fallback = subjectFromText(`${filename} ${text}`)
  if (!imageUrl && fallback !== '其它') return fallback
  const ai = createHomeworkAI({ apiKey, oidcToken })
  if (!apiKey && !ai.isVertex) {
    if (fallback !== '其它') return fallback
    throw new Error('识别服务暂时不可用，请稍后重试')
  }
  const prompt = `判断作业学科，只输出以下一个词：${subjects.join('、')}、其它。文件名：${filename}。作业内容：${text}`
  const content = imageUrl ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: await prepareHomeworkImage(imageUrl, ai.isVertex) } }] : prompt
  const useRelay = !ai.isVertex && fallbackUrl && fallbackKey
  const providers = [
    {
      name: ai.isVertex ? 'vertex' : 'openai',
      url: ai.endpoint,
      getToken: ai.getToken,
      attempts: useRelay ? 1 : 3
    },
    ...(useRelay ? [{
      name: 'openai-iad',
      url: fallbackUrl,
      getToken: async () => fallbackKey,
      attempts: 2
    }] : [])
  ]
  const body = JSON.stringify({ model: ai.model, messages: [{ role: 'user', content }], max_completion_tokens: 1024, reasoning_effort: 'low' })

  for (const provider of providers) {
    for (let attempt = 0; attempt < provider.attempts; attempt++) {
      try {
        const response = await request(provider.url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await provider.getToken()}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = await response.json()
        const result = data.choices?.[0]?.message?.content?.trim()
        if (![...subjects, '其它'].includes(result)) throw new Error('Invalid subject response')
        return result === '其它' ? fallback : result
      } catch (error) {
        console.error(`[subject] ${provider.name} attempt ${attempt + 1} failed:`, error.message, { cause: error.cause?.code || error.cause?.name, details: error.cause?.errors?.map(item => item.code) })
      }
    }
  }
  if (fallback !== '其它') return fallback
  throw new Error('识别服务暂时不可用，请稍后重试')
}


export async function recognizeSubjectForPublish({ text = '', filename = '' }) {
  const fallback = subjectFromText(`${filename} ${text}`)
  return fallback === '其它'
    ? { subject: '待识别', pending: true }
    : { subject: fallback, pending: false }
}
