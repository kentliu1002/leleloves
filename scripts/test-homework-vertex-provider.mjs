import assert from 'node:assert/strict'
import sharp from 'sharp'
import { recognizeSubject } from '../lib/homework-subject.mjs'
import { recognizeImageTitle } from '../lib/homework-image-title.mjs'

Object.assign(process.env, {
  HOMEWORK_VERTEX_PROJECT_ID: 'test-vertex-project',
  HOMEWORK_VERTEX_PROJECT_NUMBER: '123456',
  HOMEWORK_VERTEX_POOL: 'pool',
  HOMEWORK_VERTEX_PROVIDER: 'provider',
  HOMEWORK_VERTEX_SA_EMAIL: 'vertex@test-vertex-project.iam.gserviceaccount.com',
})

const imageUrl = 'https://example.test/homework.png'
const image = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#ff0000' } }).png().toBuffer()
const messages = []
globalThis.fetch = async (url, options) => {
  if (url === 'https://sts.googleapis.com/v1/token') {
    assert.equal(JSON.parse(options.body).subjectToken, 'test-oidc')
    return Response.json({ access_token: 'test-sts' })
  }
  if (url.startsWith('https://iamcredentials.googleapis.com/')) {
    return Response.json({ accessToken: 'test-vertex', expireTime: new Date(Date.now() + 600_000).toISOString() })
  }
  if (url === imageUrl) return new Response(image)
  assert.equal(url, 'https://aiplatform.googleapis.com/v1/projects/test-vertex-project/locations/global/endpoints/openapi/chat/completions')
  assert.equal(options.headers.Authorization, 'Bearer test-vertex')
  const body = JSON.parse(options.body)
  assert.equal(body.model, 'google/gemini-4-hydrogen')
  messages.push(body.messages[0].content)
  return Response.json({ choices: [{ message: { content: typeof messages.at(-1) === 'string' ? '数学' : '数学练习' } }] })
}

const auth = { apiKey: 'unused-openai-key', oidcToken: 'test-oidc' }
assert.equal(await recognizeSubject({ ...auth, text: '计算四边形的周长' }), '数学')
assert.equal(await recognizeImageTitle({ ...auth, imageUrl }), '数学练习')
assert.match(messages[1][1].image_url.url, /^data:image\/jpeg;base64,/)
const data = Buffer.from(messages[1][1].image_url.url.split(',')[1], 'base64')
assert.equal((await sharp(data).metadata()).width, 16)
