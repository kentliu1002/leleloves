import assert from 'node:assert/strict'
import { getHomeworkVertexToken } from '../lib/homework-vertex-auth.mjs'

const scope = 'https://www.googleapis.com/auth/cloud-platform'
const originalFetch = globalThis.fetch
const originalNow = Date.now
const env = {
  HOMEWORK_VERTEX_PROJECT_NUMBER: '123456789012',
  HOMEWORK_VERTEX_POOL: 'test-pool',
  HOMEWORK_VERTEX_PROVIDER: 'test-provider',
  HOMEWORK_VERTEX_SA_EMAIL: 'model@test-project.iam.gserviceaccount.com',
  VERCEL_OIDC_TOKEN: 'test-env-oidc'
}
Object.assign(process.env, env)

let now = Date.parse('2026-12-04T00:00:00Z')
Date.now = () => now
const stsSubjects = []
let iamCalls = 0
let rejectSts = false
globalThis.fetch = async (url, options) => {
  assert.equal(options.method, 'POST')
  const body = JSON.parse(options.body)
  if (url === 'https://sts.googleapis.com/v1/token') {
    assert.equal(body.audience, '//iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/test-pool/providers/test-provider')
    assert.equal(body.subjectTokenType, 'urn:ietf:params:oauth:token-type:jwt')
    assert.equal(body.scope, scope)
    stsSubjects.push(body.subjectToken)
    if (rejectSts) return Response.json({ error: 'redacted-provider-message' }, { status: 403 })
    return Response.json({ access_token: `sts-${body.subjectToken}` })
  }
  assert.equal(url, 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/model%40test-project.iam.gserviceaccount.com:generateAccessToken')
  assert.deepEqual(body, { scope: [scope], lifetime: '600s' })
  iamCalls++
  return Response.json({
    accessToken: `iam-${options.headers.Authorization.slice('Bearer sts-'.length)}-${iamCalls}`,
    expireTime: new Date(now + 600_000).toISOString()
  })
}

try {
  const first = await Promise.all([getHomeworkVertexToken('request-oidc'), getHomeworkVertexToken('request-oidc')])
  assert.deepEqual(first, ['iam-request-oidc-1', 'iam-request-oidc-1'])
  assert.equal(await getHomeworkVertexToken('request-oidc'), first[0])
  assert.deepEqual(stsSubjects, ['request-oidc'])

  now += 545_000
  assert.equal(await getHomeworkVertexToken('request-oidc'), 'iam-request-oidc-2')
  assert.equal(await getHomeworkVertexToken(), 'iam-test-env-oidc-3')
  assert.equal(await getHomeworkVertexToken(null), 'iam-test-env-oidc-3')
  assert.equal(iamCalls, 3)

  rejectSts = true
  await assert.rejects(getHomeworkVertexToken('another-oidc'), { message: 'VERTEX_STS_HTTP_403' })
  assert.equal(iamCalls, 3)
  rejectSts = false
  assert.equal(await getHomeworkVertexToken('another-oidc'), 'iam-another-oidc-4')

  delete process.env.VERCEL_OIDC_TOKEN
  await assert.rejects(getHomeworkVertexToken(), { message: 'VERCEL_OIDC_TOKEN_MISSING' })
  delete process.env.HOMEWORK_VERTEX_POOL
  await assert.rejects(getHomeworkVertexToken('request-oidc'), { message: 'VERTEX_WIF_CONFIG_MISSING' })
} finally {
  globalThis.fetch = originalFetch
  Date.now = originalNow
}
console.log('Vertex WIF token exchange, isolated cache, expiry and retry tests passed')
