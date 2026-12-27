/** Requests, loading state and ticket rules shared by the staff pages. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, apiUrl, forgetAnswers, lastAnswer } from './api';
import { supabase } from './supabase';
import { isOpenStatus, isResolvedStatus } from './ticketStatus';
import type { Officer, Ticket } from './types';

export type StaffTicket = Ticket & { department_id?: string | null };

export interface Me {
  id: string;
  role: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  department?: string | null;
}

export interface Routing {
  department_by_category: Record<string, string>;
  departments: string[];
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function readBody<T>(res: Response): Promise<T> {
  if (res.ok) return res.json();
  const body = await res.json().catch(() => null);
  const detail = body?.detail;
  const message = typeof detail === 'string' ? detail
    : Array.isArray(detail) ? detail.map((d: { msg?: string }) => d.msg).join('; ')
    : res.status === 404 ? 'This feature is not available on the server (404).'
    : `The server answered with an error (${res.status}).`;
  throw new ApiError(message, res.status);
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  return readBody<T>(await apiFetch(path, init));
}

/** For the repair check, which can outlast apiFetch's 15 second limit. */
export async function apiJsonSlow<T>(path: string, body: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  forgetAnswers();
  return readBody<T>(res);
}

type Get = <R>(path: string) => Promise<R>;

/** Runs the loader on the answers this tab already has. Null if any is missing. */
async function fromLastAnswers<T>(loader: (get: Get) => Promise<T>): Promise<T | null> {
  let missing = false;
  const get: Get = async <R>(path: string) => {
    const known = lastAnswer<R>(path);
    if (known === undefined) {
      missing = true;
      throw new Error('not loaded yet');
    }
    return known;
  };
  const result = await loader(get).catch(() => null);
  return missing ? null : result;
}

/**
 * Loads once, reloads on demand, and keeps the old data on screen while it does.
 * The loader must read through the `get` it is given, so that a page made of
 * answers we already have can open without waiting.
 */
export function useLoad<T>(loader: (get: Get) => Promise<T>, refreshMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const next = await loaderRef.current(apiJson);
      if (run !== latest.current) return; // a newer request has the floor
      setData(next);
      setError(null);
    } catch (err) {
      if (run === latest.current) setError(err instanceof Error ? err.message : 'Could not load.');
    }
  }, []);

  useEffect(() => {
    let left = false;
    fromLastAnswers(loaderRef.current).then(known => {
      if (known !== null && !left) setData(current => current ?? known);
    });
    return () => { left = true; };
  }, []);

  useEffect(() => {
    reload();
    if (!refreshMs) return;
    const id = setInterval(() => { if (!document.hidden) reload(); }, refreshMs);
    return () => clearInterval(id);
  }, [reload, refreshMs]);

  return { data, error, loading: data === null && error === null, reload };
}

export const isOpen = (t: Ticket) => isOpenStatus(t.status);
export const isDone = (t: Ticket) => isResolvedStatus(t.status);

export function isOverdue(t: Ticket, now = Date.now()): boolean {
  return !isDone(t) && !!t.expected_resolution_at && now > new Date(t.expected_resolution_at).getTime();
}

/** Highest priority first, then the closest deadline, then the oldest. */
export function byUrgency(a: Ticket, b: Ticket): number {
  const due = (t: Ticket) => (t.expected_resolution_at ? new Date(t.expected_resolution_at).getTime() : Infinity);
  return (b.priority_score - a.priority_score)
    || (due(a) - due(b) || 0)
    || a.created_at.localeCompare(b.created_at);
}

export const priorityLevel = (score: number) => (score >= 3 ? 'High' : score === 2 ? 'Medium' : 'Low');

export const shortId = (id: string) => `#${id.slice(0, 8)}`;

export function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Not recorded';
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export const mediaSrc = (url: string) => (url.startsWith('/') ? apiUrl(url) : url);

export const directionsUrl = (t: Ticket) =>
  `https://www.google.com/maps/dir/?api=1&destination=${t.latitude},${t.longitude}`;

export const ROLE_LABELS: Record<string, string> = {
  officer: 'Field officer',
  dept_head: 'Department head',
  admin: 'City admin',
  super_admin: 'Super admin',
};

export const isManager = (role?: string | null) => role === 'admin' || role === 'super_admin';
export const canSupervise = (role?: string | null) => role === 'dept_head' || isManager(role);

/**
 * Officers who may take this ticket: active, in the ticket's department.
 * `matched` is false when the department cannot be worked out, so the screen
 * can say that it is offering everyone.
 */
export function assignableOfficers(ticket: StaffTicket, officers: Officer[], routing: Routing | null) {
  const staff = officers.filter(o => o.is_active && (o.role === 'officer' || o.role === 'dept_head'));
  const department = routing?.department_by_category[ticket.category];
  if (ticket.department_id) {
    return { matched: true, officers: staff.filter(o => o.department_id === ticket.department_id) };
  }
  if (department) return { matched: true, officers: staff.filter(o => o.department === department) };
  return { matched: false, officers: staff };
}

/** A department head's screens cover their own department only. */
export function ownOfficers(officers: Officer[], me: Me | null): Officer[] {
  if (me?.role !== 'dept_head' || !me.department) return officers;
  return officers.filter(o => o.department === me.department);
}
