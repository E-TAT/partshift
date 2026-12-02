'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, logout } from '@/lib/api';
import { ShieldAlert, CheckCircle, XCircle, Map, Sliders, TrendingUp, LogOut } from 'lucide-react';

export default function AdminConsole() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<'kyc' | 'disputes' | 'pricing' | 'cities' | 'surge'>('kyc');
  const [msg, setMsg] = useState('');

  const [ruleName, setRuleName] = useState('Festival Surge Fee');
  const [feePct, setFeePct] = useState('12');
  const [minWage, setMinWage] = useState('150');

  const [cityName, setCityName] = useState('');
  const [cityState, setCityState] = useState('');

  async function loadOverview() {
    try {
      const res = await apiFetch('/admin/overview?city=Bengaluru');
      setData(res);
    } catch {
      router.push('/');
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handleKyc(id: string, decision: 'VERIFIED' | 'REJECTED') {
    await apiFetch(`/admin/kyc/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, note: decision === 'VERIFIED' ? 'OCR & Selfie verified' : 'Blurry document' }),
    });
    setMsg(`KYC submission marked ${decision}`);
    await loadOverview();
  }

  async function handleResolveDispute(id: string, issueStrike: boolean) {
    await apiFetch(`/admin/disputes/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({
        resolutionNote: issueStrike ? 'Strike issued per attendance log' : 'Resolved amicably',
        issueStrike,
      }),
    });
    setMsg('Dispute resolved');
    await loadOverview();
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/admin/pricing-rules', {
      method: 'POST',
      body: JSON.stringify({
        name: ruleName,
        feePercent: Number(feePct),
        minWageFloor: Number(minWage),
        isSurge: true,
      }),
    });
    setMsg('Pricing rule saved!');
    await loadOverview();
  }

  async function handleAddCity(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/admin/cities', {
      method: 'POST',
      body: JSON.stringify({ name: cityName, state: cityState, lat: 18.5204, lng: 73.8567, isActive: true }),
    });
    setCityName('');
    setCityState('');
    setMsg('City added to rollout!');
    await loadOverview();
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <nav className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
        <div className="font-bold text-lg">PartShift Admin Operations Console</div>
        <div className="flex items-center gap-2 text-sm">
          {(['kyc', 'disputes', 'pricing', 'cities', 'surge'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-lg capitalize ${
                tab === t ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t}
            </button>
          ))}
          <button
            onClick={async () => {
              await logout();
              router.push('/');
            }}
            className="ml-2 p-2 text-slate-300 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{msg}</div>}

        {tab === 'kyc' && (
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-bold text-lg">KYC Verification Queue (OCR + Liveness Assisted)</h2>
            <div className="space-y-3">
              {data?.kycQueue?.map((k: any) => (
                <div key={k.id} className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold">
                      {k.user?.workerProfile?.fullName || k.user?.phone} • {k.docType} ({k.maskedNumber})
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Liveness: {Math.round(k.livenessScore * 100)}% • Face Match: {Math.round(k.faceMatchScore * 100)}% •
                      Status: <strong>{k.status}</strong>
                    </div>
                  </div>
                  {k.status === 'PENDING_REVIEW' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleKyc(k.id, 'VERIFIED')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <CheckCircle className="w-4 h-4" /> Approve
                      </button>
                      <button
                        onClick={() => handleKyc(k.id, 'REJECTED')}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <XCircle className="w-4 h-4" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'disputes' && (
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" /> Dispute & No-Show Resolution
            </h2>
            {data?.disputes?.length === 0 && (
              <div className="text-sm text-slate-500 py-6">No active disputes.</div>
            )}
            {data?.disputes?.map((d: any) => (
              <div key={d.id} className="p-4 rounded-xl border flex justify-between items-center">
                <div>
                  <div className="font-semibold">{d.category}</div>
                  <div className="text-xs text-slate-500">{d.description}</div>
                </div>
                {d.status !== 'RESOLVED' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleResolveDispute(d.id, false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium"
                    >
                      Close Without Strike
                    </button>
                    <button
                      onClick={() => handleResolveDispute(d.id, true)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
                    >
                      Issue Strike
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'pricing' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleAddRule} className="bg-white rounded-2xl border p-6 space-y-3">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Sliders className="w-5 h-5 text-indigo-600" /> Commission & Pricing Engine
              </h2>
              <input
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
                placeholder="Rule Name"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={feePct}
                  onChange={(e) => setFeePct(e.target.value)}
                  className="px-3 py-2 border rounded-xl text-sm"
                  placeholder="Fee %"
                />
                <input
                  value={minWage}
                  onChange={(e) => setMinWage(e.target.value)}
                  className="px-3 py-2 border rounded-xl text-sm"
                  placeholder="Min Wage Floor (₹/hr)"
                />
              </div>
              <button className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">
                Save Rule
              </button>
            </form>

            <div className="bg-white rounded-2xl border p-6 space-y-2">
              <h3 className="font-bold">Active Commission Rules</h3>
              {data?.pricingRules?.map((r: any) => (
                <div key={r.id} className="p-3 rounded-xl border text-sm flex justify-between">
                  <span>{r.name}</span>
                  <strong>
                    {r.feePercent}% • Floor ₹{r.minWageFloor}/hr
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'cities' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleAddCity} className="bg-white rounded-2xl border p-6 space-y-3">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Map className="w-5 h-5 text-indigo-600" /> Launch Cities & Categories
              </h2>
              <input
                value={cityName}
                onChange={(e) => setCityName(e.target.value)}
                placeholder="City Name (e.g. Pune)"
                className="w-full px-3 py-2 border rounded-xl text-sm"
                required
              />
              <input
                value={cityState}
                onChange={(e) => setCityState(e.target.value)}
                placeholder="State (e.g. Maharashtra)"
                className="w-full px-3 py-2 border rounded-xl text-sm"
                required
              />
              <button className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">
                Add Launch City
              </button>
            </form>

            <div className="bg-white rounded-2xl border p-6 space-y-2">
              <h3 className="font-bold">Enabled Cities & Categories</h3>
              <div className="flex flex-wrap gap-2">
                {data?.cities?.map((c: any) => (
                  <span key={c.id} className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
                    {c.name}, {c.state}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-3">
                {data?.categories?.map((cat: any) => (
                  <span key={cat.id} className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                    {cat.name} (Min ₹{cat.minHourlyWage}/hr)
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'surge' && (
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-indigo-600" /> AI Demand Surge Prediction (Next 7 Days)
            </h2>
            <div className="grid sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {data?.surgeForecast?.forecasts?.map((f: any, idx: number) => (
                <div
                  key={idx}
                  className={`p-4 rounded-xl border ${
                    f.surgeExpected ? 'bg-amber-50 border-amber-300' : 'bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-sm">{f.day}</div>
                  <div className="text-2xl font-extrabold mt-1">{f.demandIndex}x</div>
                  <div className="text-xs text-slate-600 mt-1">
                    Standby Buffer: {f.recommendedStandbyBufferPct}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
