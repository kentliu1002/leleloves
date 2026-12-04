import { NextResponse } from 'next/server';
import { waitUntil } from '@vercel/functions';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import pdf from 'pdf-parse';
import { recognizeSubject, recognizeSubjectForPublish } from '../../../lib/homework-subject.mjs';
import { IMAGE_TITLE_PENDING, needsImageTitle, recognizeImageTitle } from '../../../lib/homework-image-title.mjs';
import { ensureTodayRecurringHomework } from '../../../lib/recurring-homework.js';
import { findRecentDuplicate, submissionId } from '../../../lib/homework-dedup.mjs';

// 1. 核心防线：强制声明为 nodejs 环境，确保 pdf-parse 兼容性，预防 405 错误
export const runtime = 'nodejs';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const CRON_SECRET = process.env.CRON_SECRET;

// service_role 客户端：读取开启了 RLS 的 recurring_homework，并生成当日固定作业
const svc = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);


async function retryPendingSubject(row: any, oidcToken: string) {
  try {
    let files: any[] = [];
    try { files = JSON.parse(row.file_urls || '[]'); } catch {}
    const first = files[0] || {};
    const generic = /^待识别\d+$/.test(row.content || '');
    const subject = await recognizeSubject({
      apiKey: OPENAI_API_KEY,
      oidcToken,
      fallbackUrl: CRON_SECRET ? 'https://www.leleloves.cn/api/homework/subject-relay' : undefined,
      fallbackKey: CRON_SECRET,
      text: generic ? '' : row.content,
      filename: first.filename || '',
      imageUrl: row.file_type === 'image' ? row.file_url : undefined
    });
    let content = row.content;
    if (generic) {
      const todayStr = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const { count } = await svc.from('homework').select('*', { count: 'exact', head: true })
        .eq('subject', subject).gte('created_at', `${todayStr}T00:00:00+08:00`);
      content = `${subject}${(count || 0) + 1}`;
    }
    const { error } = await svc.from('homework').update(generic ? { subject, content } : { subject }).eq('id', row.id).eq('subject', '待识别');
    if (error) throw error;
  } catch (error: any) {
    console.error('[subject] background retry failed:', error.message);
  }
}

async function retryImageTitle(row: any, oidcToken: string) {
  try {
    const title = await recognizeImageTitle({
      imageUrl: row.file_url,
      apiKey: OPENAI_API_KEY,
      oidcToken,
      fallbackUrl: CRON_SECRET ? 'https://www.leleloves.cn/api/homework/subject-relay' : undefined,
      fallbackKey: CRON_SECRET
    });
    const { error } = await svc.from('homework').update({ content: title }).eq('id', row.id).eq('content', IMAGE_TITLE_PENDING);
    if (error) throw error;
  } catch (error: any) {
    console.error('[image-title] background retry failed:', error.message);
  }
}

