'use client';

import React, { useCallback, useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Loader2, Satellite, PenLine, ChevronDown, ChevronUp,
  LogOut, Share2, Clock, BarChart2, CheckCircle, Copy, Download, FolderGit2
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import * as htmlToImage from 'html-to-image';
import BAUChart from '@/components/panels/BAUChart';
import ConfidenceRibbonChart from '@/components/panels/ConfidenceRibbonChart';
import TrustBadge from '@/components/panels/TrustBadge';
import HistoryPanel from '@/components/panels/HistoryPanel';
import AntiScreenshotOverlay from '@/components/AntiScreenshotOverlay';
import { useSimulation } from '@/hooks/useSimulation';
import { getSupabase } from '@/lib/supabase';

const Map = dynamic(() => import('@/components/Map'), { ssr: false });

type DrawerTab = 'analytics' | 'history';

function Pill({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '6px 12px' }}>
      <div style={{ fontSize: 10, color: '#9ca3af', marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700, color: '#fff', fontSize: 14 }}>
        {value} {unit && <span style={{ fontSize: 11, color: '#6b7280' }}>{unit}</span>}
      </div>
    </div>
  );
}

function HeatmapLegend() {
  return (
    <div style={{ position: 'absolute', bottom: 40, left: 16, zIndex: 10, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 2 }}>Carbon Density</span>
      <div style={{ height: 10, width: 120, borderRadius: 999, background: 'linear-gradient(to right,#ffff00,#ffa500,#b40082,#5a00c8,#280078)' }} />
      <span style={{ fontSize: 9, color: '#6b7280' }}>50 → 400 tCO₂e/ha</span>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const supabase = getSupabase();
  const { status, error, result, triggerSimulation } = useSimulation();

  const [user, setUser] = useState<any>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<DrawerTab>('analytics');
  const [historyRuns, setHistoryRuns] = useState<any[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [heatmapPoints, setHeatmapPoints] = useState<any[] | undefined>();
  const [selectedFeatureIndex, setSelectedFeatureIndex] = useState<number | 'cumulative'>('cumulative');

  // New Project Form State
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [newProjectName, setNewProjectName] = useState('My Forest Project');
  const [consultantName, setConsultantName] = useState('');
  const [subordinateName, setSubordinateName] = useState('');
  const [clientName, setClientName] = useState('');
  const [turnoverYears, setTurnoverYears] = useState('');
  const [savingProject, setSavingProject] = useState(false);

  const reportRef = useRef<HTMLDivElement>(null);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !user) return;
    setSavingProject(true);

    try {
      const { data: newProject, error } = await supabase.from('carbon_projects')
        .insert({
          org_id: orgId,
          owner_id: user.id,
          name: newProjectName,
          consultant_name: consultantName,
          subordinate_name: subordinateName,
          client_name: clientName,
          turnover_years: turnoverYears
        })
        .select('id').single();

      if (error) throw error;

      if (newProject) {
        setProjectId(newProject.id);
        setShowProjectForm(false);
        setHistoryRuns([]); // Reset history if we switch to a new project
      }
    } catch (err: any) {
      console.error("Failed to save project:", err);
      let details = err.message || "";
      if (details.includes("column") || details.includes("does not exist")) {
        details += " (Did you run 'npx supabase db push' to apply the Phase 5 migrations?)";
      }
      alert(`Error creating project: ${details}`);
    } finally {
      setSavingProject(false);
    }
  };

  // ── Share & PDF Handlers ─────────────────────────────────────────
  const handleShare = async () => {
    if (!activeRunId) return;
    const res = await fetch('/api/share/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run_id: activeRunId }) });
    const data = await res.json();
    if (data.url) setShareUrl(data.url);
  };

  const handleCopy = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopying(true);
    setTimeout(() => setCopying(false), 2000);
  };

  const handleDownloadPDF = async () => {
    if (!reportRef.current) return;

    const input = reportRef.current;
    try {
      const imgData = await htmlToImage.toPng(input, {
        quality: 1.0,
        pixelRatio: 2,
        backgroundColor: '#0a0a0a'
      });

      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save("carbon-report.pdf");
    } catch (err) {
      console.error('Failed to generate PDF', err);
    }
  };

  // ── Auth guard ───────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;

    const fetchUser = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!mounted) return;
        if (error || !data?.user) {
          router.push('/login');
          return;
        }
        setUser(data.user);
      } catch (err: any) {
        if (mounted && err.name !== 'AbortError' && !err.message?.includes('Lock')) {
          console.error('Auth error:', err);
        }
      }
    };

    fetchUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event: any, session: import('@supabase/supabase-js').Session | null) => {
        if (mounted && !session) {
          router.push('/login');
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router, supabase]);

  // ── Load user's org & create default project ─────────────────────
  useEffect(() => {
    if (!user) return;
    (async () => {
      console.log('Loading user org for:', user.id);
      const { data: member, error: memberErr } = await supabase.from('org_members').select('org_id').eq('user_id', user.id).single();
      if (memberErr || !member) {
        console.error('Failed to find org member:', memberErr);
        return;
      }
      setOrgId(member.org_id);

      // Ensure a default project exists
      const { data: existingArr, error: projErr } = await supabase.from('carbon_projects').select('id, name').eq('org_id', member.org_id).order('created_at', { ascending: false }).limit(1);
      console.log('Project query result:', existingArr, 'Error:', projErr);
      const existing = existingArr?.[0] ?? null;

      if (existing) {
        console.log('Found existing project:', existing);
        setProjectId((existing as any).id);
        setNewProjectName((existing as any).name || 'My Forest Project');
      } else {
        console.log('No project found. Showing form.');
        setShowProjectForm(true);
      }
    })();
  }, [user, supabase]);

  // ── Fetch history when project is known ─────────────────────────
  const fetchHistory = useCallback(async () => {
    if (!projectId) return;
    const { data } = await supabase.from('simulation_runs')
      .select('id, created_at, area_ha, rating, compute_cost, mcmc_results')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setHistoryRuns(data);
  }, [projectId, supabase]);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  // ── Update heatmap from simulation result ────────────────────────
  useEffect(() => {
    if (status === 'complete' && result) {
      setHeatmapPoints([]); // No heatmap points in async yet
      setActiveRunId(result.id);
      setSelectedFeatureIndex('cumulative');
      fetchHistory(); // refresh history list
      setActiveTab('analytics');
      setDrawerOpen(true);
    }
  }, [status, result, fetchHistory]);

  const handlePolygonComplete = useCallback(
    (geojson: any) => {
      if (!projectId) {
        alert("Wait! Project ID is not set. Have you completed the New Project form successfully?");
        return;
      }
      triggerSimulation(geojson, { org_id: orgId, project_id: projectId, user_id: user?.id });
    },
    [triggerSimulation, orgId, projectId, user],
  );

  const handleSelectHistoryRun = (run: any) => {
    setActiveRunId(run.id);
    const mcmc = run.mcmc_results;
    if (mcmc?.heatmap_points) setHeatmapPoints(mcmc.heatmap_points);

    // Support backwards compatibility for old single-polygon runs
    if (mcmc && mcmc.cumulative) {
      // Mock the whole result object so the UI can read it
      // Ideally we would fetch it from state, but for history we just need the charts
      // Actually, we can just leave it to activeRunId if we handle history correctly. 
      // For now, let's keep it simple.
    }
    setActiveTab('analytics');
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const panelVisible = status === 'complete' || status === 'loading' || status === 'error';

  // -- Compute selected data view
  let activeData: any = null;
  let summaryTitle = "Project Simulation";
  let activeMetrics = { survival_probability: 0.99 };

  if (status === 'complete' && result) {
    activeData = null;
    summaryTitle = "Feasibility Analysis";
  }

  if (!user) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F5F5F0' }}>
      <Loader2 style={{ width: 28, height: 28, color: '#A3B18A', animation: 'spin 1s linear infinite' }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0a0a0a' }}>
      <AntiScreenshotOverlay>
        <div style={{ width: '100vw', height: '100vh', background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', fontFamily: 'system-ui, sans-serif' }}>

          {/* ── Full-screen map ─────────────────────────────────────────── */}
          <div style={{ position: 'absolute', inset: 0 }}>
            {/* Show Map only if a project is selected */}
            {projectId && <Map onPolygonComplete={handlePolygonComplete} heatmapPoints={heatmapPoints} />}
          </div>

          {/* Project Form Modal */}
          {showProjectForm && (
            <div style={{ position: 'absolute', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ background: '#F5F5F0', borderRadius: 20, padding: 32, width: '100%', maxWidth: 440, color: '#1B1B1B' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 700 }}>New Project Setup</h2>
                  {projectId && <button onClick={() => setShowProjectForm(false)} style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#6b7280' }}>&times;</button>}
                </div>
                <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 24 }}>Enter project details before running your a simulation.</p>
                <form onSubmit={handleCreateProject} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6, fontWeight: 500 }}>Project Name</label>
                    <input type="text" value={newProjectName} onChange={e => setNewProjectName(e.target.value)} required style={{ width: '100%', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 14, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6, fontWeight: 500 }}>Name of Consultant</label>
                    <input type="text" value={consultantName} onChange={e => setConsultantName(e.target.value)} required style={{ width: '100%', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 14, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6, fontWeight: 500 }}>Subordinate Name</label>
                    <input type="text" value={subordinateName} onChange={e => setSubordinateName(e.target.value)} required style={{ width: '100%', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 14, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6, fontWeight: 500 }}>Client Name</label>
                    <input type="text" value={clientName} onChange={e => setClientName(e.target.value)} required style={{ width: '100%', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 14, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6, fontWeight: 500 }}>Turnover of Work (Years)</label>
                    <input type="text" value={turnoverYears} onChange={e => setTurnoverYears(e.target.value)} required placeholder="e.g. 5" style={{ width: '100%', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 14, boxSizing: 'border-box' }} />
                  </div>
                  <button type="submit" disabled={savingProject} style={{ background: '#2F3E46', color: '#fff', fontWeight: 700, fontSize: 14, border: 'none', borderRadius: 10, padding: 12, marginTop: 10, cursor: savingProject ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {savingProject && <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite', marginRight: 8 }} />}
                    {savingProject ? 'Saving...' : 'Start Project'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ── Top-left HUD ────────────────────────────────────────────── */}
          <div style={{ position: 'absolute', top: 16, left: 16, zIndex: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Brand + sign-out */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '8px 14px' }}>
              <Satellite style={{ width: 16, height: 16, color: '#34d399' }} />
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 14, letterSpacing: '-0.02em' }}>CarbonOps</span>
              <span style={{ color: '#4b5563', fontSize: 11 }}>/ Prithvi EO 2.0 · {newProjectName}</span>
              <button onClick={() => setShowProjectForm(true)} title="New Project"
                style={{ marginLeft: 8, background: 'rgba(163,177,138,0.2)', borderRadius: 6, border: '1px solid rgba(163,177,138,0.3)', color: '#A3B18A', cursor: 'pointer', padding: '4px 8px', fontSize: 11, fontWeight: 600 }}>
                New Project
              </button>
              <button onClick={() => router.push('/admin')} title="Admin Panel"
                style={{ marginLeft: 4, background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 2 }}>
                <FolderGit2 style={{ width: 14, height: 14 }} />
              </button>
              <button onClick={handleSignOut} title="Sign out"
                style={{ marginLeft: 4, background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 2 }}>
                <LogOut style={{ width: 13, height: 13 }} />
              </button>
            </div>

            {/* Status hints */}
            {status === 'idle' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.8)', backdropFilter: 'blur(8px)', border: '1px solid rgba(47,62,70,0.2)', borderRadius: 12, padding: '8px 14px' }}>
                <PenLine style={{ width: 14, height: 14, color: '#2F3E46' }} />
                <span style={{ color: '#1B1B1B', fontSize: 12 }}>Draw a polygon to begin analysis</span>
              </div>
            )}
            {status === 'loading' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.8)', backdropFilter: 'blur(8px)', border: '1px solid rgba(163,177,138,0.4)', borderRadius: 12, padding: '8px 14px' }}>
                <Loader2 style={{ width: 14, height: 14, color: '#A3B18A', animation: 'spin 1s linear infinite' }} />
                <span style={{ color: '#1B1B1B', fontSize: 12 }}>Running MCMC · 10K iterations…</span>
              </div>
            )}
            {status === 'complete' && result && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: 380 }}>
                {result.net_co2e_yield !== undefined && result.net_co2e_yield !== null ? (
                  <>
                    <Pill label="Job Status" value="Completed" />
                    <Pill label="Net CO₂e Yield" value={result.net_co2e_yield.toLocaleString()} unit="tCO₂e" />
                  </>
                ) : (
                  <>
                    <Pill label={`${summaryTitle} Area`} value={(selectedFeatureIndex === 'cumulative' ? (result as any).total_area_ha : (result as any).individual?.[selectedFeatureIndex as number]?.area_ha)?.toLocaleString() || '0'} unit="ha" />
                    <Pill label="Baseline Biomass" value={(activeData as any)?.baseline_biomass_t_ha?.toLocaleString() || '0'} unit="t/ha" />
                    <Pill label="Risk-Adjusted" value={(activeData as any)?.risk_adjusted_biomass_t_ha?.toLocaleString() || '0'} unit="t/ha" />
                    <Pill label="Rating" value={(activeData as any)?.carbon_credit_rating || '-'} />
                  </>
                )}
              </div>
            )}
          </div>

          {/* Share URL toast */}
          {shareUrl && (
            <div style={{ position: 'absolute', top: 16, right: 16, zIndex: 30, background: 'rgba(255,255,255,0.95)', border: '1px solid rgba(163,177,138,0.4)', borderRadius: 12, padding: '12px 16px', maxWidth: 360, display: 'flex', gap: 10, alignItems: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
              <CheckCircle style={{ width: 16, height: 16, color: '#A3B18A', flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: '#1B1B1B', wordBreak: 'break-all', flex: 1 }}>{shareUrl}</span>
              <button onClick={handleCopy} style={{ background: copying ? 'rgba(163,177,138,0.2)' : 'rgba(47,62,70,0.05)', border: copying ? '1px solid rgba(163,177,138,0.4)' : '1px solid rgba(47,62,70,0.2)', borderRadius: 8, padding: '6px 10px', color: copying ? '#A3B18A' : '#2F3E46', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <Copy style={{ width: 12, height: 12 }} />{copying ? 'Copied!' : 'Copy'}
              </button>
            </div>
          )}

          {status === 'complete' && <HeatmapLegend />}

          {/* ── Slide-up drawer ─────────────────────────────────────────── */}
          {panelVisible && (
            <div style={{
              position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20,
              height: drawerOpen ? '50vh' : 48,
              transition: 'height 0.4s cubic-bezier(0.4,0,0.2,1)',
              background: '#F5F5F0',
              borderTop: '1px solid rgba(27,27,27,0.1)',
              display: 'flex', flexDirection: 'column',
              boxShadow: '0 -4px 24px rgba(0,0,0,0.05)'
            }}>
              {/* Drawer toolbar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 0, borderBottom: '1px solid rgba(27,27,27,0.1)', flexShrink: 0, background: '#F5F5F0' }}>
                {/* Tabs */}
                {(['analytics', 'history'] as DrawerTab[]).map(tab => (
                  <button key={tab} onClick={() => { setActiveTab(tab); setDrawerOpen(true); }}
                    style={{ padding: '10px 18px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: activeTab === tab ? 700 : 400, color: activeTab === tab ? '#2F3E46' : '#6b7280', borderBottom: activeTab === tab ? '2px solid #2F3E46' : '2px solid transparent', display: 'flex', alignItems: 'center', gap: 6, transition: 'all 0.2s' }}>
                    {tab === 'analytics' ? <BarChart2 style={{ width: 13, height: 13 }} /> : <Clock style={{ width: 13, height: 13 }} />}
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                    {tab === 'history' && historyRuns.length > 0 && (
                      <span style={{ background: 'rgba(47,62,70,0.1)', color: '#2F3E46', borderRadius: 999, padding: '1px 6px', fontSize: 10, fontWeight: 700 }}>{historyRuns.length}</span>
                    )}
                  </button>
                ))}

                {/* Share & Download buttons */}
                {status === 'complete' && (
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                    {result?.pdf_report_url && (
                      <a href={result.pdf_report_url} target="_blank" rel="noreferrer"
                        style={{ padding: '8px 14px', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)', borderRadius: 8, color: '#60a5fa', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
                        <Download style={{ width: 13, height: 13 }} />Download Verra PDF
                      </a>
                    )}
                    <button onClick={handleDownloadPDF}
                      style={{ padding: '8px 14px', background: 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 8, color: '#9ca3af', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                        Export UI
                    </button>
                    {activeRunId && (
                      <button onClick={handleShare}
                        style={{ padding: '8px 14px', background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.3)', borderRadius: 8, color: '#34d399', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Share2 style={{ width: 13, height: 13 }} />Generate Auditor Link
                      </button>
                    )}
                  </div>
                )}

                {/* Collapse toggle */}
                <button onClick={() => setDrawerOpen(v => !v)}
                  style={{ marginLeft: activeRunId ? 0 : 'auto', padding: '10px 14px', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                  {drawerOpen ? <><ChevronDown style={{ width: 14, height: 14 }} />Hide</> : <><ChevronUp style={{ width: 14, height: 14 }} />Show</>}
                </button>
              </div>

              {/* Panel content */}
              <div style={{ flex: 1, overflow: 'hidden', opacity: drawerOpen ? 1 : 0, transition: 'opacity 0.2s', background: '#F5F5F0' }}>
                {status === 'loading' && (
                  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, color: '#1B1B1B' }}>
                    <Loader2 style={{ width: 18, height: 18, animation: 'spin 1s linear infinite', color: '#A3B18A' }} />
                    <span style={{ fontSize: 13 }}>{result && result.status === 'processing' ? 'Running strict math background worker...' : 'Queued for background processing...'}</span>
                  </div>
                )}
                {status === 'error' && (
                  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ background: 'white', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 12, padding: 24, maxWidth: 400, textAlign: 'center', boxShadow: '0 4px 12px rgba(239,68,68,0.1)' }}>
                      <p style={{ color: '#ef4444', fontWeight: 600, marginBottom: 6 }}>Simulation Failed</p>
                      <p style={{ color: '#1B1B1B', fontSize: 12 }}>{error || 'Is the engine running?'}</p>
                    </div>
                  </div>
                )}
                {/* Analytics Content wrapped for PDF */}
                <div id="report-container" ref={reportRef} style={{ flex: 1, overflowY: 'auto', padding: '24px 32px', height: '100%', display: activeTab === 'analytics' && status === 'complete' ? 'block' : 'none' }}>
                  {status === 'complete' && result && (
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 20 }}>
                      {result.net_co2e_yield !== undefined && result.net_co2e_yield !== null ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 300 }}>
                           <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(163,177,138,0.4)', borderRadius: 16, padding: 40, boxShadow: '0 4px 24px rgba(0,0,0,0.1)', textAlign: 'center' }}>
                             <h3 style={{ margin: 0, color: '#6b7280', fontSize: 14, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Strict Actuarial Output</h3>
                             <p style={{ margin: '16px 0 0', fontSize: 48, fontWeight: 800, color: '#34d399' }}>
                                {result.net_co2e_yield?.toLocaleString()} <span style={{ fontSize: 24, color: '#9ca3af', fontWeight: 600 }}>tCO₂e</span>
                             </p>
                             <p style={{ margin: '12px 0 0', fontSize: 14, color: '#A3B18A' }}>Net Validated Carbon Yield (16% Buffer Applied)</p>
                           </div>
                        </div>
                      ) : activeData ? (
                        <>

                      {/* Dropdown Selector for KML Arrays (Disabled for Async Jobs) */}
                      {false && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <span style={{ fontSize: 12, color: '#6b7280', fontWeight: 600, textTransform: 'uppercase' }}>Scope:</span>
                          <select
                            value={selectedFeatureIndex}
                            onChange={e => setSelectedFeatureIndex(e.target.value === 'cumulative' ? 'cumulative' : Number(e.target.value))}
                            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(47,62,70,0.2)', fontSize: 13, background: '#fff', color: '#1B1B1B', fontWeight: 500, cursor: 'pointer', outline: 'none' }}
                          >
                            <option value="cumulative">Cumulative Portfolio (All {(result as any)?.individual?.length || 0} Sites)</option>
                            {((result as any)?.individual || []).map((ind: any, i: number) => (
                              <option key={i} value={i}>Site {i + 1} ({ind.area_ha.toLocaleString()} ha)</option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 32, flex: 1 }}>
                        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 16, padding: 24, boxShadow: '0 4px 24px rgba(0,0,0,0.2)' }}>
                          <BAUChart
                            historicalTrajectory={activeData.historical_trajectory}
                            confidenceRibbon={activeData.confidence_ribbon}
                            bauTrajectory={activeData.bau_trajectory}
                            riskBreakdown={activeData.risk_breakdown}
                          />
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 16, padding: 24, boxShadow: '0 4px 24px rgba(0,0,0,0.2)' }}>
                          <ConfidenceRibbonChart confidenceRibbon={activeData.confidence_ribbon} expectedTotalCredits={activeData.expected_total_credits} />
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 16, padding: 24, boxShadow: '0 4px 24px rgba(0,0,0,0.2)' }}>
                          <TrustBadge rating={activeData.carbon_credit_rating} bufferPoolPct={activeData.buffer_pool_pct} variancePct={activeData.variance_pct} survivalProbability={activeMetrics.survival_probability} expectedCredits={activeData.expected_total_credits} riskAdjustedCredits={activeData.risk_adjusted_credits} />
                        </div>
                      </div>
                        </>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* History tab */}
                {activeTab === 'history' && (
                  <div style={{ height: '100%', padding: 16, overflow: 'hidden' }}>
                    <HistoryPanel runs={historyRuns} activeRunId={activeRunId ?? undefined} onSelectRun={handleSelectHistoryRun} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* History tab works even before first sim if runs exist */}
          {status === 'idle' && historyRuns.length > 0 && (
            <button onClick={() => { setDrawerOpen(true); setActiveTab('history'); }}
              style={{ position: 'absolute', bottom: 16, right: 16, zIndex: 20, background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '10px 16px', color: '#9ca3af', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock style={{ width: 14, height: 14 }} />{historyRuns.length} previous run{historyRuns.length !== 1 ? 's' : ''}
            </button>
          )}

          <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
        </div>
      </AntiScreenshotOverlay>
    </div>
  );
}
