import assert from 'node:assert/strict'
import sharp from 'sharp'
import { runAnalysis } from '../lib/homework-analysis.mjs'
const originalFetch = globalThis.fetch
const photo = await sharp({ create: { width: 120, height: 80, channels: 3, background: 'white' } }).jpeg().toBuffer()
const report = { summary: '已完成。', errors: [], uncertain: [] }
const reply = data => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] })
async function scenario(responses, { downloadFails = false, vertex = false } = {}) {
  const uploaded = [], removed = [], calls = []
  const bucket = {
    async upload(name, buffer) { uploaded.push({ name, meta: await sharp(buffer).metadata() }); return {} },
    getPublicUrl(name) { return { data: { publicUrl: `https://example.test/${name}` } } },
    async remove(names) { removed.push(...names); return {} }
  }
  globalThis.fetch = async (url, options) => {
    if (!options?.method) return new Response(photo, { status: downloadFails ? 500 : 200 })
    if (vertex) {
      if (url === 'https://sts.googleapis.com/v1/token') {
        assert.equal(JSON.parse(options.body).subjectToken, 'analysis-request-oidc')
        return Response.json({ access_token: 'test-sts-access-token' })
      }
      if (url.startsWith('https://iamcredentials.googleapis.com/')) {
        return Response.json({ accessToken: 'test-vertex-access-token', expireTime: new Date(Date.now() + 600000).toISOString() })
      }
      assert.equal(url, 'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/endpoints/openapi/chat/completions')
      assert.equal(options.headers.Authorization, 'Bearer test-vertex-access-token')
    } else {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    }
    calls.push(JSON.parse(options.body))
    return Response.json(responses.shift())
  }
  let result, error
  try { result = await runAnalysis('数学', '["https://example.test/original.jpg"]', { storage: { from: () => bucket } }, 'test', vertex ? 'analysis-request-oidc' : undefined) }
  catch (e) { error = e }
  finally { globalThis.fetch = originalFetch }
  return { result, error, uploaded, removed, calls }
}
const candidate = reply({ ...report, errors: [{ question: '一(2)', student: '十万', correct: '万', reason: '候选误判' }] })
const success = await scenario([candidate, reply(report), reply(report), reply(report)])
assert.ifError(success.error)
assert.ok(success.calls.every(c => c.model === 'gpt-6.1-sol' && c.reasoning_effort === 'low'))
assert.ok(success.calls.every(c => c.max_completion_tokens === 4096 && !('thinking' in c) && !('max_tokens' in c)))
assert.ok(success.calls.every(c => !('temperature' in c) && c.response_format.type === 'json_object'))
assert.match(success.result, /未发现可确认/)
assert.doesNotMatch(success.result, /候选误判/)
assert.equal(success.uploaded[0].meta.width, 80)
assert.ok(success.uploaded[0].meta.height < 120)
assert.deepEqual(success.removed, success.uploaded.map(x => x.name))
assert.ok(success.calls.every(c => c.messages[0].content.filter(x => x.type === 'image_url').every(x => x.image_url.url.startsWith('https://'))))
const incomplete = { choices: [{ finish_reason: 'length', message: { content: '{}' } }] }
const truncated = await scenario([incomplete, incomplete, incomplete, incomplete])
assert.ok(truncated.error)
assert.deepEqual(truncated.removed, truncated.uploaded.map(x => x.name))
const unavailable = await scenario([], { downloadFails: true })
assert.ok(unavailable.error)
assert.equal(unavailable.calls.length, 0)
assert.equal(unavailable.uploaded.length, 0)

const vertexEnv = {
  HOMEWORK_VERTEX_PROJECT_ID: 'test-project',
  HOMEWORK_VERTEX_PROJECT_NUMBER: '123456789012',
  HOMEWORK_VERTEX_POOL: 'test-pool',
  HOMEWORK_VERTEX_PROVIDER: 'test-provider',
  HOMEWORK_VERTEX_SA_EMAIL: 'model@test-project.iam.gserviceaccount.com'
}
const previousEnv = Object.fromEntries(Object.keys(vertexEnv).map(key => [key, process.env[key]]))
try {
  Object.assign(process.env, vertexEnv)
  const inline = await scenario([candidate, reply(report), reply(report), reply(report)], { vertex: true })
  assert.ifError(inline.error)
  assert.match(inline.result, /未发现可确认/)
  assert.equal(inline.calls.length, 4)
  assert.equal(inline.uploaded.length, 0)
  assert.equal(inline.removed.length, 0)
  for (const call of inline.calls) {
    assert.equal(call.model, 'google/gemini-4-hydrogen')
    assert.equal(call.response_format.type, 'json_object')
    const { url } = call.messages[0].content[1].image_url
    assert.match(url, /^data:image\/jpeg;base64,/)
    const image = await sharp(Buffer.from(url.split(',')[1], 'base64')).metadata()
    assert.equal(image.format, 'jpeg')
    assert.equal(image.width, 80)
    assert.ok(image.height < 120)
  }
} finally {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}
console.log('AI workflow tests passed')
