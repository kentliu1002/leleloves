import { createHash } from 'node:crypto'

const CLOUD_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'
const REFRESH_MARGIN_MS = 60_000
const pending = new Map()
let cached

async function postToken(url, body, stage, headers = {}) {
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000)
    })
  } catch {
    throw new Error(`VERTEX_${stage}_REQUEST_FAILED`)
  }
  if (!response.ok) throw new Error(`VERTEX_${stage}_HTTP_${response.status}`)
  try { return await response.json() }
  catch { throw new Error(`VERTEX_${stage}_INVALID_RESPONSE`) }
}

export async function getHomeworkVertexToken(oidcToken = '') {
  const projectNumber = process.env.HOMEWORK_VERTEX_PROJECT_NUMBER?.trim()
  const pool = process.env.HOMEWORK_VERTEX_POOL?.trim()
  const provider = process.env.HOMEWORK_VERTEX_PROVIDER?.trim()
  const saEmail = process.env.HOMEWORK_VERTEX_SA_EMAIL?.trim()
  if (!projectNumber || !pool || !provider || !saEmail) throw new Error('VERTEX_WIF_CONFIG_MISSING')

  const subjectToken = oidcToken?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim()
  if (!subjectToken) throw new Error('VERCEL_OIDC_TOKEN_MISSING')

  const audience = `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`
  const key = createHash('sha256').update(JSON.stringify([audience, saEmail, subjectToken])).digest('hex')
  if (cached?.key === key && cached.expiresAt > Date.now() + REFRESH_MARGIN_MS) return cached.accessToken
  if (pending.has(key)) return pending.get(key)

  const exchange = (async () => {
    const sts = await postToken('https://sts.googleapis.com/v1/token', {
      audience,
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      scope: CLOUD_SCOPE,
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
      subjectToken
    }, 'STS')
    if (typeof sts?.access_token !== 'string' || !sts.access_token) throw new Error('VERTEX_STS_NO_TOKEN')

    const iam = await postToken(
      `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(saEmail)}:generateAccessToken`,
      { scope: [CLOUD_SCOPE], lifetime: '600s' },
      'IAM',
      { Authorization: `Bearer ${sts.access_token}` }
    )
    if (typeof iam?.accessToken !== 'string' || !iam.accessToken) throw new Error('VERTEX_IAM_NO_TOKEN')

    const expiresAt = Date.parse(iam.expireTime)
    if (expiresAt <= Date.now()) throw new Error('VERTEX_IAM_TOKEN_EXPIRED')
    if (Number.isFinite(expiresAt)) cached = { key, accessToken: iam.accessToken, expiresAt }
    return iam.accessToken
  })()

  pending.set(key, exchange)
  try { return await exchange }
  finally { pending.delete(key) }
}
