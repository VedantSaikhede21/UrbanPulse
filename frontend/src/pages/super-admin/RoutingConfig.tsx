import React, { useState } from 'react';
import { Droplets, Lightbulb, AlertTriangle, Navigation, Route, Trash2, type LucideIcon } from 'lucide-react';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { useToast } from '../../components/ui/Toast';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiJson, useLoad, type Routing } from '../../lib/staff';
import { LoadError, Spinner, fieldClass, plainButton, primaryButton } from '../dept/ui';

interface Sla {
  minutes_by_category: Record<string, number>;
  default_minutes: number;
}

const CATEGORY_INFO: Record<string, { icon: LucideIcon; description: string }> = {
  'Roads & Potholes': { icon: Navigation, description: 'Potholes, road damage, broken pavements' },
  'Water Leak': { icon: Droplets, description: 'Burst pipes, leaking hydrants, water main breaks' },
  'Garbage & Sanitation': { icon: Trash2, description: 'Missed pickup, illegal dumping, overflowing bins' },
  'Streetlight & Electrical': { icon: Lightbulb, description: 'Broken streetlights, exposed wiring, pole damage' },
  'Signage & Hazards': { icon: AlertTriangle, description: 'Missing signs, fallen trees, road obstructions' },
};

const toHours = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);

/** Which department takes each category, and how long it has. */
export const RoutingEditor: React.FC = () => {
  const { toast } = useToast();
  // Only what the admin has typed; everything else comes from the server.
  const [departments, setDepartments] = useState<Record<string, string>>({});
  const [hours, setHours] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const { data, loading, reload } = useLoad(async () => {
    const [routing, sla] = await Promise.all([
      apiJson<Routing>('/api/routing').then(v => ({ value: v, error: '' }), (e: Error) => ({ value: null, error: e.message })),
      apiJson<Sla>('/api/sla').then(v => ({ value: v, error: '' }), (e: Error) => ({ value: null, error: e.message })),
    ]);
    return { routing, sla };
  });

  if (loading || !data) return <Spinner label="Loading rules" />;
  const routing = data.routing.value;
  const sla = data.sla.value;
  if (!routing && !sla) return <LoadError title="Failed to load the rules" message={data.routing.error || data.sla.error} onRetry={reload} />;

  const categories = Object.keys(routing?.department_by_category ?? sla?.minutes_by_category ?? {});
  const currentDept = (c: string) => routing?.department_by_category[c] ?? '';
  const currentHours = (c: string) => toHours(sla?.minutes_by_category[c] ?? sla?.default_minutes ?? 0);

  const deptChanges = Object.fromEntries(Object.entries(departments).filter(([c, d]) => d !== currentDept(c)));
  const hourChanges = Object.entries(hours).filter(([c, h]) => h !== currentHours(c));
  const invalid = hourChanges.filter(([, h]) => !(Number(h) * 60 >= 1 && Number(h) <= 720));
  const dirty = Object.keys(deptChanges).length + hourChanges.length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || invalid.length) return;
    setSaving(true);
    try {
      if (Object.keys(deptChanges).length) {
        await apiJson('/api/routing', { method: 'PUT', body: JSON.stringify({ department_by_category: deptChanges }) });
        setDepartments({});
      }
      if (hourChanges.length && sla) {
        // The server replaces the whole map, so send every category.
        const minutes = { ...sla.minutes_by_category };
        for (const [c, h] of hourChanges) minutes[c] = Math.round(Number(h) * 60);
        await apiJson('/api/sla', { method: 'PUT', body: JSON.stringify({ minutes_by_category: minutes }) });
        setHours({});
      }
      toast({ type: 'success', title: 'Rules saved', message: 'New reports follow them. Existing deadlines do not move.' });
    } catch (err) {
      toast({ type: 'error', title: 'Not saved', message: (err as Error).message });
    } finally {
      await reload();
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      {data.routing.error && <p role="alert" className="text-xs text-status-progress">Department rules are unavailable: {data.routing.error}</p>}
      {data.sla.error && <p role="alert" className="text-xs text-status-progress">Deadlines are unavailable: {data.sla.error}</p>}
      <div className="bg-panel-card border border-border-default rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border-default text-[10px] font-mono uppercase tracking-wider text-text-tertiary text-left">
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium w-56">Department</th>
              <th className="px-5 py-3 font-medium w-40">Deadline (hours)</th>
            </tr>
          </thead>
          <tbody>
            {categories.map(category => {
              const info = CATEGORY_INFO[category];
              const Icon = info?.icon ?? Route;
              return (
                <tr key={category} className="border-b border-border-default/50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Icon size={16} className="text-text-tertiary shrink-0" />
                      <div>
                        <p className="font-semibold">{category}</p>
                        <p className="text-xs text-text-tertiary">{info?.description}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {routing ? (
                      <select aria-label={`Department for ${category}`} className={fieldClass}
                        value={departments[category] ?? currentDept(category)}
                        onChange={e => setDepartments({ ...departments, [category]: e.target.value })}>
                        {[...new Set([...routing.departments, currentDept(category)])].map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    ) : <span className="text-text-quaternary">Unavailable</span>}
                  </td>
                  <td className="px-5 py-3">
                    {sla ? (
                      <input type="number" aria-label={`Deadline in hours for ${category}`} className={fieldClass}
                        min={0.25} max={720} step="any" required
                        value={hours[category] ?? currentHours(category)}
                        onChange={e => setHours({ ...hours, [category]: e.target.value })} />
                    ) : <span className="text-text-quaternary">Unavailable</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className={primaryButton} disabled={!dirty || invalid.length > 0 || saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button type="button" className={plainButton} disabled={!dirty || saving} onClick={() => { setDepartments({}); setHours({}); }}>Undo</button>
        <span className="text-xs text-text-tertiary">
          {invalid.length ? 'Deadlines must be between a few minutes and 720 hours.' : dirty ? `${dirty} unsaved change${dirty === 1 ? '' : 's'}` : ''}
          {!dirty && sla && ` A category with no deadline of its own gets ${toHours(sla.default_minutes)} hours.`}
        </span>
      </div>
    </form>
  );
};

export const RoutingConfig: React.FC = () => {
  useDocumentTitle('Routing Configuration');
  const breadcrumbs = useBreadcrumbs();
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Department Routing Rules</h1>
        <p className="text-text-tertiary text-xs mt-1">Which department takes each kind of report, and how long it has to fix it.</p>
      </div>
      <RoutingEditor />
    </div>
  );
};
