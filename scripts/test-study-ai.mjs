import assert from 'node:assert/strict'
import { callStudyAI } from '../app/api/study/_ai.ts'

Object.assign(process.env, {
  VERCEL_ENV: 'production',
  HOMEWORK_VERTEX_PROJECT_ID: 'test-vertex-project',
  HOMEWORK_VERTEX_PROJECT_NUMBER: '123456',
  HOMEWORK_VERTEX_POOL: 'pool',
  HOMEWORK_VERTEX_PROVIDER: 'provider',
  HOMEWORK_VERTEX_SA_EMAIL: 'vertex@test-vertex-project.iam.gserviceaccount.com',
  OPENAI_API_KEY: 'test-openai',
})

const requests = []
const transient = []
globalThis.fetch = async (url, options) => {
  const payload = JSON.parse(options.body)
  requests.push({ url, payload, authorization: options.headers.Authorization })
  if (url === 'https://sts.googleapis.com/v1/token') {
    assert.equal(payload.subjectToken, 'test-oidc')
    return Response.json({ access_token: 'test-sts' })
  }
  if (url.startsWith('https://iamcredentials.googleapis.com/')) {
    assert.equal(options.headers.Authorization, 'Bearer test-sts')
    return Response.json({ accessToken: 'test-vertex', expireTime: new Date(Date.now() + 600_000).toISOString() })
  }
  const failure = transient.shift()
  if (failure === 'timeout') throw new DOMException('Timed out', 'TimeoutError')
  if (failure) return new Response(null, { status: failure })
  return Response.json({ choices: [{ message: { content: ' 模型结果 ' } }] })
}

const textMessages = [{ role: 'user', content: '三角形有几条边？' }]
const imageMessages = [{ role: 'user', content: [
  { type: 'text', text: '读图整理' },
  { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,TEST' } }
] }]
assert.equal(await callStudyAI({ messages: textMessages, oidcToken: 'test-oidc' }), '模型结果')
assert.equal(await callStudyAI({ messages: imageMessages, oidcToken: 'test-oidc', structured: true }), '模型结果')

const vertex = requests.filter(request => request.url.includes('/chat/completions'))
assert.equal(vertex.length, 2)
for (const request of vertex) {
  assert.equal(request.url, 'https://aiplatform.googleapis.com/v1/projects/test-vertex-project/locations/global/endpoints/openapi/chat/completions')
  assert.equal(request.authorization, 'Bearer test-vertex')
  assert.equal(request.payload.model, 'google/gemini-4-hydrogen')
  assert.equal(request.payload.reasoning_effort, 'low')
  assert.equal(request.payload.temperature, undefined)
}
assert.deepEqual(vertex[0].payload.messages, textMessages)
assert.equal(vertex[0].payload.response_format, undefined)
assert.deepEqual(vertex[1].payload.messages, imageMessages)
assert.deepEqual(vertex[1].payload.response_format, { type: 'json_object' })

const timeout = AbortSignal.timeout
const attemptBudgets = []
try {
  AbortSignal.timeout = millis => {
    attemptBudgets.push(millis)
    return timeout(millis)
  }
  await callStudyAI({ messages: textMessages, oidcToken: 'test-oidc', structured: true })
  await callStudyAI({ messages: imageMessages, oidcToken: 'test-oidc', structured: true, photo: true })
  assert.deepEqual(attemptBudgets, [17000, 28000])
  assert.deepEqual(requests.at(-1).payload, vertex[1].payload)
} finally {
  AbortSignal.timeout = timeout
}

for (const failure of [429, 'timeout']) {
  const count = requests.length
  transient.push(failure)
  assert.equal(await callStudyAI({ messages: imageMessages, oidcToken: 'test-oidc', structured: true, photo: true }), '模型结果')
  assert.equal(requests.length, count + 2)
}
const unauthorizedCount = requests.length
transient.push(401)
await assert.rejects(callStudyAI({ messages: textMessages, oidcToken: 'test-oidc' }), /HTTP 401/)
assert.equal(requests.length, unauthorizedCount + 1)

delete process.env.HOMEWORK_VERTEX_PROJECT_ID
const missingConfigCount = requests.length
await assert.rejects(callStudyAI({ messages: textMessages }), /Vertex/)
assert.equal(requests.length, missingConfigCount)

Object.assign(process.env, {
  VERCEL_ENV: 'development',
  OPENAI_BASE_URL: 'https://example.test/v1/',
  OPENAI_MODEL: 'development-model',
})
assert.equal(await callStudyAI({ messages: textMessages, temperature: 0.2 }), '模型结果')
assert.deepEqual(requests.at(-1), {
  url: 'https://example.test/v1/chat/completions',
  authorization: 'Bearer test-openai',
  payload: { model: 'development-model', messages: textMessages, temperature: 0.2 }
})