// ==========================================
// 🚀 POST: 处理作业上传与 AI 识别
// ==========================================
export async function POST(request: Request) {
  try {
    const oidcToken = request.headers.get('x-vercel-oidc-token') || '';
    const body = await request.json();
    const { filename, file_url, file_urls } = body;
    let content = body.content || '';
    let extractedText = '';
    const cnDate = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const attachmentUrls: string[] = Array.from(new Set([
      ...(file_url ? [file_url] : []),
      ...(Array.isArray(file_urls) ? file_urls.map(file => file.url).filter(Boolean) : [])
    ]));
    const fileHashes = await Promise.all(attachmentUrls.map(async url => {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('读取作业附件失败，请重新上传');
      return createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
    }));
    const id = submissionId({ filename, content, date: cnDate, fileHashes });

    // 附件按实际内容生成编号；纯文字保留短时间重试去重。
    const recentSince = new Date(Date.now() - 2 * 60_000).toISOString();
    const { data: recentRows, error: recentError } = await svc
      .from('homework')
      .select('id, content, subject, file_urls')
      .gte('created_at', recentSince)
      .order('created_at', { ascending: false });
    if (recentError) throw recentError;
    let duplicate = attachmentUrls.length ? null : findRecentDuplicate(recentRows || [], { filename, content });
    if (attachmentUrls.length) {
      const { data, error } = await svc.from('homework').select('content, subject').eq('id', id).maybeSingle();
      if (error) throw error;
      duplicate = data;
    }
    if (duplicate) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        subject: duplicate.subject,
        finalName: duplicate.content
      });
    }

    // 根据实际 URL 后缀纠正 file_type（防止客户端传错）
    let file_type = body.file_type as string;
    if (file_url) {
      const urlExt = file_url.split('?')[0].split('.').pop()?.toLowerCase() || '';
      if (['mp3', 'm4a', 'wav', 'ogg', 'aac'].includes(urlExt)) file_type = 'audio';
      else if (urlExt === 'pdf') file_type = 'pdf';
      else if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(urlExt)) file_type = 'image';
    }

    // A. 处理 PDF 文本提取 (通过 URL 下载)
    if (file_type === 'pdf' && file_url) {
      try {
        const fileRes = await fetch(file_url);
        const buffer = Buffer.from(await fileRes.arrayBuffer());
        const pdfData = await pdf(buffer);
        extractedText = pdfData.text.substring(0, 1000);
      } catch (e) {
        console.error("PDF解析异常:", e);
      }
    }

    // B. 调用 AI 分析
    const subjectResult = await recognizeSubjectForPublish({
      text: extractedText || content,
      filename: filename
    });
    const aiSubject = subjectResult.subject;

    // C. 智能自动命名逻辑 (学科 + 序号)
    const imageTitlePending = !!file_url && needsImageTitle({ content, contentProvided: body.contentProvided, fileType: file_type, files: Array.isArray(file_urls) ? file_urls : [] });
    const isGeneric = !content.trim() || /^(wx_|mmexport|img_|image_|\d{10,})/i.test(content);
    if (imageTitlePending) {
      content = IMAGE_TITLE_PENDING;
    } else if (isGeneric) {
      const cnTime = new Date(new Date().getTime() + 8 * 60 * 60 * 1000);
      const todayStr = cnTime.toISOString().split('T')[0];
      
      const { count } = await svc
        .from('homework')
        .select('*', { count: 'exact', head: true })
        .eq('subject', aiSubject)
        .gte('created_at', `${todayStr}T00:00:00+08:00`);
        
      content = `${aiSubject}${(count || 0) + 1}`;
    }

    // D. 写入数据库
    const { error: insertError } = await svc.from('homework').insert([{
      id,
      content: content,
      subject: aiSubject,
      file_url: file_url,
      file_type: file_type,
      file_urls: Array.isArray(file_urls) && file_urls.length > 0 ? JSON.stringify(file_urls) : null,
      is_completed: false
    }]);

    if (insertError?.code === '23505') {
      const { data: existing } = await svc.from('homework').select('content, subject').eq('id', id).single();
      return NextResponse.json({
        success: true,
        duplicate: true,
        subject: existing?.subject || aiSubject,
        finalName: existing?.content || content
      });
    }
    if (insertError) throw insertError;

    if (imageTitlePending) waitUntil(retryImageTitle({ id, file_url }, oidcToken));
    if (subjectResult.pending) {
      waitUntil(retryPendingSubject({ id, content, file_url, file_type, file_urls: Array.isArray(file_urls) ? JSON.stringify(file_urls) : file_urls }, oidcToken));
    }

    return NextResponse.json({ 
      success: true, 
      subject: aiSubject, 
      finalName: content,
      subjectPending: subjectResult.pending
    });

  } catch (err: any) {
    console.error("API 报错:", err.message);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==========================================
// 🚀 GET: 获取历史记录 (拉取最新 50 条)
// ==========================================
export async function GET(request: Request) {
  try {
    const oidcToken = request.headers.get('x-vercel-oidc-token') || '';
    try { await ensureTodayRecurringHomework(svc); } catch (e) { console.error('生成固定作业失败:', e); }
    const { data, error } = await svc
      .from('homework')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
      
    if (error) throw error;
    const titleRows = (data || []).filter(row => row.content === IMAGE_TITLE_PENDING && row.file_type === 'image' && row.file_url);
    if (titleRows.length) waitUntil(Promise.all(titleRows.slice(0, 3).map(row => retryImageTitle(row, oidcToken))));
    const pendingRows = (data || []).filter(row => row.subject === '待识别');
    if (pendingRows.length) waitUntil((async () => {
      for (const row of pendingRows.slice(0, 3)) await retryPendingSubject(row, oidcToken);
    })());
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==========================================
// 🚀 DELETE: 删除指定的作业
// ==========================================
export async function DELETE(request: Request) {
  try {
    // 从 URL 中提取要删除的 id (例如: /api/homework?id=123)
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) throw new Error('缺少要删除的作业 ID');

    const { error } = await svc
      .from('homework')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
