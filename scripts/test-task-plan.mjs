import assert from 'node:assert/strict'
import { makeTasks, parseDraft, readFiles } from '../lib/task-plan.mjs'
import { splitTasks } from '../lib/task-view.mjs'
const base='https://test.supabase.co'
const files=readFiles({file_urls:[1,2,3].map(i=>({type:'image',url:base+'/storage/v1/object/public/attachments/'+i+'.jpg'}))},base)
assert.throws(()=>readFiles({file_urls:[{type:'pdf',url:'https://other.test/1.pdf'}]},base))
const task={title:' 订正小测 ',subject:'数学',kind:'offline',detail:'错题订正两遍',files:[1]}
const plan=[task,{...task,title:'校本第62页'}, {...task,subject:'语文',title:'拼音',kind:'suggest',files:[3,2]}, {...task,title:'回执签字',kind:'relay'}, {...task,title:'明天拉歌',kind:'notice'}, {...task,title:'学号',kind:'reference'}]
const build=t=>makeTasks(t,files,'原文','2026-12-30',['a','b','c'])
assert.throws(()=>build([]))
for(const patch of [{files:[0]},{files:[4]},{kind:'misc'},{title:' '},{kind:'print',files:[]},{subject:''}]) assert.throws(()=>build([{...task,...patch}]))
const rows=build(parseDraft('```json\n'+JSON.stringify({tasks:plan})+'\n```',files))
assert.equal(rows[0].content,'订正小测')
assert.deepEqual(JSON.parse(rows[2].file_urls).map(x=>x.url),[files[2].url,files[1].url])
assert.equal(new Set(rows.map(r=>r.id)).size,6)
assert.deepEqual(build(plan).map(r=>r.id),rows.map(r=>r.id))
const legacy={id:'legacy',subject:'数学',content:'原作业',is_completed:true}
const {groups,notices,work}=splitTasks([rows[2],legacy,...rows.filter(r=>r!==rows[2])])
assert.equal(groups.length,2)
assert.equal(groups.find(g=>g.subject==='数学').tasks.length,3)
assert.equal(groups.find(g=>g.subject==='数学').references.length,1)
assert.equal(notices.length,2)
assert.equal(work.length,4)
console.log('task plan passed')
const { recognizeTasks } = await import('../lib/task-ai.mjs')
const ai = {isVertex:true,model:'google/gemini-4-hydrogen',endpoint:'https://aiplatform.googleapis.com/v1/projects/test/locations/global/endpoints/openapi/chat/completions',getToken:async()=> 'test'}
const tasks = await recognizeTasks('数学 第62页', [{type:'pdf',filename:'作业.pdf'}],[Buffer.from('%PDF-scan')],ai,async(url,opts)=>{
  assert.ok(url.endsWith('gemini-4-hydrogen:generateContent'))
  const body = JSON.parse(opts.body)
  assert.ok(JSON.stringify(body).includes('第62页'))
  assert.ok(JSON.stringify(body).includes('application/pdf'))
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({tasks:[task]})}]}}]})
})
assert.equal(tasks[0].subject,'数学')
assert.throws(()=>build([task]),/附件/)
