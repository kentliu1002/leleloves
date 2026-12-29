'use client';
import { useEffect, useState } from 'react';

interface Stats {
  today: string;
  streaks: Record<string, number>;
  recentDays: {
    date: string;
    completed: boolean;
    reviewCount: number;
    reviewStats: {
      attempted: number;
      firstCorrect: number;
      passed: number;
      hints: number | null;
      skips: number | null;
      missedWords: string[];
    };
  }[];
}

export default function ReviewStats() {
  const [stats, setStats] = useState<Stats | 'error' | null>(null);
  const load = async () => {
    setStats(null);
    try {
      const res = await fetch('/api/vocab/stats', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      setStats(await res.json());
    } catch {
      setStats('error');
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <section className="space-y-4 text-slate-800 tabular-nums">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black">近 14 天必做抽查</h1>
        <button onClick={load} disabled={!stats} className="bg-blue-100 text-blue-800 rounded-xl px-4 py-3 text-sm font-bold">
          {stats === 'error' ? '重试' : '刷新'}
        </button>
      </div>
      {!stats || stats === 'error'
        ? <p role="status">{stats === 'error' ? '抽查记录加载失败，请重试。' : '正在加载抽查记录…'}</p>
        : <ReviewDetails stats={stats} />}
    </section>
  );
}

function ReviewDetails({ stats }: { stats: Stats }) {
  const { today, recentDays, streaks } = stats;
  const completed = recentDays.filter(day => day.completed).length;
  let attempted = 0, first = 0, passed = 0;
  const misses = new Map<string, number>();
  for (const { reviewStats: r } of recentDays) {
    attempted += r.attempted;
    first += r.firstCorrect;
    passed += r.passed;
    for (const word of r.missedWords) misses.set(word, (misses.get(word) || 0) + 1);
  }
  const repeated = Array.from(misses).filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="bg-gradient-to-br from-blue-900 to-indigo-800 rounded-3xl p-5 text-white shadow-md">
        <div className="flex items-center justify-between text-sm font-bold">
          <span>已打卡 {completed} 次</span>
          <span className="text-amber-200">当前连续打卡 {streaks[today]} 次</span>
        </div>
        <div className="mt-4 pt-4 border-t border-white/20 grid grid-cols-3 text-center text-sm text-blue-100">
          {[
            ['首答正确率', attempted ? Math.round(first / attempted * 100) + '%' : '—'],
            ['首答正确', attempted ? `${first}/${attempted}` : '—'],
            ['最终答对', attempted ? `${passed}/${attempted}` : '—']
          ].map(([label, value]) => (
            <div key={label}>{label}<div className="mt-1 font-black text-xl sm:text-3xl text-white">{value}</div></div>
          ))}
        </div>
      </div>
      {repeated.length > 0 && (
        <div className="rounded-3xl bg-white border border-gray-100 p-4 sm:p-6 shadow-sm">
          <h2 className="font-black text-lg mb-3">多次首答错误</h2>
          <div className="flex flex-wrap gap-2">
            {repeated.map(([word, count]) => (
              <span key={word} className="rounded-xl bg-amber-50 px-3 py-2 font-bold text-amber-900">
                {word} <span className="text-sm font-medium">· {count} 次</span>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-3xl bg-white border border-gray-100 px-4 sm:px-6 py-2 shadow-sm divide-y divide-gray-100">
        <h2 className="font-black text-lg py-3">每日记录</h2>
        {!recentDays.length && <p className="py-6 text-center text-slate-500">暂无抽查记录</p>}
        {recentDays.map(({ date, completed, reviewCount, reviewStats: r }) => (
          <details key={date} className="group">
            <summary className="flex items-center gap-2 py-4 cursor-pointer list-none text-sm font-bold [&::-webkit-details-marker]:hidden">
              <span className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
                {date === today ? '今天' : date.slice(5).replace('-', '/')}
                <span className={completed ? 'text-emerald-700' : 'text-slate-500'}>{completed ? '已打卡' : '未打卡'}</span>
              </span>
              <span className="flex-1 flex flex-wrap justify-end gap-x-3 sm:gap-x-6">
                {r.attempted ? <>
                  <span className="text-blue-700">首答 {r.firstCorrect}/{r.attempted}</span>
                  <span>最终 {r.passed}/{r.attempted}</span>
                </> : <span className="text-slate-500">{reviewCount ? '未作答' : '无抽查'}</span>}
              </span>
              <span aria-hidden="true" className="text-xl text-slate-500 rotate-90 group-open:-rotate-90">›</span>
            </summary>
            <div className="mb-4 rounded-xl bg-slate-50 p-3 text-sm leading-6">
              已作答 {r.attempted}/{reviewCount} 题
              {r.attempted > 0 && <>
                <p>查看提示 {r.hints == null ? '未记录' : `${r.hints} 次`} · 跳过 {r.skips == null ? '未记录' : `${r.skips} 次`}</p>
                <p className="mt-1">首答错词　{r.missedWords.join('、') || '无'}</p>
              </>}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
