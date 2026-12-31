'use client'
import React, { useState, useEffect } from 'react'
import { getHomework } from '../lib/actions'
import {art,icon,TaskSymbols} from './TaskArt'
import {splitTasks,materialView} from '../lib/task-view.mjs'
import './task-board.css'
import SubjectIcon from './SubjectIcon'
import { historicalVocabStatus } from '../lib/daily-vocab.mjs'
import { openPdfDirectlyForPrint } from '../lib/homework-pdf-print.mjs'

// ── 积分数据类型 ──────────────────────────────────────────────────────────
interface PointsData {
  total: number
  yesterday: { points: number; reason: string | null; hasRecord: boolean; date: string }
  todayIsWorkday: boolean
  tomorrowIsWorkday: boolean
  yesterdayWasWorkday: boolean
  ordinaryWeekend: boolean
  windowRestDays: number | null
  currentWindow: { windowStart: string; windowEnd: string } | null
}

function cleanMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s*/g, '')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^[\*\-]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const toBJDate = (ts: string) =>
  new Date(new Date(ts).getTime() + 8 * 3600_000).toISOString().slice(0, 10)

function shiftBJDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T12:00:00+08:00')
  d.setDate(d.getDate() + days)
  return toBJDate(d.toISOString())
}

function bjToday(): string {
  return toBJDate(new Date().toISOString())
}

function bjDateObj(dateStr: string): Date {
  return new Date(dateStr + 'T12:00:00+08:00')
}

