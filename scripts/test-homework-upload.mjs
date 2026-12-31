import assert from 'node:assert/strict'
import { relayPart, CHUNK, clearExpiredParts } from '../lib/homework-upload.mjs'

const chunks = new Map()
const uploads = []
const parts = {
  async upload(key, bytes) { chunks.set(key, bytes); return {} },
  async download(key) { return {data:new Blob([chunks.get(key)])} },
  async remove(keys) { keys.forEach(k=>chunks.delete(k)); return {} },
  async list() { return {data:[...chunks.keys()].map(name=>({name,created_at:new Date(0).toISOString()}))} }
}
const target = {async upload(name, bytes, opts) { uploads.push({name,bytes,opts}); return {} }}
const bytes = Buffer.alloc(CHUNK*2+10,3)
bytes.write('%PDF-1.4')
bytes.fill(8,CHUNK,CHUNK*2)
const send = (index, id='', body=bytes.subarray(index*CHUNK,(index+1)*CHUNK), ext='pdf', size=bytes.length) =>
  relayPart(new Request('https://example.test/api/homework/upload?'+new URLSearchParams({index,id,ext,size}),{
    method:'POST',body,headers:{'Content-Type':'application/octet-stream'}
  }),parts,target)
for(const args of [[1,'../x'],[0,'',bytes],[0,'',Buffer.from('bad')],[0,'',Buffer.from('bad'),'html',3],[0,'',Buffer.from('bad'),'pdf',3],[0,'',Buffer.from('bad'),'pdf',60*1024*1024]]) {
  assert.equal((await send(...args)).status,400)
}
assert.equal(chunks.size,0)
const first=await (await send(0)).json()
assert.ok(first.id)
assert.ok(!first.name)
assert.equal((await (await send(1,first.id)).json()).id,first.id)
assert.equal(uploads.length,0)
const last=await (await send(2,first.id)).json()
assert.match(last.name,/^wx-relay-[a-f0-9-]+\.pdf$/)
assert.deepEqual(uploads[0].bytes,bytes)
assert.equal(uploads[0].opts.contentType,'application/pdf')
assert.equal(uploads[0].opts.upsert,false)
assert.equal(chunks.size,0)
assert.equal((await send(0,'',Buffer.from([255,216,255]),'jpg',3)).status,200)
assert.equal(uploads.length,2)
await send(0)
assert.equal(chunks.size,1)
await clearExpiredParts(parts)
assert.equal(chunks.size,0)
console.log('relay validation, 3-part PDF, photo and orphan cleanup passed')
