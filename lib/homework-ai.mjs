import sharp from 'sharp'
import { getHomeworkVertexToken } from './homework-vertex-auth.mjs'

export function createHomeworkAI({ apiKey = process.env.OPENAI_API_KEY, oidcToken = '' } = {}) {
  const project = process.env.HOMEWORK_VERTEX_PROJECT_ID?.trim()
  if (project) {
    return {
      model: 'google/gemini-4-hydrogen',
      endpoint: `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/global/endpoints/openapi/chat/completions`,
      isVertex: true,
      getToken: () => getHomeworkVertexToken(oidcToken)
    }
  }
  return {
    model: 'gpt-6.1-sol',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    isVertex: false,
    getToken: async () => apiKey
  }
}

export async function prepareHomeworkImage(url, isVertex) {
  if (!isVertex) return url
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`作业图片读取失败 (HTTP ${response.status})`)
  const image = await sharp(Buffer.from(await response.arrayBuffer()))
    .rotate()
    .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer()
  return `data:image/jpeg;base64,${image.toString('base64')}`
}
