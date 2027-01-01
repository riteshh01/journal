'use client';

import React, { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Plus,
  Calendar,
  Search,
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ListTodo,
} from 'lucide-react';
import { api } from '../../../lib/api';
import { JournalEntry, JournalListResponse, JournalPagination } from '../../../types';
import { cn, formatDate, getTodayString } from '../../../lib/utils';
import { CalendarView } from '../../../components/journal/CalendarView';
import { Button } from '../../../components/ui/Button';
import { Spinner } from '../../../components/ui/Spinner';
import { Card } from '../../../components/ui/Card';

const PAGE_SIZE = 4;
const SEARCH_DEBOUNCE_MS = 350;

function getPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function JournalPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlPageParam = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const urlQueryParam = searchParams.get('q') || '';

  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [allEntryDates, setAllEntryDates] = useState<string[]>([]);
  const [pagination, setPagination] = useState<JournalPagination>({
    page: urlPageParam,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });

  const [currentPage, setCurrentPage] = useState<number>(urlPageParam);
  const [searchInput, setSearchInput] = useState<string>(urlQueryParam);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(urlQueryParam.trim());

  const [initialLoading, setInitialLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const todayStr = getTodayString();

  // Keep state synced if URL query changes externally (e.g. browser back/forward)
  useEffect(() => {
    setCurrentPage(urlPageParam);
    setSearchInput(urlQueryParam);
    setDebouncedQuery(urlQueryParam.trim());
  }, [urlPageParam, urlQueryParam]);

  // Sync URL query params without full page reload
  const syncUrlParams = useCallback(
    (nextPage: number, nextQuery: string) => {
      const params = new URLSearchParams();
      if (nextQuery.trim()) params.set('q', nextQuery.trim());
      if (nextPage > 1) params.set('page', String(nextPage));
      const qs = params.toString();
      const targetUrl = qs ? `/journal?${qs}` : '/journal';
      router.replace(targetUrl, { scroll: false });
    },
    [router]
  );

  // Debounce search input -> resets page to 1 & updates URL query
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedQuery) return;

    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
      setCurrentPage(1);
      syncUrlParams(1, trimmed);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchInput, debouncedQuery, syncUrlParams]);

  // Fetch paginated & filtered entries from backend
  const fetchEntries = useCallback(
    async (page: number, queryText: string) => {
      const reqId = ++requestIdRef.current;
      if (!hasLoadedOnceRef.current) {
        setInitialLoading(true);
      } else {
        setIsFetching(true);
      }
      setError(null);

      try {
        const res = await api.get<JournalListResponse>('/journal', {
          page,
          limit: PAGE_SIZE,
          q: queryText || undefined,
        });

        if (reqId !== requestIdRef.current) return;

        setEntries(res.entries || []);
        setAllEntryDates(res.entryDates || []);
        if (res.pagination) {
          setPagination(res.pagination);
          if (res.pagination.page !== page) {
            setCurrentPage(res.pagination.page);
            syncUrlParams(res.pagination.page, queryText);
          }
        }
        hasLoadedOnceRef.current = true;
      } catch (err: any) {
        if (reqId !== requestIdRef.current) return;
        setError(err.message || 'Failed to load journal entries');
      } finally {
        if (reqId === requestIdRef.current) {
          setInitialLoading(false);
          setIsFetching(false);
        }
      }
    },
    [syncUrlParams]
  );

  useEffect(() => {
    fetchEntries(currentPage, debouncedQuery);
  }, [currentPage, debouncedQuery, fetchEntries]);

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === currentPage) return;
    setCurrentPage(nextPage);
    syncUrlParams(nextPage, debouncedQuery);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setCurrentPage(1);
    syncUrlParams(1, '');
  };

  const entryDatesSet = new Set<string>(allEntryDates);
  const isDebouncing = searchInput.trim() !== debouncedQuery;
  const startItem = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(pagination.page * pagination.limit, pagination.total);
  const pageNumbers = getPageNumbers(pagination.page, pagination.totalPages);

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h1 className="text-2xl font-bold text-text tracking-tight">Journal</h1>
          <p className="text-xs text-text-muted mt-1">
            Capture daily reflections and ideas. One entry per day.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => router.push(`/journal/${todayStr}`)}
          className="shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          {entryDatesSet.has(todayStr) ? "Open Today's Entry" : "Write Today's Entry"}
        </Button>
      </div>

      {initialLoading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-text-muted">Loading calendar and entries...</p>
        </div>
      ) : error && !hasLoadedOnceRef.current ? (
        <div className="p-6 bg-surface border border-[#DC2626] rounded-lg text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-[#DC2626] mx-auto" />
          <p className="text-sm font-semibold text-text">Error loading journal</p>
          <p className="text-xs text-text-muted">{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchEntries(currentPage, debouncedQuery)}
            className="mt-2"
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Calendar Section (Left / Top on Mobile) */}
          <div className="lg:col-span-5">
            <h2 className="text-sm font-semibold text-text mb-3 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-accent" />
              Calendar Navigation
            </h2>
            <CalendarView entryDates={entryDatesSet} />
          </div>

          {/* Entries Feed Section (Right) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Feed Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-accent" />
                <span>
                  {debouncedQuery ? 'Matching Entries' : 'Recent Entries'} ({pagination.total})
                </span>
                {(isFetching || isDebouncing) && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" aria-label="Searching" />
                )}
              </h2>

              {pagination.total > 0 && (
                <span className="text-[11px] text-text-muted font-medium">
                  Showing {startItem}–{endItem} of {pagination.total}
                </span>
              )}
            </div>

            {/* Enhanced Query-Based Debounced Search Bar */}
            <div className="space-y-2">
              <div className="relative flex items-center bg-surface border border-border rounded-xl transition-all focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 shadow-2xs">
                <Search
                  className={cn(
                    'w-4 h-4 ml-3.5 shrink-0 transition-colors',
                    searchInput ? 'text-accent' : 'text-text-muted'
                  )}
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchInput) {
                      e.preventDefault();
                      handleClearSearch();
                    }
                  }}
                  placeholder="Search entries by title, content, or date (YYYY-MM-DD)..."
                  aria-label="Search journal entries"
                  className="w-full bg-transparent px-3 py-2.5 text-base sm:text-xs text-text placeholder:text-text-muted focus:outline-none"
                />
                <div className="flex items-center gap-1 pr-2.5 shrink-0">
                  {(isFetching || isDebouncing) && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted mr-1" />
                  )}
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear search"
                      title="Clear search (Esc)"
                      className="p-1 rounded-md text-text-muted hover:text-text hover:bg-surface-hover transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {debouncedQuery && (
                <div className="flex items-center justify-between text-[11px] text-text-muted px-1">
                  <span>
                    Query: <span className="text-text font-medium">&ldquo;{debouncedQuery}&rdquo;</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="text-accent hover:underline font-medium"
                  >
                    Reset filter
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 bg-surface border border-[#DC2626] rounded-lg text-xs text-[#DC2626] flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {error}
                </span>
                <button
                  type="button"
                  onClick={() => fetchEntries(currentPage, debouncedQuery)}
                  className="font-semibold underline shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Entries List (4 per page) */}
            {entries.length === 0 ? (
              <div className="text-center py-12 bg-surface border border-border rounded-xl p-6 space-y-2">
                <p className="text-sm font-semibold text-text">
                  {debouncedQuery ? 'No matching entries found' : 'No journal entries yet'}
                </p>
                <p className="text-xs text-text-muted">
                  {debouncedQuery
                    ? `No entries matched "${debouncedQuery}". Try another keyword or date.`
                    : 'Select a date on the calendar or click the button above to start your first entry.'}
                </p>
                {debouncedQuery && (
                  <Button variant="outline" size="sm" onClick={handleClearSearch} className="mt-2">
                    Clear search
                  </Button>
                )}
              </div>
            ) : (
              <div
                className={cn(
                  'space-y-3 transition-opacity duration-150',
                  isFetching ? 'opacity-65' : 'opacity-100'
                )}
              >
                {entries.map((entry) => {
                  const taskCount = entry.task_count ?? 0;
                  const completedCount = entry.completed_task_count ?? 0;

                  return (
                    <Link
                      key={entry.id}
                      href={`/journal/${entry.entry_date}`}
                      className="block group"
                    >
                      <Card className="hover:border-accent transition-colors p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[11px] font-semibold text-accent uppercase tracking-wider">
                              {formatDate(entry.entry_date, {
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                            <h3 className="text-base font-semibold text-text group-hover:text-accent transition-colors truncate">
                              {entry.title}
                            </h3>
                          </div>

                          {taskCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-background border border-border text-text-muted shrink-0">
                              <ListTodo className="w-3 h-3 text-accent" />
                              <span>
                                {completedCount}/{taskCount}
                              </span>
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-text-muted mt-2 line-clamp-2 leading-relaxed">
                          {entry.content || 'No text written yet.'}
                        </p>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Query-Based Pagination Controls (4 entries per page) */}
            {pagination.totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border">
                <p className="text-xs text-text-muted">
                  Page <span className="font-semibold text-text">{pagination.page}</span> of{' '}
                  <span className="font-semibold text-text">{pagination.totalPages}</span>
                </p>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page - 1)}
                    disabled={pagination.page <= 1 || isFetching}
                    aria-label="Previous page"
                    className="px-2.5 py-1.5 text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                    Prev
                  </Button>

                  <div className="flex items-center gap-1">
                    {pageNumbers.map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 text-xs text-text-muted select-none"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => handlePageChange(item)}
                          disabled={isFetching}
                          aria-current={item === pagination.page ? 'page' : undefined}
                          className={cn(
                            'min-w-[2rem] h-8 px-2 rounded-md text-xs font-semibold transition-colors border',
                            item === pagination.page
                              ? 'bg-accent text-accent-contrast border-accent'
                              : 'bg-surface text-text-muted border-border hover:text-text hover:border-text-muted'
                          )}
                        >
                          {item}
                        </button>
                      )
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page + 1)}
                    disabled={pagination.page >= pagination.totalPages || isFetching}
                    aria-label="Next page"
                    className="px-2.5 py-1.5 text-xs"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function JournalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-text-muted">Loading journal...</p>
        </div>
      }
    >
      <JournalPageContent />
    </Suspense>
  );
}
