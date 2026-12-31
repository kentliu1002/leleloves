import { isWork } from './task-view.mjs'
import { submissionId } from './homework-dedup.mjs'

export const subjects = ['语文','数学','英语','科学','历史','地理','政治','体育','音乐','美术','班务','其它']
export const kinds = ['print','suggest','offline','notice','relay','photo','audio','reference']

export function readFiles(body, base = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  const files = body.file_urls?.length ? body.file_urls : body.file_url ?
    [{url:body.file_url, type:body.file_type, filename:body.filename}] : []
  if (!Array.isArray(files) || files.length > 9) throw Error('每次最多选择 9 个附件')
  const prefix = base + '/storage/v1/object/public/attachments/'
  return files.map(({url,type,filename}) => {
    if (typeof url !== 'string' || !url.startsWith(prefix) ||
        !/^[\w.-]+$/.test(url.slice(prefix.length)) || !new URL(url).href.startsWith(prefix) ||
        !['pdf','image','audio','word'].includes(type)) throw Error('附件无效，请重新选择')
    return { url, type, filename:String(filename || '').slice(0,200) }
  })
}

function validate(tasks, files) {
  if (!Array.isArray(tasks) || !tasks.length || tasks.length > 40) throw Error('请确认 1 至 40 个项目')
  return tasks.map((t,i) => {
    const field = (s, n) => {
      if (typeof s !== 'string' || s.length > n) throw Error('请检查第 '+(i+1)+' 项内容长度')
      return s.trim()
    }
    const title = field(t.title,200)
    const refs = t.files ?? []
    if (!subjects.includes(t.subject) || !kinds.includes(t.kind) || !title ||
        !Array.isArray(refs) || new Set(refs).size !== refs.length ||
        refs.some(n=>!Number.isInteger(n) || n<1 || n>files.length))
      throw Error('请检查第 '+(i+1)+' 项的科目、分类、标题和附件')
    if (['print','suggest'].includes(t.kind) && !refs.some(n=>['pdf','image','word'].includes(files[n-1].type)))
      throw Error('第 '+(i+1)+' 项需选择可打印的附件')
    return {subject:t.subject, kind:t.kind, title, detail:field(t.detail??'',1500), when:field(t.when??'',60), files:refs}
  })
}

export function parseDraft(value, files, existing = []) {
  const obj = JSON.parse(value.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
  return validate(obj.tasks, files).map((task,i)=>{
    const match = obj.tasks[i].match
    const candidate = Number.isInteger(match) && existing[match-1]
    if (!isWork({submit_type:task.kind})) return task
    const choices = existing.filter(r=>r.subject===task.subject && (task.files.length || r.materials.length))
    if (match===-1 && choices.length) task.ambiguous = true
    if (choices.includes(candidate)) {
      if (choices.some(r=>r.id!==candidate.id && r.title===candidate.title)) task.ambiguous = true
      else task.suggestedId = candidate.id
    }
    return task
  })
}

// 一次上传在一条 INSERT 内提交。使用原始内容和附件指纹，重试不能重复建任务。
export function makeTasks(tasks, files, content, date, fileHashes) {
  const batch = submissionId({content,date,fileHashes})
  const validated = validate(tasks,files)
  const missing = files.findIndex((_,i)=>!validated.some(t=>t.files.includes(i+1)))
  if (missing>=0) throw Error('第 '+(missing+1)+' 个附件未关联任何项目')
  return validated.map((t,position)=>{
    const selected = t.files.map(n=>({...files[n-1],hash:fileHashes[n-1]}))
    const linkTo = tasks[position].linkTo
    if (linkTo != null && (!isWork({submit_type:t.kind}) || typeof linkTo!=='string' ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(linkTo)))
      throw Error('请重新选择关联作业')
    return {
      ...(linkTo ? {linkTo} : {}),
      id:position ? submissionId({content:batch+'#'+position,date}) : batch,
      subject:t.subject, content:t.title, is_completed:false, submit_type:t.kind,
      file_url:selected[0]?.url || null, file_type:selected[0]?.type || null,
      file_urls:selected.length ? JSON.stringify(selected) : null,
      task_meta:{batch,position,source:content,detail:t.detail,when:t.when}
    }
  })
}
