import { NextResponse } from 'next/server'
import sharp from 'sharp'
import pdf from 'pdf-parse'
import { callStudyAI } from '../_ai'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'
export const maxDuration = 60
export const dynamic = 'force-dynamic'

const MAX_PDF_BYTES = 3.2 * 1024 * 1024 // ~3.2MB raw (stays safely under Vercel 4.5MB JSON limit)
const MAX_PDF_TEXT_CHARS = 8000

function cleanText(text: string): string {
  return text
    .replace(/#{1,6}\s*/g, '')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function compressBase64Image(rawBase64: string): Promise<string> {
  const cleaned = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
  const buf = Buffer.from(cleaned, 'base64')
  try {
    const out = await sharp(buf)
      .rotate()
      .resize(1500, 1500, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toBuffer()
    return `data:image/jpeg;base64,${out.toString('base64')}`
  } catch {
    return `data:image/jpeg;base64,${cleaned}`
  }
}

export async function POST(request: Request) {
  try {
    const requiredCode = process.env.STUDY_ACCESS_CODE
    if (requiredCode) {
      const provided = request.headers.get('x-access-code') || ''
      if (provided !== requiredCode) {
        return NextResponse.json({ error: '访问码不正确，请在「我的 → 设置」核对' }, { status: 401 })
      }
    }

    const body = await request.json()
    const rawQuestion = String(body?.question || '').trim()
    const ctx = body?.context || null
    const imageBase64 = String(body?.imageBase64 || '').trim()
    const pdfBase64 = String(body?.pdfBase64 || '').trim()
    const fileName = String(body?.fileName || '').trim().slice(0, 80)

    const hasAttachment = Boolean(imageBase64 || pdfBase64)
    const question =
      rawQuestion ||
      (pdfBase64
        ? '请帮我梳理和讲解这份 PDF 资料里的重点内容或题目思路'
        : imageBase64
          ? '请帮我讲解这张图片里的题目或知识点，说清解题思路和易错点'
          : '')

    if (!question) {
      return NextResponse.json({ error: '请先输入你的问题，或上传图片/PDF 哦' }, { status: 400 })
    }
    if (question.length > 500) {
      return NextResponse.json({ error: '问题太长啦，请精简到 500 字以内' }, { status: 400 })
    }

    const contextBlock = ctx
      ? `\n【当前正在复习的知识点】\n科目：${ctx.subjectName || '初中学科'}\n题目：${ctx.prompt || ''}\n标准答案：${ctx.answer || ''}\n补充要点：${ctx.note || ''}\n`
      : ''

    let pdfTextBlock = ''
    let attachScannedPdfDataUri = ''

    if (pdfBase64) {
      const cleanedPdf = pdfBase64.replace(/^data:application\/pdf;base64,/, '')
      const pdfBuffer = Buffer.from(cleanedPdf, 'base64')
      if (pdfBuffer.length > MAX_PDF_BYTES) {
        return NextResponse.json(
          { error: 'PDF 文件有点大（请控制在 3MB 以内），可以截图发图片给我哦' },
          { status: 413 }
        )
      }

      let extracted = ''
      try {
        const parsed = await pdf(pdfBuffer)
        extracted = String(parsed?.text || '')
          .replace(/\r/g, '')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      } catch (err: any) {
        console.warn('[study/ask] pdf-parse failed, falling back to multimodal PDF:', err?.message)
      }

      if (extracted.replace(/\s+/g, '').length >= 30) {
        const clipped =
          extracted.length > MAX_PDF_TEXT_CHARS
            ? `${extracted.slice(0, MAX_PDF_TEXT_CHARS)}\n...(内容较长，已截取前 ${MAX_PDF_TEXT_CHARS} 字)`
            : extracted
        pdfTextBlock = `\n【学生上传的 PDF 文件：${fileName || '学习资料.pdf'}】\n${clipped}\n`
      } else {
        // Scanned / image-based PDF: send directly to multimodal model
        attachScannedPdfDataUri = `data:application/pdf;base64,${cleanedPdf}`
      }
    }

    const lengthRule = hasAttachment
      ? '1. 控制在 350 字以内，分点或分步骤讲清楚，不要用 Markdown 符号（不要 #、**、*）。'
      : '1. 控制在 150 字以内，不要长篇大论，不要用 Markdown 符号（不要 #、**、*）。'

    const systemPrompt = `你是「Ponyo」，一位温柔、聪明、说话简洁清晰的初中学习搭子，专门辅导一位初中女生（Qiqi）复习功课。

回答要求：
${lengthRule}
2. 严格按中国初中课本和考纲解释，绝不超纲。
3. 先用直观、易懂的语言讲清“怎么做 / 为什么”，最后附 1 句好记的「💡 记法：...」或「💡 易错点：...」。
4. 化学式、数学符号和角标尽量用 Unicode（如 H₂O、CO₂、Fe²⁺、x²、√、∠、△、↑、↓）。
5. 如果图片或 PDF 模糊看不清，如实温柔说明哪部分看不清并请她重新拍清晰一点。
6. 如果问题与学习无关，礼貌引导回到复习内容。`

    const textPrompt = `${contextBlock}${pdfTextBlock}学生提问：${question}`
    let userContent: any = textPrompt

    if (imageBase64) {
      userContent = [
        { type: 'text', text: textPrompt },
        { type: 'image_url', image_url: { url: await compressBase64Image(imageBase64) } }
      ]
    } else if (attachScannedPdfDataUri) {
      userContent = [
        { type: 'text', text: `${textPrompt}\n（附扫描版 PDF：${fileName || '学习资料.pdf'}）` },
        { type: 'image_url', image_url: { url: attachScannedPdfDataUri } }
      ]
    }

    const raw = await callStudyAI({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent }
      ],
      oidcToken: request.headers.get('x-vercel-oidc-token') ?? undefined,
      photo: Boolean(imageBase64 || attachScannedPdfDataUri),
      temperature: 0.35
    })

    return NextResponse.json({ answer: cleanText(raw) })
  } catch (e: any) {
    console.error('[study/ask] error:', e?.message)
    return NextResponse.json({ error: e?.message || '服务异常' }, { status: 502 })
  }
}
