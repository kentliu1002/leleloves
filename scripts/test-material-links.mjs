import assert from 'node:assert/strict'
import { recognizeTasks } from '../lib/task-ai.mjs'
import { makeTasks } from '../lib/task-plan.mjs'
import { materialView } from '../lib/task-view.mjs'

const file={url:'https://example.test/math.pdf',type:'pdf',filename:'第五单元.pdf'}
const item={subject:'数学',kind:'suggest',title:'完成第五单元试卷',files:[1]}
const target={id:'b9e992a8-62ee-41f4-bb54-1579116183f7',subject:'数学',title:'订正第五单元试卷',materials:[]}
const ai={getToken:async()=>'test',model:'test'}
async function draft(task,files=[file],options=[target]) {
  return recognizeTasks(files.length?'':'数学 第五单元试卷做完后订正',files,files.map(()=>Buffer.from('pdf')),ai,async(_,o)=>{
    assert.ok(o.body.includes('订正第五单元试卷'))
    assert.ok(!o.body.includes(target.id))
    return Response.json({choices:[{message:{content:JSON.stringify({tasks:[task]})}}]})
  },options)
}
assert.equal((await draft({...item,match:1}))[0].suggestedId,target.id)
assert.equal((await draft({...item,match:2}))[0].suggestedId,undefined)
assert.equal((await draft({...item,subject:'语文',match:1}))[0].suggestedId,undefined)
assert.equal((await draft({...item,kind:'notice',match:1}))[0].suggestedId,undefined)
assert.equal((await draft({...item,match:-1}))[0].ambiguous,true)
const repeated=await draft({...item,match:1},[file],[target,{...target,id:'another'}])
assert.equal(repeated[0].suggestedId,undefined)
assert.equal(repeated[0].ambiguous,true)
const text={...item,files:[],kind:'offline',match:1}
assert.equal((await draft(text,[]))[0].suggestedId,undefined)
assert.equal((await draft(text,[],[{...target,materials:['卷子.pdf']}]))[0].suggestedId,target.id)
const make=t=>makeTasks([t],[file],'','2027-01-01',['hash'])[0]
assert.equal(make({...item,suggestedId:target.id}).linkTo,undefined)
assert.equal(make({...item,linkTo:target.id}).linkTo,target.id)
assert.equal(JSON.parse(make(item).file_urls)[0].hash,'hash')
assert.throws(()=>make({...item,linkTo:'invalid'}))
assert.throws(()=>make({...item,kind:'relay',linkTo:target.id}))
const attached=materialView({content:'第五单元试卷',task_meta:{links:[{title:'完成第五单元试卷',detail:'请订正',when:'周一',source:'老师文字'}]}})
assert.ok(attached.includes('请订正') && attached.includes('周一'))
console.log('material recommendations, reverse matches and explicit choices passed')
