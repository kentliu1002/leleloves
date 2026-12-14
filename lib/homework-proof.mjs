export const MAX_PROOF_RELAY_BYTES = 4 * 1024 * 1024

async function sendPhoto(url, headers, photo) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25000)
  try {
    return await fetch(url, { method: 'POST', headers, body: photo, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

export async function uploadProofPhoto(photo, fileName, storageUrl, storageKey) {
  const type = photo.type || 'image/jpeg'
  let direct
  try {
    direct = await sendPhoto(`${storageUrl}/storage/v1/object/attachments/${fileName}`, {
      Authorization: `Bearer ${storageKey}`,
      apikey: storageKey,
      'Content-Type': type,
      'x-upsert': 'true'
    }, photo)
  } catch {
    // The original upload may have reached storage before its response was lost.
    // Use the same object name when retrying through the website.
    if (photo.size > MAX_PROOF_RELAY_BYTES) throw new Error('照片过大，备用上传需要小于 4 MB 的照片')
    const relay = await sendPhoto(`/api/homework/proof?name=${encodeURIComponent(fileName)}`, {
      'Content-Type': type
    }, photo).catch(() => { throw new Error('照片上传连接中断，请再点一次「完成打卡」') })
    const result = await relay.json().catch(() => null)
    if (!relay.ok || !result?.success) throw new Error(result?.error || `备用照片上传失败 (${relay.status})`)
  }
  if (direct && !direct.ok) throw new Error(`图片上传失败 (${direct.status})`)
  return `${storageUrl}/storage/v1/object/public/attachments/${fileName}`
}
