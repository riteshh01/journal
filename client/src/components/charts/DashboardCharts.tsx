'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Rectangle,
} from 'recharts';
import {
  BookOpen,
  Flame,
  Target,
  Award,
  Check,
  X,
  CheckCircle2,
  ListTodo,
  Minus,
  ArrowUpRight,
} from 'lucide-react';
import { DashboardSummary } from '../../types';
import { Card, CardHeader, CardTitle, CardDescription } from '../ui/Card';
import { cn } from '../../lib/utils';

interface DashboardChartsProps {
  data: DashboardSummary;
}

interface ChartDayPoint {
  date: string;
  label: string;
  shortLabel: string;
  dayOfWeek: string;
  journalWritten: boolean;
  tasksAdded: number;
  tasksCompleted: number;
  tasksPending: number;
  journalTrack: number;
}

export function DashboardCharts({ data }: DashboardChartsProps) {
  const { stats, activeGoals, dailyActivity = [] } = data;
  const [timeframe, setTimeframe] = useState<'7d' | '14d' | '30d'>('14d');
  const [isMobile, setIsMobile] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const daysLimit = timeframe === '7d' ? 7 : timeframe === '14d' ? 14 : 30;

  const visibleDaily: ChartDayPoint[] = dailyActivity.slice(-daysLimit).map((d, idx, arr) => {
    const dayNum = d.label.split(' ')[1] || d.date.slice(-2);
    const prevMonth = idx > 0 ? arr[idx - 1].label.split(' ')[0] : '';
    const currMonth = d.label.split(' ')[0];
    const showMonth = idx === 0 || currMonth !== prevMonth;
    const shortLabel = showMonth ? `${currMonth} ${Number(dayNum)}` : `${Number(dayNum)}`;
    const pending = Math.max(0, d.tasksAdded - d.tasksCompleted);

    return {
      ...d,
      shortLabel,
      tasksPending: pending,
      journalTrack: 0.96,
    };
  });

  // Aggregated stats for the selected window
  const journalWrittenDays = visibleDaily.filter((d) => d.journalWritten).length;
  const totalTasksAdded = visibleDaily.reduce((acc, d) => acc + d.tasksAdded, 0);
  const totalTasksCompleted = visibleDaily.reduce((acc, d) => acc + d.tasksCompleted, 0);
  const taskCompletionRate =
    totalTasksAdded > 0 ? Math.round((totalTasksCompleted / totalTasksAdded) * 100) : 0;

  const maxTasksInWindow = visibleDaily.reduce((max, d) => Math.max(max, d.tasksAdded), 0);
  const yAxisMax = Math.max(4, Math.ceil(maxTasksInWindow * 1.3));
  const hasAnyActivity = journalWrittenDays > 0 || totalTasksAdded > 0;

  const selectedDay =
    selectedDate ? visibleDaily.find((d) => d.date === selectedDate) || null : null;

  // Responsive X-axis tick spacing so labels never overlap on mobile or desktop
  const xTickInterval = isMobile
    ? timeframe === '30d'
      ? 4
      : timeframe === '14d'
        ? 1
        : 0
    : timeframe === '30d'
      ? 2
      : 0;

  const maxBarSize = isMobile
    ? timeframe === '7d'
      ? 24
      : timeframe === '14d'
        ? 14
        : 7
    : timeframe === '7d'
      ? 36
      : timeframe === '14d'
        ? 22
        : 12;

  // Custom Dot for Journal Written status along the top track
  const CustomJournalDot = (props: any) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || isNaN(cx) || isNaN(cy)) return null;

    const isSelected = selectedDate === payload?.date;

    if (!payload?.journalWritten) {
      return (
        <circle
          cx={cx}
          cy={cy}
          r={isSelected ? 3.5 : 2}
          fill="var(--surface)"
          stroke={isSelected ? 'var(--accent)' : 'var(--border)'}
          strokeWidth={1.5}
          opacity={isSelected ? 1 : 0.75}
        />
      );
    }

    return (
      <g>
        <circle cx={cx} cy={cy} r={isMobile ? 6 : 7} fill="#10B981" opacity={0.22} />
        <circle
          cx={cx}
          cy={cy}
          r={isMobile ? 3.5 : 4.2}
          fill="#10B981"
          stroke={isSelected ? 'var(--accent)' : '#ffffff'}
          strokeWidth={1.5}
        />
      </g>
    );
  };

  // Custom shape for completed bar so top corners round cleanly when there are no pending tasks
  const CompletedBarShape = (props: any) => {
    const { payload, height } = props;
    if (!height || height <= 0) return <g />;
    const isTopBar = !payload || payload.tasksPending === 0;
    return (
      <Rectangle
        {...props}
        radius={isTopBar ? [4, 4, 0, 0] : [0, 0, 0, 0]}
      />
    );
  };

  // Tooltip for Daily Journal & Tasks Activity
  const DailyActivityTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const item: ChartDayPoint = payload[0].payload;
      const hasAdded = item.tasksAdded > 0;
      const rate = hasAdded ? Math.round((item.tasksCompleted / item.tasksAdded) * 100) : 0;

      return (
        <div className="bg-surface/95 backdrop-blur-sm border border-border p-3 rounded-lg shadow-xl text-xs space-y-2.5 min-w-[200px] max-w-[240px] pointer-events-none">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border">
            <span className="font-semibold text-text">
              {item.label} ({item.dayOfWeek})
            </span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1 shrink-0',
                item.journalWritten
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : 'bg-[#DC2626]/15 text-[#DC2626] border border-[#DC2626]/30'
              )}
            >
              {item.journalWritten ? (
                <>
                  <Check className="w-3 h-3" /> Written
                </>
              ) : (
                <>
                  <X className="w-3 h-3" /> None
                </>
              )}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-text-muted">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                Completed
              </span>
              <span className="font-bold text-emerald-500 font-mono">
                {item.tasksCompleted} {hasAdded ? `(${rate}%)` : ''}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-text-muted">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#6366F1]" />
                Pending
              </span>
              <span className="font-bold text-indigo-400 font-mono">{item.tasksPending}</span>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-border/60">
              <span className="text-text-muted">Total Tasks</span>
              <span className="font-bold text-text font-mono">{item.tasksAdded}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  const handleChartClick = (state: any) => {
    const clickedDate = state?.activePayload?.[0]?.payload?.date;
    if (clickedDate) {
      setSelectedDate((prev) => (prev === clickedDate ? null : clickedDate));
    }
  };

  const summaryGridCols =
    timeframe === '7d'
      ? 'grid-cols-7'
      : timeframe === '14d'
        ? 'grid-cols-7 lg:grid-cols-[repeat(14,minmax(0,1fr))]'
        : 'grid-cols-5 sm:grid-cols-10 lg:grid-cols-[repeat(15,minmax(0,1fr))]';

  return (
    <div className="space-y-8">
      {/* 1. Small Stat Cards: Journal, Streak, Active Goals & Goals Done */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <Card className="flex items-center gap-3.5 p-4 hover:-translate-y-0.5 hover:border-blue-500/40 transition-all duration-200">
          <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-500 shrink-0">
            <BookOpen className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted truncate">Total Entries</p>
            <p className="text-xl sm:text-2xl font-bold text-text mt-0.5 tracking-tight">{stats.totalEntries}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4 hover:-translate-y-0.5 hover:border-amber-500/40 transition-all duration-200">
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-500 shrink-0">
            <Flame className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted truncate">Writing Streak</p>
            <p className="text-xl sm:text-2xl font-bold text-text mt-0.5 tracking-tight">
              {stats.currentStreak}{' '}
              <span className="text-xs font-normal text-text-muted">
                {stats.currentStreak === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4 hover:-translate-y-0.5 hover:border-purple-500/40 transition-all duration-200">
          <div className="p-2.5 bg-purple-500/10 border border-purple-500/20 rounded-lg text-purple-500 shrink-0">
            <Target className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted truncate">Active Goals</p>
            <p className="text-xl sm:text-2xl font-bold text-text mt-0.5 tracking-tight">{stats.activeGoalsCount}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4 hover:-translate-y-0.5 hover:border-emerald-500/40 transition-all duration-200">
          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-500 shrink-0">
            <Award className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted truncate">Goals Done</p>
            <p className="text-xl sm:text-2xl font-bold text-text mt-0.5 tracking-tight">{stats.goalsCompleted}</p>
          </div>
        </Card>
      </div>

      {/* 2. Journal Activity Chart */}
      <Card className="flex flex-col justify-between">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-3 border-b border-border/70">
            <div>
              <CardTitle className="text-base">Journal Activity</CardTitle>
              <CardDescription className="text-xs">
                Daily journal status, completed tasks, and pending tasks
              </CardDescription>
            </div>

            {/* Timeframe selector */}
            <div className="flex items-center gap-1 bg-background border border-border rounded-lg p-0.5 self-start sm:self-auto">
              {(['7d', '14d', '30d'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => {
                    setTimeframe(tf);
                    setSelectedDate(null);
                  }}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors uppercase',
                    timeframe === tf
                      ? 'bg-surface text-accent shadow-xs border border-border/80'
                      : 'text-text-muted hover:text-text'
                  )}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          {/* Metric summary badges + Chart Legend */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 mb-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-medium">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                Journal: <strong>{journalWrittenDays}/{visibleDaily.length} days</strong>
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-medium">
                <ListTodo className="w-3.5 h-3.5 text-indigo-400" />
                Added: <strong>{totalTasksAdded}</strong>
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Done: <strong>{totalTasksCompleted}</strong> ({taskCompletionRate}%)
              </span>
            </div>

            {/* Compact Legend */}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#6366F1]" />
                Pending
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-emerald-500/25" />
                Journal Written
              </span>
            </div>
          </div>

          {/* Main ComposedChart */}
          <div className="relative h-56 sm:h-72 w-full pt-1">
            {!hasAnyActivity && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10 px-4">
                <span className="text-[11px] sm:text-xs text-text-muted bg-surface/90 border border-border/80 px-3 py-1.5 rounded-full">
                  No journal entries or tasks recorded in the last {daysLimit} days
                </span>
              </div>
            )}

            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={visibleDaily}
                onClick={handleChartClick}
                margin={
                  isMobile
                    ? { top: 16, right: 6, left: -24, bottom: 0 }
                    : { top: 18, right: 12, left: -14, bottom: 0 }
                }
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border)"
                  strokeOpacity={0.55}
                />
                <XAxis
                  dataKey={isMobile ? 'shortLabel' : 'label'}
                  stroke="#888888"
                  fontSize={isMobile ? 10 : 11}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  interval={xTickInterval}
                  minTickGap={isMobile ? 6 : 10}
                />
                <YAxis
                  yAxisId="tasks"
                  allowDecimals={false}
                  domain={[0, yAxisMax]}
                  stroke="#888888"
                  fontSize={isMobile ? 10 : 11}
                  tickLine={false}
                  axisLine={false}
                />
                {/* Dedicated top lane for Journal Written dots so it never sits on y = 0 */}
                <YAxis yAxisId="journal" domain={[0, 1.06]} hide />
                <Tooltip
                  content={<DailyActivityTooltip />}
                  cursor={{ fill: 'var(--border)', opacity: 0.18 }}
                />

                {/* Completed Tasks (bottom of stack, Emerald Green) */}
                <Bar
                  yAxisId="tasks"
                  stackId="tasks"
                  dataKey="tasksCompleted"
                  name="Completed Tasks"
                  fill="#10B981"
                  shape={<CompletedBarShape />}
                  maxBarSize={maxBarSize}
                />

                {/* Pending Tasks (top of stack, Indigo; total height = tasksAdded) */}
                <Bar
                  yAxisId="tasks"
                  stackId="tasks"
                  dataKey="tasksPending"
                  name="Pending Tasks"
                  fill="#6366F1"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={maxBarSize}
                />

                {/* Top Journal Written Track */}
                <Line
                  yAxisId="journal"
                  type="monotone"
                  dataKey="journalTrack"
                  name="Journal Written"
                  stroke="var(--border)"
                  strokeOpacity={0.35}
                  strokeWidth={1}
                  strokeDasharray="2 4"
                  dot={<CustomJournalDot />}
                  activeDot={(props: any) => {
                    const { cx, cy, payload } = props;
                    if (cx === undefined || cy === undefined) return <g />;
                    const written = Boolean(payload?.journalWritten);
                    return (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={5}
                        fill={written ? '#10B981' : 'var(--surface)'}
                        stroke={written ? '#ffffff' : 'var(--accent)'}
                        strokeWidth={1.75}
                      />
                    );
                  }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Selected Day Inspector (especially helpful on mobile touch) */}
        {selectedDay && (
          <div className="mt-3 p-2.5 sm:p-3 rounded-lg bg-background/80 border border-accent/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="font-semibold text-text">
                {selectedDay.label} ({selectedDay.dayOfWeek})
              </span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-semibold border',
                  selectedDay.journalWritten
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-surface text-text-muted border-border'
                )}
              >
                {selectedDay.journalWritten ? 'Journal Written' : 'No Journal'}
              </span>
              <span className="text-text-muted font-mono">
                Tasks: <strong className="text-text">{selectedDay.tasksCompleted}/{selectedDay.tasksAdded}</strong>
                {selectedDay.tasksAdded > 0 && (
                  <> ({Math.round((selectedDay.tasksCompleted / selectedDay.tasksAdded) * 100)}%)</>
                )}
              </span>
            </div>

            <Link
              href={`/journal/${selectedDay.date}`}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
            >
              <span>Open entry</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Responsive Interactive Daily Summary Strip */}
        <div className="pt-3 mt-3 border-t border-border/70">
          <div className={cn('grid gap-1.5', summaryGridCols)}>
            {visibleDaily.map((d) => {
              const isSelected = selectedDate === d.date;
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setSelectedDate((prev) => (prev === d.date ? null : d.date))}
                  className={cn(
                    'flex flex-col items-center py-1.5 px-1 rounded-md text-center transition-all cursor-pointer',
                    d.journalWritten
                      ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-400'
                      : 'bg-background/60 border border-border/60 text-text-muted hover:border-border',
                    isSelected && 'ring-1 ring-accent border-accent bg-accent/10'
                  )}
                  title={`${d.label} (${d.dayOfWeek}): ${d.journalWritten ? 'Journal written' : 'No journal'} • ${d.tasksCompleted}/${d.tasksAdded} tasks completed`}
                >
                  <span className="text-[10px] font-mono leading-none opacity-85 truncate max-w-full">
                    {d.shortLabel}
                  </span>
                  <div className="my-1 flex items-center justify-center h-3.5">
                    {d.journalWritten ? (
                      <BookOpen className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Minus className="w-2.5 h-2.5 text-text-muted/40" />
                    )}
                  </div>
                  <span className="text-[9px] font-mono leading-none">
                    {d.tasksCompleted}/{d.tasksAdded}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* 3. Active Goals Progress */}
      <Card>
        <CardHeader>
          <CardTitle>Active Goals Progress</CardTitle>
          <CardDescription>Target milestones and tracked completion rates</CardDescription>
        </CardHeader>
        {activeGoals.length === 0 ? (
          <p className="text-sm text-text-muted py-4">No active goals found. Set new goals in the Goals section.</p>
        ) : (
          <div className="space-y-4 pt-2">
            {activeGoals.map((goal) => (
              <div key={goal.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-text">{goal.title}</span>
                    {goal.category && (
                      <span className="px-1.5 py-0.5 rounded bg-background border border-border text-text-muted text-[10px]">
                        {goal.category}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-accent font-mono">{goal.progress}%</span>
                </div>
                {/* Horizontal Progress Bar */}
                <div className="w-full h-2 bg-background border border-border rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent transition-all duration-300 rounded-full"
                    style={{ width: `${Math.min(Math.max(goal.progress, 0), 100)}%` }}
                    role="progressbar"
                    aria-valuenow={goal.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
