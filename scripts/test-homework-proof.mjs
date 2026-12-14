import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { MAX_PROOF_RELAY_BYTES, uploadProofPhoto } from '../lib/homework-proof.mjs'

const storageUrl = 'https://storage.example.test'
const storageKey = 'test-anon-key'
const fileName = 'proof-1765710000000-test.jpg'
const photo = new File(['fake jpeg'], 'homework.jpg', { type: 'image/jpeg' })
const uploadUrl = `${storageUrl}/storage/v1/object/attachments/${fileName}`
const publicUrl = `${storageUrl}/storage/v1/object/public/attachments/${fileName}`
const relayUrl = `/api/homework/proof?name=${fileName}`
const realFetch = globalThis.fetch
try {
  let requests = []
  globalThis.fetch = async (url, options) => {
    requests.push(url)
    assert.equal(options.body, photo)
    return new Response(null)
  }
  assert.equal(await uploadProofPhoto(photo, fileName, storageUrl, storageKey), publicUrl)
  assert.deepEqual(requests, [uploadUrl])

  requests = []
  globalThis.fetch = async (url, options) => {
    requests.push(url)
    assert.equal(options.body, photo)
    if (url === uploadUrl) throw new TypeError('Load failed')
    assert.equal(options.headers['Content-Type'], 'image/jpeg')
    return Response.json({ success: true })
  }
  assert.equal(await uploadProofPhoto(photo, fileName, storageUrl, storageKey), publicUrl)
  assert.deepEqual(requests, [uploadUrl, relayUrl])

  requests = []
  globalThis.fetch = async url => {
    requests.push(url)
    return new Response(null, { status: 403 })
  }
  await assert.rejects(uploadProofPhoto(photo, fileName, storageUrl, storageKey), /图片上传失败.*403/)
  assert.deepEqual(requests, [uploadUrl])

  requests = []
  globalThis.fetch = async url => {
    requests.push(url)
    throw new TypeError('Load failed')
  }
  const largePhoto = new File([new Uint8Array(MAX_PROOF_RELAY_BYTES + 1)], 'large.jpg', { type: 'image/jpeg' })
  await assert.rejects(uploadProofPhoto(largePhoto, fileName, storageUrl, storageKey), /照片过大/)
  assert.deepEqual(requests, [uploadUrl])
  await assert.rejects(uploadProofPhoto(photo, fileName, storageUrl, storageKey), /照片上传连接中断/)
} finally {
  globalThis.fetch = realFetch
}

const require = createRequire(import.meta.url)
const uploads = []
let storageError = null
const source = readFileSync(new URL('../app/api/homework/proof/route.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } })
const module = { exports: {} }
function requireRouteDependency(id) {
  if (id.endsWith('/homework-proof.mjs')) return { MAX_PROOF_RELAY_BYTES }
  if (id === '@supabase/supabase-js') return { createClient: () => ({ storage: { from(bucket) {
    assert.equal(bucket, 'attachments')
    return {
      getPublicUrl() { return { data: { publicUrl } } },
      async upload(path, body, options) {
        uploads.push({ path, bytes: body.byteLength, ...options })
        return { error: storageError }
      }
    }
  } } }) }
  return require(id)
}
new Function('require', 'module', 'exports', outputText)(requireRouteDependency, module, module.exports)
const { POST } = module.exports
function proofRequest(name, contentType, body = photo) {
  return new Request(`https://student.example.test/api/homework/proof?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'Content-Type': contentType }, body
  })
}
assert.equal((await POST(proofRequest(fileName, 'image/jpeg'))).status, 200)
assert.deepEqual(uploads[0], { path: fileName, bytes: photo.size, contentType: 'image/jpeg', upsert: false })
assert.equal((await POST(proofRequest('proof-1765710000000-test.heic', 'image/heic'))).status, 200)
assert.equal((await POST(proofRequest('parent-file.jpg', 'image/jpeg'))).status, 400)
assert.equal((await POST(proofRequest(fileName, 'text/html'))).status, 415)
assert.equal((await POST(proofRequest(fileName, 'image/jpeg', ''))).status, 400)
assert.equal((await POST(proofRequest(fileName, 'image/jpeg', new Uint8Array(MAX_PROOF_RELAY_BYTES + 1)))).status, 413)
assert.equal(uploads.length, 2)

// A lost direct-upload response can leave the exact same photo already stored.
try {
  storageError = { statusCode: '409' }
  globalThis.fetch = async url => {
    assert.equal(url, publicUrl)
    return new Response(photo, { headers: { 'Content-Length': String(photo.size) } })
  }
  assert.equal((await POST(proofRequest(fileName, 'image/jpeg'))).status, 200)
  globalThis.fetch = async () => new Response('different', { headers: { 'Content-Length': String(photo.size) } })
  assert.equal((await POST(proofRequest(fileName, 'image/jpeg'))).status, 502)
} finally {
  globalThis.fetch = realFetch
}
console.log('Homework photo direct upload, network fallback, and relay validation passed')
