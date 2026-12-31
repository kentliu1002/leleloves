import { randomUUID } from 'node:crypto'

export const CHUNK = 3 * 1024 * 1024
const formats = new Map(Object.entries({
  pdf:'application/pdf', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png',
  webp:'image/webp', gif:'image/gif', heic:'image/heic', heif:'image/heif',
  mp3:'audio/mpeg', m4a:'audio/mp4', wav:'audio/wav', aac:'audio/aac', ogg:'audio/ogg'
}))

export async function relayPart(request, parts, target) {
  const params = new URL(request.url).searchParams
  const size = Number(params.get('size')), index = Number(params.get('index'))
  const ext = params.get('ext'), type = formats.get(ext)
  const id = index === 0 ? randomUUID() : params.get('id')
  const invalid = () => Response.json({error:'附件格式、大小或分段无效，请重新选择'}, {status:400})
  if (!type || !Number.isSafeInteger(size) || size < 1 || size > 50*1024*1024 ||
      !Number.isInteger(index) || index < 0 || index*CHUNK >= size ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/octet-stream' ||
      Number(request.headers.get('content-length')) > CHUNK) return invalid()
  const bytes = Buffer.from(await request.arrayBuffer())
  if (bytes.length !== Math.min(CHUNK,size-index*CHUNK)) return invalid()
  if (!index && ext==='pdf' && !bytes.subarray(0,1024).includes('%PDF-')) return invalid()

  const partName = i => id+'-'+size+'-'+ext+'-'+i
  if ((index+1)*CHUNK < size) {
    const {error} = await parts.upload(partName(index), bytes, {contentType:'application/octet-stream', upsert:false})
    if (error) throw error
    return Response.json({id})
  }

  // 仅在最后一段到达后合并。临时分段始终留在私有桶内。
  const keys = Array.from({length:index},(_,i)=>partName(i))
  const buffers = await Promise.all(keys.map(async key=>{
    const {data,error} = await parts.download(key)
    if (error || data?.size !== CHUNK) throw Error('missing upload part')
    return Buffer.from(await data.arrayBuffer())
  }))
  const name = 'wx-relay-'+id+'.'+ext
  const {error} = await target.upload(name,Buffer.concat([...buffers,bytes]),{contentType:type,upsert:false})
  if (error) throw error
  if (keys.length) await removeParts(parts,keys)
  return Response.json({id,name})
}

async function removeParts(parts, keys) {
  try {
    const {error} = await parts.remove(keys)
    if (error) throw error
  } catch { console.warn('[homework-upload] deferred temporary part cleanup') }
}

export async function clearExpiredParts(parts) {
  const {data,error} = await parts.list('',{limit:100,sortBy:{column:'created_at',order:'asc'}})
  if (error) throw error
  const stale = data.filter(p=>Date.parse(p.created_at)<Date.now()-86400000)
  if (stale.length) await removeParts(parts,stale.map(p=>p.name))
}
