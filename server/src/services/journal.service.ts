import { query } from '../config/db.js';
import { JournalEntry, JournalTask } from '../types/index.js';
import { userCache } from '../utils/cache.js';

const JOURNAL_CACHE_TTL_MS = 30_000;

export interface JournalListParams {
  from?: string;
  to?: string;
  q?: string;
  page: number;
  limit: number;
}

function invalidateJournalAndDashboard(userId: string) {
  userCache.invalidatePrefix(userId, 'journal:');
  userCache.invalidatePrefix(userId, 'dashboard:');
}

export class JournalService {
  static async getEntries(
    userId: string,
    params: JournalListParams
  ): Promise<{
    entries: (JournalEntry & { task_count?: number; completed_task_count?: number })[];
    entryDates: string[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const { from, to, q, page, limit } = params;
    const trimmedQuery = q?.trim() || '';
    const cacheKey = `journal:list:${from || ''}:${to || ''}:${trimmedQuery}:${page}:${limit}`;

    return userCache.getOrLoad(userId, cacheKey, JOURNAL_CACHE_TTL_MS, async () => {
      const conditions: string[] = ['je.user_id = $1'];
      const values: any[] = [userId];

      if (from) {
        values.push(from);
        conditions.push(`je.entry_date >= $${values.length}`);
      }

      if (to) {
        values.push(to);
        conditions.push(`je.entry_date <= $${values.length}`);
      }

      if (trimmedQuery) {
        const escapedQuery = trimmedQuery.replace(/[\\%_]/g, '\\$&');
        values.push(`%${escapedQuery}%`);
        const paramIdx = values.length;
        conditions.push(
          `(je.title ILIKE $${paramIdx} ESCAPE '\\' OR je.content ILIKE $${paramIdx} ESCAPE '\\' OR TO_CHAR(je.entry_date, 'YYYY-MM-DD') ILIKE $${paramIdx} ESCAPE '\\')`
        );
      }

      const whereClause = conditions.join(' AND ');
      const hasFilter = Boolean(from || to || trimmedQuery);

      const fetchPageEntries = (targetPage: number) => {
        const offset = (targetPage - 1) * limit;
        const queryValues = [...values, limit, offset];
        return query<JournalEntry & { task_count: number; completed_task_count: number }>(
          `
          SELECT
            je.id,
            je.user_id,
            TO_CHAR(je.entry_date, 'YYYY-MM-DD') AS entry_date,
            je.title,
            je.content,
            je.created_at,
            je.updated_at,
            COUNT(jt.id)::int AS task_count,
            COUNT(CASE WHEN jt.is_completed THEN 1 END)::int AS completed_task_count
          FROM journal_entries je
          LEFT JOIN journal_tasks jt ON jt.journal_entry_id = je.id
          WHERE ${whereClause}
          GROUP BY je.id
          ORDER BY je.entry_date DESC, je.id DESC
          LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length}
          `,
          queryValues
        );
      };

      const requestedPage = Math.max(1, page);
      const datesQuery = query<{ entry_date: string }>(
        `SELECT TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date FROM journal_entries WHERE user_id = $1 ORDER BY entry_date DESC`,
        [userId]
      );

      let total: number;
      let datesRes: { rows: { entry_date: string }[] };
      let entriesRes: { rows: (JournalEntry & { task_count: number; completed_task_count: number })[] };

      if (hasFilter) {
        // Run filtered count, calendar dates, and current page rows in a single parallel round-trip
        const [countRes, dRes, eRes] = await Promise.all([
          query<{ count: string }>(
            `SELECT COUNT(*) FROM journal_entries je WHERE ${whereClause}`,
            values
          ),
          datesQuery,
          fetchPageEntries(requestedPage),
        ]);
        total = parseInt(countRes.rows[0].count, 10);
        datesRes = dRes;
        entriesRes = eRes;
      } else {
        // When unfiltered, derive total directly from entryDates rows instead of running a separate COUNT(*) query
        const [dRes, eRes] = await Promise.all([
          datesQuery,
          fetchPageEntries(requestedPage),
        ]);
        datesRes = dRes;
        entriesRes = eRes;
        total = datesRes.rows.length;
      }

      const totalPages = Math.max(1, Math.ceil(total / limit));
      const effectivePage = Math.min(requestedPage, totalPages);

      // Re-query only if the requested page exceeded totalPages
      if (effectivePage !== requestedPage) {
        entriesRes = await fetchPageEntries(effectivePage);
      }

      return {
        entries: entriesRes.rows,
        entryDates: datesRes.rows.map((r) => r.entry_date),
        total,
        page: effectivePage,
        limit,
        totalPages,
      };
    });
  }

  static async getEntryByDate(
    userId: string,
    date: string
  ): Promise<JournalEntry | null> {
    return userCache.getOrLoad(userId, `journal:entry:${date}`, JOURNAL_CACHE_TTL_MS, async () => {
      const [entryRes, tasksRes] = await Promise.all([
        query<JournalEntry>(
          `
          SELECT id, user_id, TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date, title, content, created_at, updated_at
          FROM journal_entries
          WHERE user_id = $1 AND entry_date = $2
          `,
          [userId, date]
        ),
        query<JournalTask>(
          `
          SELECT jt.id, jt.user_id, jt.journal_entry_id, jt.title, jt.is_completed, jt.created_at, jt.updated_at
          FROM journal_tasks jt
          JOIN journal_entries je ON je.id = jt.journal_entry_id
          WHERE jt.user_id = $1 AND je.entry_date = $2
          ORDER BY jt.created_at ASC
          `,
          [userId, date]
        ),
      ]);

      const entry = entryRes.rows[0] || null;
      if (!entry) return null;

      entry.tasks = tasksRes.rows;
      return entry;
    });
  }

  static async upsertEntry(
    userId: string,
    date: string,
    data: { title: string; content: string }
  ): Promise<JournalEntry> {
    const res = await query<JournalEntry>(
      `
      INSERT INTO journal_entries (user_id, entry_date, title, content)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id, entry_date)
      DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        updated_at = now()
      RETURNING id, user_id, TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date, title, content, created_at, updated_at
      `,
      [userId, date, data.title, data.content]
    );

    const entry = res.rows[0];

    const tasksRes = await query<JournalTask>(
      `
      SELECT id, user_id, journal_entry_id, title, is_completed, created_at, updated_at
      FROM journal_tasks
      WHERE user_id = $1 AND journal_entry_id = $2
      ORDER BY created_at ASC
      `,
      [userId, entry.id]
    );

    entry.tasks = tasksRes.rows;
    invalidateJournalAndDashboard(userId);
    return entry;
  }

  static async deleteEntryByDate(
    userId: string,
    date: string
  ): Promise<boolean> {
    const res = await query(
      'DELETE FROM journal_entries WHERE user_id = $1 AND entry_date = $2',
      [userId, date]
    );

    const deleted = (res.rowCount ?? 0) > 0;
    if (deleted) {
      invalidateJournalAndDashboard(userId);
    }
    return deleted;
  }

  /* ------------------------------ journal tasks ----------------------------- */

  static async getTasksByDate(userId: string, date: string): Promise<JournalTask[]> {
    const res = await query<JournalTask>(
      `
      SELECT jt.id, jt.user_id, jt.journal_entry_id, jt.title, jt.is_completed, jt.created_at, jt.updated_at
      FROM journal_tasks jt
      JOIN journal_entries je ON je.id = jt.journal_entry_id
      WHERE jt.user_id = $1 AND je.entry_date = $2
      ORDER BY jt.created_at ASC
      `,
      [userId, date]
    );
    return res.rows;
  }

  static async addTask(userId: string, date: string, title: string): Promise<JournalTask> {
    // Upsert/select entry and insert task in a single CTE round-trip
    const taskRes = await query<JournalTask>(
      `
      WITH target_entry AS (
        INSERT INTO journal_entries (user_id, entry_date, title, content)
        VALUES ($1, $2, $3, '')
        ON CONFLICT (user_id, entry_date) DO UPDATE SET updated_at = now()
        RETURNING id
      )
      INSERT INTO journal_tasks (user_id, journal_entry_id, title, is_completed)
      SELECT $1, id, $4, false FROM target_entry
      RETURNING id, user_id, journal_entry_id, title, is_completed, created_at, updated_at
      `,
      [userId, date, `Journal Entry - ${date}`, title]
    );

    invalidateJournalAndDashboard(userId);
    return taskRes.rows[0];
  }

  static async toggleTask(userId: string, taskId: string, isCompleted?: boolean): Promise<JournalTask | null> {
    let res;
    if (typeof isCompleted === 'boolean') {
      res = await query<JournalTask>(
        `
        UPDATE journal_tasks
        SET is_completed = $1, updated_at = now()
        WHERE id = $2 AND user_id = $3
        RETURNING id, user_id, journal_entry_id, title, is_completed, created_at, updated_at
        `,
        [isCompleted, taskId, userId]
      );
    } else {
      res = await query<JournalTask>(
        `
        UPDATE journal_tasks
        SET is_completed = NOT is_completed, updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING id, user_id, journal_entry_id, title, is_completed, created_at, updated_at
        `,
        [taskId, userId]
      );
    }

    const updated = res.rows[0] || null;
    if (updated) {
      invalidateJournalAndDashboard(userId);
    }
    return updated;
  }

  static async deleteTask(userId: string, taskId: string): Promise<boolean> {
    const res = await query(
      'DELETE FROM journal_tasks WHERE id = $1 AND user_id = $2',
      [taskId, userId]
    );

    const deleted = (res.rowCount ?? 0) > 0;
    if (deleted) {
      invalidateJournalAndDashboard(userId);
    }
    return deleted;
  }
}