export default function ChildDashboard() {
  const [panel,setPanel]=useState<{type:string,title:string,rows?:any[]} | null>(null)
  const [saving,setSaving]=useState('')
  const [onlyTodo,setOnlyTodo]=useState(false)
  const [fetchError,setFetchError]=useState(false)
  const [allHomework, setAllHomework] = useState<any[]>([])
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [pointsData, setPointsData] = useState<PointsData | null>(null)
  const [analyzing, setAnalyzing] = useState<Set<string>>(new Set())
  const [expandedFeedback, setExpandedFeedback] = useState<Set<string>>(new Set())
  const [localFeedback, setLocalFeedback] = useState<Record<string, string>>({})
  const [vocabStats, setVocabStats] = useState<{ holidays: Record<string, { label: string, completed: boolean }>, masteredCount: number, todayStatus: { completed: boolean, newCount: number, reviewCount: number } } | null>(null)
  const [vocabHistory, setVocabHistory] = useState<{ date: string, completed: boolean }[] | null>(null)
  const [vocabStreaks, setVocabStreaks] = useState<Record<string, number> | null>(null)
  
  // 📅 生成过去7天的北京日期数组
  const today = bjToday()
  const last7Days = Array.from({length: 7}, (_, i) => shiftBJDate(today, -i));
  
  // 默认选中“今天”
  const [selectedDate, setSelectedDate] = useState(last7Days[0]);

  const fetchPoints = async () => {
    try {
      const res = await fetch('/api/points', { cache: 'no-store' })
      if (res.ok) setPointsData(await res.json())
    } catch {}
  }

  const fetchVocabStats = async () => {
    try {
      // 同时调 today（幂等生成今天 session 并返回准确待学数量）和 stats（累计掌握数）
      const [statsRes, todayRes] = await Promise.all([
        fetch('/api/vocab/stats', { cache: 'no-store' }),
        fetch('/api/vocab/today', { cache: 'no-store' })
      ])
      const stats = statsRes.ok ? await statsRes.json() : {}
      const today = todayRes.ok ? await todayRes.json() : {}
      setVocabHistory(statsRes.ok && Array.isArray(stats.recentDays) ? stats.recentDays : null)
      setVocabStreaks(statsRes.ok && stats.streaks ? stats.streaks : null)
      setVocabStats({
        holidays: stats.holidays || {},
        masteredCount: stats.masteredCount ?? 0,
        todayStatus: {
          completed: !!today.completedToday,
          newCount: (today.newWords || []).length,
          reviewCount: (today.reviewWords || []).length
        }
      })
    } catch { setVocabHistory(null); setVocabStreaks(null) }
  }

  const fetchHW = async () => {
    setIsRefreshing(true)
    try {
      const data = await getHomework()
      setAllHomework(data || [])
      setFetchError(false)
    } catch { setFetchError(true) }
    finally { setIsRefreshing(false) }
  }

  useEffect(() => {
    fetchHW()
    fetchPoints()
    fetchVocabStats()
    const timer = setInterval(() => { fetchHW(); fetchPoints(); fetchVocabStats() }, 300000) // 每5分钟自动刷新
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!panel || saving) return
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown',close)
    return () => window.removeEventListener('keydown',close)
  },[panel,saving])

  const hasPendingImageTitle = allHomework.some(item => item.content === '图片作业（标题识别中）')
  useEffect(() => {
    if (!hasPendingImageTitle) return
    const timer = setInterval(fetchHW, 10000)
    const stop = setTimeout(() => clearInterval(timer), 60000)
    return () => { clearInterval(timer); clearTimeout(stop) }
  }, [hasPendingImageTitle])

  const openTextHomework = (content: string, print: boolean) => {
    const view = window.open('', '_blank')
    if (!view) { alert('请允许浏览器弹出窗口哦'); return }
    view.document.title = '作业内容'
    const text = view.document.createElement('pre')
    text.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:18px/1.8 sans-serif;max-width:800px;margin:32px auto;padding:0 20px;'
    text.textContent = content
    view.document.body.appendChild(text)
    if (print) { view.focus(); view.print() }
  }

  // 🚀 全自动打印函数（纯净 DOM 版，防 Vercel 报错）
  const handlePrint = (url: string, type: string) => {
    if (openPdfDirectlyForPrint(type, url, navigator.userAgent, navigator.platform, navigator.maxTouchPoints)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('请允许浏览器弹出窗口哦');
      return;
    }

    const isPdf = type === 'pdf' || /\.pdf(?:[?#]|$)/i.test(url);
    
    printWindow.document.write("<!DOCTYPE html><html><head><title>打印作业</title></head><body></body></html>");
    printWindow.document.close();
    
    const doc = printWindow.document;
    
    const style = doc.createElement('style');
    style.innerHTML = "@media print { @page { margin: 0; } body { margin: 0; padding: 0; } .no-print { display: none; } img, iframe { max-width: 100%; max-height: 100vh; object-fit: contain; } } body { margin: 0; display: flex; flex-direction: column; align-items: center; height: 100vh; background: #fff; font-family: sans-serif;} .header { width: 100%; padding: 15px; text-align: center; color: #666; font-size: 14px; background: #f8f9fa; border-bottom: 1px solid #eee; } .content { flex: 1; width: 100%; display: flex; justify-content: center; align-items: center; } .back-btn { display: inline-block; margin-top: 12px; padding: 10px 28px; background: #2563eb; color: #fff; font-size: 15px; font-weight: bold; border: none; border-radius: 10px; cursor: pointer; }";
    doc.head.appendChild(style);

    const header = doc.createElement('div');
    header.className = "header no-print";
    const tip = isPdf ? '⚠️ iPad 提示：如果未自动弹出打印界面，请点击下方文档，点击右上角 <b>“共享 ↗”</b> 选择 <b>“打印”</b>。' : '正在准备打印机，请稍候...';
    header.innerHTML = '<div>' + tip + '</div><button class="back-btn" onclick="window.close()">← 返回作业主页</button>';
    doc.body.appendChild(header);

    const content = doc.createElement('div');
    content.className = "content";
    
    if (isPdf) {
      const iframe = doc.createElement('iframe');
      iframe.src = url;
      iframe.style.width = "100%";
      iframe.style.height = "100%";
      iframe.style.border = "none";
      iframe.onload = () => setTimeout(() => printWindow.print(), 1500);
      content.appendChild(iframe);
    } else {
      const img = doc.createElement('img');
      img.src = url;
      img.onload = () => setTimeout(() => printWindow.print(), 500);
      content.appendChild(img);
    }
    
    doc.body.appendChild(content);
  };

  const handleAnalyze = async (id: string) => {
    setAnalyzing(prev => new Set(prev).add(id))
    try {
      // 1. 触发分析（异步）
      const res = await fetch('/api/homework/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      })
      const data = await res.json()
      if (!res.ok) throw Error(data.error || 'AI 检查失败')
      // 已有缓存结果直接展示
      if (data.feedback) {
        setLocalFeedback(prev => ({ ...prev, [id]: data.feedback }))
        setExpandedFeedback(prev => new Set(prev).add(id))
        return
      }
      // pending: 开始轮询
      if (data.pending) {
        for (let i = 0; i < 60; i++) {  // 最多 60×5s = 5 分钟
          await new Promise(r => setTimeout(r, 5000))
          try {
            const statusRes = await fetch(`/api/homework/analyze?id=${id}`)
            const status = await statusRes.json()
            if (status.feedback) {
              setLocalFeedback(prev => ({ ...prev, [id]: status.feedback }))
              setExpandedFeedback(prev => new Set(prev).add(id))
              return
            }
            if (status.pending === false && !status.feedback) {
              // 分析失败（已被重置为 null）
              alert('AI 分析失败，请稍后重试')
              return
            }
          } catch {}
        }
        alert('AI 分析超时（5 分钟仍未完成），请稍后刷新页面查看')
      }
    } catch (e: any) {
      alert('AI 分析触发失败：' + e.message)
    } finally {
      setAnalyzing(prev => { const s = new Set(prev); s.delete(id); return s })
    }
  }

  const isTodaySelected = selectedDate === last7Days[0];

  // 今天所属的积分窗口（假期/周末时非空）
  const currentWindow = pointsData?.currentWindow ?? null

  // 💡 作业过滤：
  //   - 选的是「今天」且处于非正常窗口 → 聚合整个窗口内的作业（放假前一天到假期最后一天）
  //   - 其他情况 → 只显示当日作业
  const displayHomework = (() => {
    if (isTodaySelected && currentWindow) {
      const { windowStart, windowEnd } = currentWindow
      return allHomework.filter((item: any) => {
        const d = toBJDate(item.created_at)
        return d >= windowStart && d <= windowEnd
      })
    }
    return allHomework.filter((item: any) => toBJDate(item.created_at) === selectedDate)
  })()

  // 动态计算顶部面板的显示信息
  const displayDateObj = bjDateObj(selectedDate);
  const displayDateStr = displayDateObj.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });

  // 📋 今日得分规则（根据星期几+调休工作日动态生成）
  const getTodayScoreGuide = () => {
    const wd = new Date().getDay() // 0=日,1=一,...,6=六
    const todayWorkday     = pointsData?.todayIsWorkday      ?? false
    const tomorrowWorkday  = pointsData?.tomorrowIsWorkday   ?? false
    const yesterdayWorkday = pointsData?.yesterdayWasWorkday ?? false
    const restDays         = pointsData?.windowRestDays      ?? 2
    const mult             = pointsData?.ordinaryWeekend ? 1 : restDays + 1

    // ── 上学日：周一~周四 / 调休当天 / 明天调休（今晚按上学日截止）
    const isSchoolDay = (wd >= 1 && wd <= 4) || todayWorkday || (tomorrowWorkday && !pointsData?.currentWindow)
    if (isSchoolDay) {
      // 调休周六特殊处理：今天是上班日，但明天（周日）是唯一假期
      // 显示明日假期窗口规则，让学生了解明天的积分策略
      if (todayWorkday && wd === 6) {
        return {
          title: `📋 明日假期规则（假期×${mult}）`,
          rows: [
            { icon: '🏅', desc: '明天下午 4:00 前完成', pts: `+${10 * mult}`, cls: 'g10' },
            { icon: '⭐', desc: '明天下午 6:00 前完成', pts: `+${8  * mult}`, cls: 'g8'  },
            { icon: '✨', desc: '明天晚上 9:00 前完成', pts: `+${6  * mult}`, cls: 'g6'  },
            { icon: '😴', desc: '没完成',              pts: '0',             cls: 'g0'  },
          ]
        }
      }
      let tag = '📋 今日得分规则'
      if (!todayWorkday && tomorrowWorkday) tag = '📋 明日调休·今晚截止规则'
      return {
        title: tag,
        rows: [
          { icon: '🏅', desc: '晚 9:00 前完成',   pts: '+5',  cls: 'g10' },
          { icon: '⭐', desc: '晚 9:30 前完成',   pts: '+3',  cls: 'g8'  },
          { icon: '✨', desc: '晚 10:00 前完成',   pts: '+1',  cls: 'g6'  },
          { icon: '😴', desc: '没完成',            pts: '0',   cls: 'g0'  },
        ]
      }
    }

    // ── 周日
    if (wd === 0) {
      if (yesterdayWorkday) {
        // 昨天（周六）是调休上班日 → 只有今天1天假
        return {
          title: `📋 今日截止规则（假期×${mult}）`,
          rows: [
            { icon: '🏅', desc: '下午 4:00 前完成', pts: `+${10 * mult}`, cls: 'g10' },
            { icon: '⭐', desc: '下午 6:00 前完成', pts: `+${8  * mult}`, cls: 'g8'  },
            { icon: '✨', desc: '晚上 9:00 前完成', pts: `+${6  * mult}`, cls: 'g6'  },
            { icon: '😴', desc: '没完成',           pts: '0',             cls: 'g0'  },
          ]
        }
      }
      // 正常双休周日（最后一天）—— 10分窗口昨天已过
      return {
        title: pointsData?.ordinaryWeekend ? '📋 周日截止规则' : `📋 周日截止规则（假期×${mult}）`,
        rows: [
          { icon: '⭐', desc: '中午 12:00 前完成', pts: `+${8 * mult}`, cls: 'g8'  },
          { icon: '✨', desc: '下午 6:00 前完成',  pts: `+${6 * mult}`, cls: 'g6'  },
          { icon: '😴', desc: '下午6点后未完成',   pts: '0',            cls: 'g0'  },
        ]
      }
    }

    // ── 周六（非调休，正常休息）
    if (wd === 6) {
      return {
        title: pointsData?.ordinaryWeekend ? '📋 周末得分规则' : `📋 周末得分规则（假期×${mult}）`,
        rows: [
          { icon: '🏅', desc: '今天下午 6:00 前完成',    pts: `+${10 * mult}`, cls: 'g10' },
          { icon: '⭐', desc: '明天(周日)中午前完成',    pts: `+${8  * mult}`, cls: 'g8'  },
          { icon: '✨', desc: '明天(周日)下午 6:00 前完成', pts: `+${6 * mult}`, cls: 'g6'  },
          { icon: '😴', desc: '没完成',                  pts: '0',             cls: 'g0'  },
        ]
      }
    }

    // ── 周五（正常双休前）
    return {
      title: pointsData?.ordinaryWeekend ? '📋 周末得分规则' : `📋 周末得分规则（假期×${mult}）`,
      rows: [
        { icon: '🏅', desc: '明天(周六)下午 6:00 前完成', pts: `+${10 * mult}`, cls: 'g10' },
        { icon: '⭐', desc: '周日中午 12:00 前完成',      pts: `+${8  * mult}`, cls: 'g8'  },
        { icon: '✨', desc: '周日下午 6:00 前完成',       pts: `+${6  * mult}`, cls: 'g6'  },
        { icon: '😴', desc: '没完成',                    pts: '0',             cls: 'g0'  },
      ]
    }
  }
  const scoreGuide = getTodayScoreGuide()

  // 英语单词必做任务：只要是「今天」且有词可学（或已完成）就必做，无论当天有没有布置作业
  const holiday = vocabStats?.holidays[selectedDate]
  const vocabToday = vocabStats?.todayStatus
  const historicalStatus = holiday?.completed ?? historicalVocabStatus(vocabHistory, selectedDate)
  const hasVocabTask = isTodaySelected
    ? !!vocabToday && (vocabToday.completed || (vocabToday.newCount + vocabToday.reviewCount) > 0)
    : historicalStatus !== null
  const vocabDone = isTodaySelected ? hasVocabTask && !!vocabToday?.completed : historicalStatus === true

  const {groups,notices,work} = splitTasks(displayHomework)
  const total = work.length + Number(hasVocabTask)
  const done = work.filter(r=>r.is_completed).length + Number(vocabDone)
  const pending = notices.filter(n=>!n.is_completed).length
  const visible = row => !onlyTodo || !row.is_completed
  const visibleNotices = notices.filter(visible)
  const streak = vocabStreaks?.[selectedDate]

  function filesOf(row) {
    let files:any[] = []
    try { files = JSON.parse(row.file_urls || '[]') || [] } catch {}
    if (!files.length && row.file_url) files = [{url:row.file_url,type:row.file_type}]
    return files.filter(f=>typeof f?.url==='string' && /^https:\/\//.test(f.url))
  }
  function checked(id:string, value=true) {
    setAllHomework(rows=>rows.map(r=>r.id===id ? {...r,is_completed:value} : r))
    setPanel(null)
    fetchPoints()
    fetchHW()
  }
  async function confirmItem(row) {
    if (saving) return
    if(row.is_completed && !confirm('撤销「'+row.content+'」的反馈？'))return
    setSaving(row.id)
    try {
      const res=await fetch('/api/homework/complete',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:row.id,undo:!!row.is_completed,confirmed:panel?.type==='confirm'})})
      const result=await res.json()
      if(!res.ok || !result.success)throw Error(result.error || '操作失败，请重试')
      checked(row.id,!row.is_completed)
    } catch(e:any){alert('未能保存，请刷新核对。'+e.message)}
    finally {setSaving('')}
  }
  function attachments(row,print=false) {
    const files=filesOf(row).filter(f=>f.type!=='audio')
    if(!files.length) return openTextHomework([row.content,row.task_meta?.detail].filter(Boolean).join('\n'),print)
    if(files.length>1) return setPanel({type:print?'print':'preview',title:row.content,rows:[row]})
    if(print && files[0].type!=='word') return handlePrint(files[0].url,files[0].type)
    window.open(files[0].url,'_blank','noopener,noreferrer')
  }
  function fileRows(rows,printing=false) {
    const unique=new Map<string,any>()
    for(const row of rows) for (const f of filesOf(row)) unique.set(f.url,f)
    return Array.from(unique.values()).map((f,i)=>
      <div key={f.url}>
        {f.type==='audio'?<audio src={f.url} controls/>:<>
          <div className="row"><a href={f.url} className="source-file" target="_blank" rel="noreferrer">{i+1}. {f.filename || '查看附件'}</a>
          {f.type!=='word' && <button className="act printbtn" onClick={()=>handlePrint(f.url,f.type)}>{icon('printer')}打印{printing?'第'+(i+1)+'份':''}</button>}</div>
          {f.type==='image' && <img src={f.url} alt={'题图 '+(i+1)}/>}
        </>}
      </div>)
  }
  function task(row) {
    const meta=row.task_meta
    const offline=row.submit_type==='offline'
    const audio=row.submit_type==='audio'
    const complete=row.is_completed
    const linkedMaterial=meta?.links?.length && filesOf(row).some(f=>f.type!=='audio')
    const print=linkedMaterial || (!audio && (!meta || ['suggest','print'].includes(row.submit_type)))
    const kinds=[row.submit_type,...(meta?.links||[]).map(l=>l.kind)]
    const label=kinds.includes('print')?'需要打印':kinds.includes('suggest')?'建议打印':'线下完成'
    const detail=[meta?.when,meta?.detail,materialView(row)].filter(Boolean).join(' · ')
    const feedback=localFeedback[row.id] || row.ai_feedback
    const expanded=expandedFeedback.has(row.id)
    return <div className={'work '+(print?'print':'offline')+(complete?' checked':'')} key={row.id}>
      <div className="kicon">{icon(complete?'check':print?'printer':/读|背诵|复习第/.test(row.content)?'read':'pen',23)}</div>
      <div className="descr">
        <h3>{!meta && row.content?.length>40 ? <button className="original" onClick={()=>setPanel({type:'source',title:row.subject+'作业',rows:[row]})}>{row.content}</button>:row.content}</h3>
        <p><strong>{label}</strong>{detail && <><i className="sep"/>{detail}</>}</p>
        {filesOf(row).filter(f=>f.type==='audio').map(f=><audio key={f.url} controls src={f.url}/>)}
        {!print && filesOf(row).some(f=>f.type!=='audio') && <button className="source-file" onClick={()=>attachments(row)}>{icon('eye')}查看附件</button>}
        {complete && !offline && !audio && (row.proof_image || feedback) && (feedback && feedback!=='__PROCESSING__' ? <>
          <button className="feedback-toggle" onClick={()=>setExpandedFeedback(prev=>{
            const s=new Set(prev)
            if(expanded)s.delete(row.id)
            else s.add(row.id)
            return s
          })}>{expanded?'收起批改':'查看 AI 批改'}</button>
          {expanded && <p>{cleanMarkdown(feedback)}</p>}
        </> : <button className="feedback-toggle" disabled={analyzing.has(row.id)} onClick={()=>handleAnalyze(row.id)}>{analyzing.has(row.id)?'分析中…':'AI 检查作业'}</button>)}
      </div>
      <div className="todo">
        {print && <><button className="act" onClick={()=>attachments(row)}>{icon('eye')}预览</button>
        <button className="act printbtn" onClick={()=>attachments(row,true)}>{icon('printer')}打印</button></>}
        {complete && !offline ? <span className="act done">{icon('checkin')}已完成</span> :
          <button className={'act wide '+(complete?'done':'confirm')} disabled={!!saving}
            onClick={()=>complete ? confirmItem(row) : setPanel({type:'confirm',title:'这项作业完成了吗？',rows:[row]})}>
            {icon(complete?'checkin':'circle')}{complete?'已完成':'是否完成'}
          </button>}
      </div>
    </div>
  }
  const panelRows=panel?.rows || []
  return <div className="student-board">
    <TaskSymbols/>
    <div className="wrap">
      <header className="top">{art('rocket','rocket')}
        <div className="identity"><h1>{!isTodaySelected?'历史任务':currentWindow?'假期任务':'今日任务'}</h1>
          <button className="date" onClick={()=>setPanel({type:'dates',title:'查看哪一天？'})}>{icon('calendar',17)}
            {isTodaySelected && currentWindow ? currentWindow.windowStart.slice(5)+' 至 '+currentWindow.windowEnd.slice(5) : displayDateStr}{icon('chev',14)}</button>
        </div>
        <button className="filter" role="switch" aria-checked={onlyTodo} onClick={()=>setOnlyTodo(!onlyTodo)}><i/>只看待办</button>
        <div className="progress"><div className="caption">作业进度<span><b>{done}</b> / {total}</span></div>
          <div className="meter">{Array.from({length:Math.min(24,total)||1},(_,i)=><i key={i} className={i<Math.round(done*Math.min(total,24)/(total||1))?'on':''}/>)}</div></div>
        <button className="points" aria-label="总积分与得分规则" onClick={()=>setPanel({type:'points',title:'我的积分'})}>
          {art('star')}<span><b>{pointsData?.total??'—'}</b> 分</span></button>
        <button className="round" aria-label="刷新" onClick={()=>{fetchHW();fetchPoints();fetchVocabStats()}} disabled={isRefreshing}>{icon('refresh',22)}</button>
      </header>
      {fetchError && <p className="allclear" role="alert">作业加载失败，请刷新重试</p>}
      <main className={visibleNotices.length ? undefined : 'no-notices'}>
        <div className="stack subjects">
          {!work.length && !fetchError && <section className="card allclear">{isRefreshing?'正在加载…':isTodaySelected?'今日暂无作业记录':'当日暂无作业记录'}</section>}
          {groups.map(({subject,tasks,references})=><section className="card topic" key={subject}>
            <div className="head">{subject==='语文'?art('book'):subject==='数学'?art('math'):<SubjectIcon subject={subject}/>}
              <h2>{subject}</h2><div className="count"><b>{tasks.filter(t=>t.is_completed).length}</b> / {tasks.length} 已完成</div>
              <button className="source" onClick={()=>setPanel({type:'source',title:subject+'老师的要求',rows:tasks.concat(references)})}>{icon('copy',17)}原文与附件{icon('chev',14)}</button>
            </div>
            {tasks.filter(visible).map(task)}
            {!!tasks.length && !tasks.some(visible) && <p className="allclear">本学科作业已全部完成</p>}
            {references.map(r=><div className="footrow" key={r.id}><span>{icon('list')}{r.content}</span>
              <button onClick={()=>setPanel({type:'reference',title:r.content,rows:[r]})}>核对学号{icon('chev',16)}</button></div>)}
          </section>)}
        </div>
        <aside className="stack aside">
          <section className="card words">
            {(!onlyTodo||!vocabDone) && <div className="daily">{art('deck','deck')}<h2>天天背单词</h2>
              <p>{holiday ? holiday.label + (vocabDone ? '已完成' : '只需完成一次') : vocabDone?'已完成':!isTodaySelected?historicalStatus===null?'状态暂不可用':'未完成':vocabToday?
                '抽查 '+vocabToday.reviewCount+' 个词'+(vocabToday.newCount?'，新词 '+vocabToday.newCount+' 个':''):'加载中…'}
              {typeof streak==='number' && <span className="streak">连续打卡 {streak} 次</span>}</p>
              {isTodaySelected && <a className="start" href="/words">{vocabDone?'再练一组':'开始学习'}{icon('chev',18)}</a>}</div>}
            <a className="free" href="/wordbook">{icon('read',22)}必考单词本<small>自由学习</small>{icon('chev',18)}</a>
          </section>
          {!!visibleNotices.length && <section className="card notices"><div className="head">{art('horn')}<h2>老师通知</h2><span className="count">{pending?pending+' 条待确认':'全部已确认'}</span></div>
            <div className="notegrid">{visibleNotices.map((r,i)=>{
              const parent=r.submit_type==='relay'
              return <article key={r.id} className="note">
                <div className={'tag '+['','blue','lilac'][i%3]}>{icon('timer',16)}{r.task_meta?.when||r.subject}</div>
                <h3>{r.content}</h3><p>{r.task_meta?.detail}</p>
                {(filesOf(r).length>0||r.task_meta?.source) && <button className="notice-file" onClick={()=>setPanel({type:'source',title:r.content,rows:[r]})}>查看原文{icon('chev',14)}</button>}
                <button disabled={!!saving} onClick={()=>confirmItem(r)} className={'ack'+(r.is_completed?' done':'')}>
                  {icon(r.is_completed?'checkin':parent?'speaker':'check')}{r.is_completed?(parent?'已转告家长':'已知晓'):(parent?'我已转告':'我知道了')}</button>
              </article>
            })}</div>
          </section>}
        </aside>
      </main>
    </div>
    {panel && <div className="dialog" onClick={e=>{if(e.target===e.currentTarget && !saving)setPanel(null)}}>
      <section className={'sheet '+(['print','preview','source'].includes(panel.type)?'big':'')} role="dialog" aria-modal="true" aria-label={panel.title}>
        <div className="shead"><h2>{panel.title}</h2><button aria-label="关闭" className="round" disabled={!!saving} onClick={()=>setPanel(null)}>{icon('close')}</button></div>
        {panel.type==='dates' && <div className="date-grid">{last7Days.map((d,i)=><button key={d} className={'act '+(selectedDate===d?'send':'')} onClick={()=>{setSelectedDate(d);setPanel(null);setOnlyTodo(false)}}>
          {i?bjDateObj(d).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric',weekday:'short'}):'今天'}</button>)}</div>}
        {panel.type==='points' && <><p>总积分 {pointsData?.total??'—'} 分 · 昨日获得 {pointsData?.yesterday?.points??'—'} 分</p><p>{pointsData?.yesterday?.reason}</p>
          <h3>{scoreGuide?.title}</h3>{scoreGuide?.rows.map(r=><div key={r.desc} className="row"><span>{r.icon} {r.desc}</span><b>{r.pts} 分</b></div>)}</>}
        {panel.type==='source' && Array.from(new Set<string>(panelRows.flatMap(r=>[r.task_meta?.source||r.content,...(r.task_meta?.links||[]).map(l=>l.source||l.title)]))).map(s=><p key={s}>{s}</p>)}
        {panel.type==='print' && <p>请逐份打印，做完后回到作业列表确认完成。</p>}
        {panel.type==='reference' && <p>{panelRows[0].task_meta.detail}</p>}
        {panel.type==='confirm'?<>
          <p className="confirm-task">{panelRows[0].subject && <span>{panelRows[0].subject} · </span>}{panelRows[0].content}</p>
          <div className="bottom">
            <button className="act" disabled={!!saving} onClick={()=>setPanel(null)}>取消</button>
            <button className="act send" disabled={!!saving} onClick={()=>confirmItem(panelRows[0])}>
              {icon('check')}{saving?'保存中…':'确认完成'}
            </button>
          </div>
        </>:fileRows(panelRows,panel.type==='print')}
      </section>
    </div>}
  </div>
}
