import { query } from '../config/db.js';
import { userCache } from '../utils/cache.js';

const DASHBOARD_CACHE_TTL_MS = 30_000;

export interface DashboardSummary {
  stats: {
    totalEntries: number;
    currentStreak: number;
    activeGoalsCount: number;
    goalsCompleted: number;
    todayTasksCount: number;
    todayTasksCompleted: number;
  };
  todayEntry: {
    id: string;
    title: string;
    entry_date: string;
  } | null;
  todayTasks: {
    id: string;
    title: string;
    is_completed: boolean;
  }[];
  todayTasksStats: {
    total: number;
    completed: number;
    completionRate: number;
  };
  weeklyEntries: {
    label: string;
    weekStart: string;
    count: number;
  }[];
  dailyActivity: {
    date: string;
    label: string;
    dayOfWeek: string;
    journalWritten: boolean;
    tasksAdded: number;
    tasksCompleted: number;
  }[];
  goalsByCategory: {
    category: string;
    count: number;
  }[];
  activeGoals: {
    id: string;
    title: string;
    category: string | null;
    priority: string;
    status: string;
    progress: number;
    target_date: string | null;
  }[];
}

export class DashboardService {
  static async getSummary(userId: string, targetDate?: string): Promise<DashboardSummary> {
    const validDate = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : null;
    const cacheKey = `dashboard:summary:${validDate || 'today'}`;

    return userCache.getOrLoad(userId, cacheKey, DASHBOARD_CACHE_TTL_MS, async () => {
      // Execute all independent queries concurrently in a single parallel batch
      const [
        countsRes,
        streakRes,
        weeklyRes,
        dailyActivityRes,
        categoryRes,
        goalsRes,
        todayEntryRes,
        todayTasksRes,
      ] = await Promise.all([
        // 1, 3, 4: Combined scalar counts in one round-trip
        query<{
          total_entries: number;
          active_goals_count: number;
          goals_completed: number;
        }>(
          `
          SELECT
            (SELECT COUNT(*)::int FROM journal_entries WHERE user_id = $1) AS total_entries,
            (SELECT COUNT(*)::int FROM goals WHERE user_id = $1 AND status = 'active') AS active_goals_count,
            (SELECT COUNT(*)::int FROM goals WHERE user_id = $1 AND status = 'completed') AS goals_completed
          `,
          [userId]
        ),

        // 2. Consecutive writing streak dates
        query<{ entry_date: string }>(
          `
          SELECT TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date
          FROM journal_entries
          WHERE user_id = $1 AND entry_date <= COALESCE($2::DATE, CURRENT_DATE)
          ORDER BY entry_date DESC
          LIMIT 100
          `,
          [userId, validDate]
        ),

        // 5. Weekly entries (Last 8 weeks)
        query<{ label: string; week_start: string; count: number }>(
          `
          WITH weeks AS (
            SELECT DATE_TRUNC('week', COALESCE($2::DATE, CURRENT_DATE) - (n || ' weeks')::interval)::DATE AS week_start
            FROM generate_series(7, 0, -1) AS n
          )
          SELECT
            TO_CHAR(w.week_start, 'Mon DD') AS label,
            TO_CHAR(w.week_start, 'YYYY-MM-DD') AS week_start,
            COUNT(je.id)::int AS count
          FROM weeks w
          LEFT JOIN journal_entries je
            ON je.user_id = $1
            AND je.entry_date >= w.week_start
            AND je.entry_date < (w.week_start + INTERVAL '7 days')::DATE
          GROUP BY w.week_start
          ORDER BY w.week_start ASC
          `,
          [userId, validDate]
        ),

        // 5b. Daily activity (Last 30 days)
        query<{
          date: string;
          label: string;
          day_of_week: string;
          journal_written: boolean;
          tasks_added: number;
          tasks_completed: number;
        }>(
          `
          WITH days AS (
            SELECT (COALESCE($2::DATE, CURRENT_DATE) - (n || ' days')::interval)::DATE AS day_date
            FROM generate_series(29, 0, -1) AS n
          )
          SELECT
            TO_CHAR(d.day_date, 'YYYY-MM-DD') AS date,
            TO_CHAR(d.day_date, 'Mon DD') AS label,
            TO_CHAR(d.day_date, 'Dy') AS day_of_week,
            (
              je.id IS NOT NULL AND (
                LENGTH(TRIM(je.content)) > 0
                OR (je.title IS NOT NULL AND je.title != ('Journal Entry - ' || TO_CHAR(d.day_date, 'YYYY-MM-DD')) AND LENGTH(TRIM(je.title)) > 0)
              )
            ) AS journal_written,
            COALESCE(COUNT(jt.id), 0)::int AS tasks_added,
            COALESCE(COUNT(jt.id) FILTER (WHERE jt.is_completed = true), 0)::int AS tasks_completed
          FROM days d
          LEFT JOIN journal_entries je
            ON je.user_id = $1
            AND je.entry_date = d.day_date
          LEFT JOIN journal_tasks jt
            ON jt.user_id = $1
            AND jt.journal_entry_id = je.id
          GROUP BY d.day_date, je.id, je.title, je.content
          ORDER BY d.day_date ASC
          `,
          [userId, validDate]
        ),

        // 6. Goals by category
        query<{ category: string; count: number }>(
          `
          SELECT COALESCE(category, 'General') AS category, COUNT(*)::int AS count
          FROM goals
          WHERE user_id = $1
          GROUP BY category
          ORDER BY count DESC
          `,
          [userId]
        ),

        // 7. Active goals
        query<{
          id: string;
          title: string;
          category: string | null;
          priority: string;
          status: string;
          progress: number;
          target_date: string | null;
        }>(
          `
          SELECT id, title, category, priority, status, progress,
                 TO_CHAR(target_date, 'YYYY-MM-DD') AS target_date
          FROM goals
          WHERE user_id = $1 AND status = 'active'
          ORDER BY progress DESC, created_at DESC
          LIMIT 10
          `,
          [userId]
        ),

        // 8. Today's journal entry
        query<{
          id: string;
          title: string;
          entry_date: string;
        }>(
          `
          SELECT id, title, TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date
          FROM journal_entries
          WHERE user_id = $1 AND entry_date = COALESCE($2::DATE, CURRENT_DATE)
          `,
          [userId, validDate]
        ),

        // 9. Today's tasks
        query<{
          id: string;
          title: string;
          is_completed: boolean;
          created_at: string;
        }>(
          `
          SELECT jt.id, jt.title, jt.is_completed, jt.created_at
          FROM journal_tasks jt
          JOIN journal_entries je ON je.id = jt.journal_entry_id
          WHERE jt.user_id = $1 AND je.entry_date = COALESCE($2::DATE, CURRENT_DATE)
          ORDER BY jt.created_at ASC
          `,
          [userId, validDate]
        ),
      ]);

      const counts = countsRes.rows[0];
      const totalEntries = counts.total_entries;
      const activeGoalsCount = counts.active_goals_count;
      const goalsCompleted = counts.goals_completed;

      let currentStreak = 0;
      if (streakRes.rows.length > 0) {
        const entryDates = new Set(streakRes.rows.map((r) => r.entry_date));
        const today = validDate ? new Date(validDate + 'T12:00:00Z') : new Date();
        const formatDate = (d: Date) => d.toISOString().split('T')[0];

        const checkDate = new Date(today);
        const todayStr = formatDate(checkDate);

        if (!entryDates.has(todayStr)) {
          checkDate.setDate(checkDate.getDate() - 1);
        }

        while (entryDates.has(formatDate(checkDate))) {
          currentStreak++;
          checkDate.setDate(checkDate.getDate() - 1);
        }
      }

      const todayEntry = todayEntryRes.rows[0]
        ? {
            id: todayEntryRes.rows[0].id,
            title: todayEntryRes.rows[0].title,
            entry_date: todayEntryRes.rows[0].entry_date,
          }
        : null;

      const todayTasks = todayTasksRes.rows.map((t) => ({
        id: t.id,
        title: t.title,
        is_completed: Boolean(t.is_completed),
      }));
      const totalTodayTasks = todayTasks.length;
      const completedTodayTasks = todayTasks.filter((t) => t.is_completed).length;

      return {
        stats: {
          totalEntries,
          currentStreak,
          activeGoalsCount,
          goalsCompleted,
          todayTasksCount: totalTodayTasks,
          todayTasksCompleted: completedTodayTasks,
        },
        todayEntry,
        todayTasks,
        todayTasksStats: {
          total: totalTodayTasks,
          completed: completedTodayTasks,
          completionRate:
            totalTodayTasks > 0 ? Math.round((completedTodayTasks / totalTodayTasks) * 100) : 0,
        },
        weeklyEntries: weeklyRes.rows.map((r) => ({
          label: r.label,
          weekStart: r.week_start,
          count: r.count,
        })),
        dailyActivity: dailyActivityRes.rows.map((r) => ({
          date: r.date,
          label: r.label,
          dayOfWeek: r.day_of_week,
          journalWritten: Boolean(r.journal_written),
          tasksAdded: r.tasks_added,
          tasksCompleted: r.tasks_completed,
        })),
        goalsByCategory: categoryRes.rows.map((r) => ({
          category: r.category,
          count: r.count,
        })),
        activeGoals: goalsRes.rows,
      };
    });
  }
}
