import { useState, useEffect, useCallback } from "react";
import {
  ComposedChart,
  Line,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Legend,
  Cell,
} from "recharts";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

// ── Reusable UI components ────────────────────────────────────────────────────

function MetricCard({ label, value, sub, dark, accent }) {
  const base = dark
    ? "bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4 shadow-lg"
    : "bg-white border border-slate-200 rounded-2xl p-4 shadow-sm";
  const muted = dark ? "text-neutral-400" : "text-slate-500";
  return (
    <div className={base}>
      <p className={`${muted} text-xs uppercase tracking-widest mb-1`}>{label}</p>
      <p className={`text-xl font-bold ${accent ?? ""}`}>{value}</p>
      {sub && <p className={`${muted} text-xs mt-0.5`}>{sub}</p>}
    </div>
  );
}

function SectionCard({ title, subtitle, dark, children, className = "" }) {
  const base = dark
    ? "bg-neutral-900/80 border border-neutral-800 rounded-2xl shadow-lg p-5"
    : "bg-white border border-slate-200 rounded-2xl shadow-sm p-5";
  const muted = dark ? "text-neutral-400" : "text-slate-500";
  return (
    <div className={`${base} ${className}`}>
      {title && <h2 className="text-base font-semibold mb-0.5">{title}</h2>}
      {subtitle && <p className={`${muted} text-xs mb-4`}>{subtitle}</p>}
      {children}
    </div>
  );
}

function Select({ label, value, onChange, options, dark }) {
  const ctrl = dark
    ? "bg-neutral-950/70 border border-neutral-700 text-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
    : "bg-white border border-slate-300 text-slate-900 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500";
  const muted = dark ? "text-neutral-400" : "text-slate-500";
  return (
    <label className="flex items-center gap-2">
      <span className={`${muted} text-sm whitespace-nowrap`}>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={ctrl}>
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

// ── Tooltip filter: hide CI band rows ────────────────────────────────────────
const hiddenKeys = new Set(["ci_low_val", "ci_band_height"]);
function customTooltipFormatter(value, name) {
  if (hiddenKeys.has(name) || value == null) return null;
  return [`${Number(value).toFixed(0)} ventes`, name];
}

// ── Product config ────────────────────────────────────────────────────────────
const PRODUCTS = [
  { value: "pizza",  label: "🍕 Pizza",   color: "#f97316" },
  { value: "burger", label: "🍔 Burger",  color: "#eab308" },
  { value: "salad",  label: "🥗 Salade",  color: "#22c55e" },
];
const productByValue = Object.fromEntries(PRODUCTS.map(p => [p.value, p]));

const WEATHER_OPTIONS = [
  { value: "sunny",  label: "☀️ Ensoleillé" },
  { value: "cloudy", label: "⛅ Nuageux" },
  { value: "rainy",  label: "🌧️ Pluvieux" },
];

const HORIZON_OPTIONS = [7, 14, 21, 30, 45, 60].map(d => ({
  value: String(d),
  label: `${d} jours`,
}));

const DOW_LABELS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const MONTH_LABELS = ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  // Controls
  const [days, setDays] = useState(14);
  const [product, setProduct] = useState("pizza");
  const [weather, setWeather] = useState("sunny");
  const [promoActive, setPromoActive] = useState(false);
  const [priceFactor, setPriceFactor] = useState(100);

  // API results
  const [forecast, setForecast] = useState([]);
  const [actual, setActual] = useState([]);
  const [evaluation, setEvaluation] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [featureImportance, setFeatureImportance] = useState([]);
  const [stats, setStats] = useState(null);

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);
  const [view, setView] = useState("dashboard");
  const [showReal, setShowReal] = useState(true);
  const [showPred, setShowPred] = useState(true);
  const [showCI, setShowCI] = useState(true);

  // Load feature importance once
  useEffect(() => {
    fetch(`${API_URL}/api/features`)
      .then(r => r.json())
      .then(d => d.features && setFeatureImportance(d.features.slice(0, 12)))
      .catch(() => {});
  }, []);

  // Load stats when product changes
  useEffect(() => {
    fetch(`${API_URL}/api/stats?product=${product}`)
      .then(r => r.json())
      .then(d => setStats(d))
      .catch(() => setStats(null));
  }, [product]);

  // Fetch forecast
  const fetchForecast = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        days: String(days),
        product,
        promo: promoActive ? "1" : "0",
        weather,
        price_factor: String(priceFactor / 100),
      });
      const res = await fetch(`${API_URL}/api/forecast?${params}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Erreur HTTP ${res.status}`);
      }
      const data = await res.json();
      setForecast(data.forecast || []);
      setActual(data.actual_sales || []);
      setEvaluation(data.evaluation || []);
      setMetrics(data.metrics || null);
    } catch (e) {
      setError(e.message || "Impossible de récupérer les prévisions.");
      setForecast([]);
      setActual([]);
      setEvaluation([]);
      setMetrics(null);
    } finally {
      setLoading(false);
    }
  }, [days, product, promoActive, weather, priceFactor]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const combinedData = [
    ...actual.map(a => ({
      date: a.date,
      real_sales: Math.round(a.sales),
      pred_sales: null,
      ci_low_val: null,
      ci_band_height: null,
    })),
    ...forecast.map(f => ({
      date: f.date,
      real_sales: null,
      pred_sales: f.pred_sales,
      ci_low_val: f.ci_low ?? null,
      ci_band_height:
        f.ci_low != null && f.ci_high != null ? f.ci_high - f.ci_low : null,
    })),
  ];

  const errorData = evaluation.map(e => ({
    date: e.date.slice(5),
    abs_error: e.abs_error,
    actual: e.actual,
    pred: e.pred,
  }));

  const totalForecast = forecast.reduce((s, f) => s + f.pred_sales, 0);
  const avgForecast = forecast.length ? totalForecast / forecast.length : 0;

  const bestDay = forecast.length
    ? forecast.reduce((b, f) => (f.pred_sales > b.pred_sales ? f : b))
    : null;
  const worstDay = forecast.length
    ? forecast.reduce((b, f) => (f.pred_sales < b.pred_sales ? f : b))
    : null;

  const actualMap = new Map(actual.map(a => [a.date, a.sales]));
  const forecastMap = new Map(forecast.map(f => [f.date, f.pred_sales]));
  const allDates = Array.from(
    new Set([...actualMap.keys(), ...forecastMap.keys()])
  ).sort();
  const mergedTable = allDates.map(d => ({
    date: d,
    real: actualMap.get(d) ?? null,
    pred: forecastMap.get(d) ?? null,
    isActual: actualMap.has(d),
  }));

  // Stats charts
  const weeklyData = stats
    ? Object.entries(stats.weekly_avg).map(([k, v]) => ({
        name: DOW_LABELS[Number(k)],
        ventes: v,
      }))
    : [];
  const monthlyData = stats
    ? Object.entries(stats.monthly_avg).map(([k, v]) => ({
        name: MONTH_LABELS[Number(k) - 1],
        ventes: v,
      }))
    : [];

  // Export CSV
  const exportCSV = () => {
    if (!mergedTable.length) return;
    const header = "date,reel,prevu,ecart_abs\n";
    const rows = mergedTable.map(r => {
      const err =
        r.real != null && r.pred != null
          ? Math.abs(r.real - r.pred).toFixed(1)
          : "";
      return `${r.date},${r.real ?? ""},${r.pred != null ? r.pred.toFixed(1) : ""},${err}`;
    });
    const blob = new Blob([header + rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `previsions_${product}_${days}j.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Style tokens ─────────────────────────────────────────────────────────────
  const root = dark
    ? "min-h-screen bg-gradient-to-br from-neutral-950 via-neutral-900 to-neutral-950 text-white"
    : "min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/20 to-slate-100 text-slate-900";

  const card = dark
    ? "bg-neutral-900/80 border border-neutral-800 rounded-2xl shadow-lg backdrop-blur-sm"
    : "bg-white/90 border border-slate-200 rounded-2xl shadow-sm backdrop-blur-sm";

  const muted = dark ? "text-neutral-400" : "text-slate-500";

  const inputCls = dark
    ? "bg-neutral-950/70 border border-neutral-700 text-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
    : "bg-white border border-slate-300 text-slate-900 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500";

  const tabContainer = dark
    ? "inline-flex p-1 rounded-full border border-neutral-800 bg-neutral-900/60"
    : "inline-flex p-1 rounded-full border border-slate-200 bg-white/80";

  const tabActive = "bg-emerald-500 text-black font-semibold shadow-sm";
  const tabInactive = dark
    ? "text-neutral-400 hover:text-neutral-100"
    : "text-slate-500 hover:text-slate-800";

  const gridStroke = dark ? "#27272a" : "#e2e8f0";
  const axisStroke = dark ? "#9ca3af" : "#64748b";
  const tooltipStyle = {
    contentStyle: dark
      ? { background: "#09090b", border: "1px solid #27272a", borderRadius: "0.75rem" }
      : { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "0.75rem" },
    labelStyle: { color: dark ? "#f4f4f5" : "#0f172a", fontWeight: 600 },
  };

  const productColor = productByValue[product]?.color ?? "#10b981";

  const TABS = [
    { id: "dashboard", label: "📊 Tableau de bord" },
    { id: "stats", label: "📈 Statistiques" },
    { id: "importance", label: "🔬 Importance" },
    { id: "about", label: "ℹ️ À propos" },
  ];

  return (
    <div className={`${root} px-4 py-8 flex justify-center`}>
      <div className="w-full max-w-6xl space-y-5">

        {/* ── HEADER ─────────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shadow-md ${
                dark ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-emerald-50 border border-emerald-200"
              }`}
            >
              🍽️
            </div>
            <div>
              <h1 className="text-2xl font-extrabold leading-tight">
                Restaurant Forecast
              </h1>
              <p className={`${muted} text-xs`}>
                Prévisions de ventes · Random Forest · {PRODUCTS.map(p => p.label).join(" · ")}
              </p>
            </div>
          </div>
          <button
            onClick={() => setDark(d => !d)}
            className={`px-4 py-1.5 rounded-full text-sm flex items-center gap-2 border shadow-sm hover:scale-105 transition-transform ${
              dark
                ? "bg-neutral-800 border-neutral-700 text-neutral-100"
                : "bg-white border-slate-200 text-slate-700"
            }`}
          >
            {dark ? "🌙 Sombre" : "☀️ Clair"}
          </button>
        </div>

        {/* ── TABS ───────────────────────────────────────────────────────────── */}
        <div className={tabContainer}>
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className={`px-4 py-1.5 text-xs md:text-sm rounded-full transition ${
                view === t.id ? tabActive : tabInactive
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* À PROPOS                                                           */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {view === "about" && (
          <div className={`${card} p-6 space-y-5`}>
            <h2 className="text-xl font-bold">À propos de l&apos;application</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  title: "Modèle ML",
                  body: "Random Forest Regressor (400 arbres, max_features=sqrt, min_samples_leaf=5). Entraîné sur 2 ans de ventes journalières pour 3 produits.",
                },
                {
                  title: "Features",
                  body: "Jour semaine, mois, jour, trimestre, week-end, lag J-1 / J-7, moyennes glissantes 7j & 14j, météo, promo, prix.",
                },
                {
                  title: "Backend",
                  body: "Python · FastAPI · scikit-learn · pandas · joblib. Endpoints : /health, /api/forecast, /api/features, /api/stats.",
                },
                {
                  title: "Frontend",
                  body: "React 19 · Vite · Tailwind CSS · Recharts. Intervalle de confiance 80 % estimé à partir des 400 arbres individuels.",
                },
              ].map(s => (
                <div
                  key={s.title}
                  className={`rounded-xl p-4 ${dark ? "bg-neutral-800/50" : "bg-slate-50"}`}
                >
                  <p className="font-semibold text-emerald-500 text-sm mb-1">{s.title}</p>
                  <p className={`${muted} text-sm`}>{s.body}</p>
                </div>
              ))}
            </div>

            <div>
              <h3 className="font-semibold mb-3 text-sm">Métriques d&apos;évaluation</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { title: "MAE", desc: "Erreur absolue moyenne en nombre de ventes. Indique de combien le modèle se trompe en moyenne." },
                  { title: "RMSE", desc: "Racine de l'erreur quadratique. Pénalise davantage les grandes erreurs que le MAE." },
                  { title: "MAPE", desc: "Erreur relative en %. Un MAPE de 10 % signifie que le modèle se trompe de 10 % en moyenne." },
                ].map(m => (
                  <div key={m.title} className={`rounded-xl p-3 ${dark ? "bg-neutral-800/50" : "bg-slate-50"}`}>
                    <p className="font-bold text-emerald-400 text-sm">{m.title}</p>
                    <p className={`${muted} text-xs mt-1 leading-relaxed`}>{m.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <p className={`${muted} text-xs border-t ${dark ? "border-neutral-800" : "border-slate-200"} pt-4`}>
              Intervalle de confiance 80 % : calculé en agrégeant les prédictions individuelles des 400 arbres
              (percentile 10 % → 90 %). Il reflète la dispersion des prévisions, pas l&apos;erreur historique.
            </p>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* FEATURE IMPORTANCE                                                 */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {view === "importance" && (
          <SectionCard
            dark={dark}
            title="Importance des variables"
            subtitle="Contribution de chaque variable aux prédictions du modèle Random Forest (somme = 100 %)."
          >
            {featureImportance.length === 0 ? (
              <p className={`${muted} text-sm`}>Chargement…</p>
            ) : (
              <div className="w-full h-[420px]">
                <ResponsiveContainer>
                  <BarChart
                    data={featureImportance}
                    layout="vertical"
                    margin={{ left: 100, right: 30, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                    <XAxis
                      type="number"
                      stroke={axisStroke}
                      tick={{ fontSize: 11 }}
                      tickFormatter={v => `${(v * 100).toFixed(1)}%`}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke={axisStroke}
                      tick={{ fontSize: 11 }}
                      width={100}
                    />
                    <Tooltip
                      {...tooltipStyle}
                      formatter={v => [`${(v * 100).toFixed(2)} %`, "Importance"]}
                    />
                    <Bar dataKey="importance" radius={[0, 6, 6, 0]}>
                      {featureImportance.map((_, i) => (
                        <Cell
                          key={i}
                          fill={`hsl(${152 + i * 10}, 65%, ${58 - i * 2}%)`}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </SectionCard>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* STATISTICS                                                         */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {view === "stats" && (
          <div className="space-y-5">
            {/* Product selector */}
            <div className={`${card} p-4 flex items-center gap-4`}>
              <Select
                label="Produit"
                value={product}
                onChange={setProduct}
                options={PRODUCTS.map(p => ({ value: p.value, label: p.label }))}
                dark={dark}
              />
              {stats && (
                <span className={`${muted} text-xs`}>
                  {stats.total_records} jours · {stats.date_range.start} → {stats.date_range.end}
                </span>
              )}
            </div>

            {stats && (
              <>
                {/* Summary cards */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { label: "Moy.", value: stats.sales.mean.toFixed(0) },
                    { label: "Médiane", value: stats.sales.median.toFixed(0) },
                    { label: "Min", value: stats.sales.min.toFixed(0) },
                    { label: "Max", value: stats.sales.max.toFixed(0) },
                    { label: "Écart-type", value: stats.sales.std.toFixed(1) },
                  ].map(m => (
                    <MetricCard key={m.label} dark={dark} label={m.label} value={m.value} sub="ventes/jour" />
                  ))}
                </div>

                {/* Weekly pattern */}
                <SectionCard dark={dark} title="Ventes moyennes par jour de la semaine" subtitle="Identifie les meilleurs et les moins bons jours.">
                  <div className="w-full h-56">
                    <ResponsiveContainer>
                      <BarChart data={weeklyData}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                        <XAxis dataKey="name" stroke={axisStroke} tick={{ fontSize: 12 }} />
                        <YAxis stroke={axisStroke} tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...tooltipStyle}
                          formatter={v => [`${v} ventes`, "Moyenne"]}
                        />
                        <Bar dataKey="ventes" radius={[6, 6, 0, 0]}>
                          {weeklyData.map((d, i) => (
                            <Cell
                              key={i}
                              fill={d.ventes === Math.max(...weeklyData.map(x => x.ventes)) ? "#10b981" : productColor}
                              opacity={0.85}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </SectionCard>

                {/* Monthly pattern */}
                <SectionCard dark={dark} title="Ventes moyennes par mois" subtitle="Saisonnalité annuelle du produit sélectionné.">
                  <div className="w-full h-56">
                    <ResponsiveContainer>
                      <BarChart data={monthlyData}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                        <XAxis dataKey="name" stroke={axisStroke} tick={{ fontSize: 11 }} />
                        <YAxis stroke={axisStroke} tick={{ fontSize: 11 }} />
                        <Tooltip
                          {...tooltipStyle}
                          formatter={v => [`${v} ventes`, "Moyenne"]}
                        />
                        <Bar dataKey="ventes" radius={[6, 6, 0, 0]} fill={productColor} opacity={0.85} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </SectionCard>
              </>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* DASHBOARD                                                          */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {view === "dashboard" && (
          <>
            {/* Controls */}
            <div className={`${card} p-4 space-y-4`}>
              <div className="flex flex-wrap gap-3 items-center">
                <Select
                  label="Produit"
                  value={product}
                  onChange={setProduct}
                  options={PRODUCTS.map(p => ({ value: p.value, label: p.label }))}
                  dark={dark}
                />
                <Select
                  label="Horizon"
                  value={String(days)}
                  onChange={v => setDays(Number(v))}
                  options={HORIZON_OPTIONS}
                  dark={dark}
                />
                <Select
                  label="Météo simulée"
                  value={weather}
                  onChange={setWeather}
                  options={WEATHER_OPTIONS}
                  dark={dark}
                />
                <label className={`flex items-center gap-2 text-sm cursor-pointer ${muted}`}>
                  <input
                    type="checkbox"
                    checked={promoActive}
                    onChange={e => setPromoActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                  Promotion active
                </label>
              </div>

              {/* Price slider */}
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-48">
                  <span className={`${muted} text-sm whitespace-nowrap`}>
                    Prix simulé
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    value={priceFactor}
                    onChange={e => setPriceFactor(Number(e.target.value))}
                    className="flex-1 accent-emerald-500"
                  />
                  <span
                    className={`text-sm font-bold w-14 text-right ${
                      priceFactor < 90
                        ? "text-emerald-400"
                        : priceFactor > 115
                        ? "text-red-400"
                        : dark
                        ? "text-white"
                        : "text-slate-900"
                    }`}
                  >
                    {priceFactor}%
                  </span>
                </div>

                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={fetchForecast}
                    disabled={loading}
                    className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-semibold px-6 py-2 rounded-xl text-sm shadow-md shadow-emerald-500/30 transition"
                  >
                    {loading ? "Calcul…" : "Lancer la prévision"}
                  </button>
                  <button
                    onClick={exportCSV}
                    disabled={!mergedTable.length}
                    className={`px-4 py-2 rounded-xl border text-sm transition disabled:opacity-40 ${
                      dark
                        ? "border-neutral-700 hover:bg-neutral-800 text-neutral-300"
                        : "border-slate-300 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    Export CSV
                  </button>
                </div>
              </div>

              {/* Visibility toggles */}
              <div className={`flex flex-wrap gap-4 pt-2 border-t ${dark ? "border-neutral-800" : "border-slate-100"}`}>
                {[
                  { label: "Ventes réelles", state: showReal, set: setShowReal },
                  { label: "Prévisions", state: showPred, set: setShowPred },
                  { label: "Intervalle de confiance 80 %", state: showCI, set: setShowCI },
                ].map(({ label, state, set }) => (
                  <label key={label} className={`flex items-center gap-2 text-sm cursor-pointer ${muted}`}>
                    <input
                      type="checkbox"
                      checked={state}
                      onChange={e => set(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {/* Error banner */}
            {error && (
              <div className="flex items-start gap-3 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
                <span className="text-lg leading-none mt-0.5">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {/* Loading skeleton */}
            {loading && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className={`${card} p-4 animate-pulse h-20`}>
                    <div className={`h-3 w-2/3 rounded mb-2 ${dark ? "bg-neutral-700" : "bg-slate-200"}`} />
                    <div className={`h-5 w-1/2 rounded ${dark ? "bg-neutral-600" : "bg-slate-300"}`} />
                  </div>
                ))}
              </div>
            )}

            {/* Metrics */}
            {metrics && !loading && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <MetricCard dark={dark} label="Produit" value={productByValue[product]?.label} />
                  <MetricCard dark={dark} label="MAE" value={metrics.mae.toFixed(1)} sub="ventes / jour" />
                  <MetricCard dark={dark} label="RMSE" value={metrics.rmse.toFixed(1)} sub="ventes / jour" />
                  <MetricCard
                    dark={dark}
                    label="MAPE"
                    value={`${metrics.mape.toFixed(1)} %`}
                    sub="erreur relative"
                    accent={metrics.mape < 10 ? "text-emerald-400" : metrics.mape < 20 ? "text-yellow-400" : "text-red-400"}
                  />
                  <MetricCard dark={dark} label="Total prévu" value={Math.round(totalForecast).toLocaleString()} sub={`sur ${days} jours`} />
                  <MetricCard dark={dark} label="Moy. / jour" value={avgForecast.toFixed(0)} sub="ventes prévues" />
                </div>

                {/* Best / Worst */}
                {bestDay && worstDay && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className={`${card} p-4 flex items-center gap-3`}>
                      <span className="text-3xl">📈</span>
                      <div>
                        <p className={`${muted} text-xs uppercase tracking-wide`}>Meilleur jour prévu</p>
                        <p className="font-semibold text-sm">
                          {bestDay.date}{" "}
                          <span className="text-emerald-400 font-bold">{Math.round(bestDay.pred_sales)} ventes</span>
                        </p>
                        <p className={`${muted} text-xs`}>
                          IC 80 % : {bestDay.ci_low?.toFixed(0)} – {bestDay.ci_high?.toFixed(0)}
                        </p>
                      </div>
                    </div>
                    <div className={`${card} p-4 flex items-center gap-3`}>
                      <span className="text-3xl">📉</span>
                      <div>
                        <p className={`${muted} text-xs uppercase tracking-wide`}>Jour le plus faible</p>
                        <p className="font-semibold text-sm">
                          {worstDay.date}{" "}
                          <span className="text-orange-400 font-bold">{Math.round(worstDay.pred_sales)} ventes</span>
                        </p>
                        <p className={`${muted} text-xs`}>
                          IC 80 % : {worstDay.ci_low?.toFixed(0)} – {worstDay.ci_high?.toFixed(0)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Main forecast chart */}
            {combinedData.length > 0 && !loading && (
              <SectionCard
                dark={dark}
                title="Ventes réelles vs prévisions"
                subtitle="Historique récent (bleu) · Prévisions (vert) · Zone ombrée = intervalle de confiance 80 %"
              >
                <div className="w-full h-80">
                  <ResponsiveContainer>
                    <ComposedChart data={combinedData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="date"
                        stroke={axisStroke}
                        tick={{ fontSize: 10 }}
                        interval="preserveStartEnd"
                      />
                      <YAxis stroke={axisStroke} tick={{ fontSize: 10 }} />
                      <Tooltip {...tooltipStyle} formatter={customTooltipFormatter} />
                      <Legend
                        iconType="line"
                        wrapperStyle={{
                          fontSize: 12,
                          color: dark ? "#9ca3af" : "#64748b",
                        }}
                      />

                      {/* CI band: transparent base + colored top layer */}
                      {showPred && showCI && (
                        <>
                          <Area
                            dataKey="ci_low_val"
                            stackId="ci"
                            fill="transparent"
                            stroke="none"
                            legendType="none"
                            name="ci_low_val"
                            activeDot={false}
                            dot={false}
                          />
                          <Area
                            dataKey="ci_band_height"
                            stackId="ci"
                            fill={`${productColor}22`}
                            stroke="none"
                            name="IC 80 %"
                            activeDot={false}
                            dot={false}
                          />
                        </>
                      )}

                      {showReal && (
                        <Line
                          type="monotone"
                          dataKey="real_sales"
                          stroke="#60a5fa"
                          strokeWidth={2.5}
                          dot={false}
                          name="Ventes réelles"
                          connectNulls={false}
                        />
                      )}
                      {showPred && (
                        <Line
                          type="monotone"
                          dataKey="pred_sales"
                          stroke={productColor}
                          strokeWidth={2.5}
                          dot={false}
                          name="Prévisions"
                          connectNulls={false}
                          strokeDasharray="6 3"
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>
            )}

            {/* Error chart */}
            {errorData.length > 0 && !loading && (
              <SectionCard
                dark={dark}
                title="Erreur absolue sur l'historique récent"
                subtitle="Jours où le modèle est le moins précis — permet d'identifier les patterns difficiles."
              >
                <div className="w-full h-52">
                  <ResponsiveContainer>
                    <BarChart data={errorData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis dataKey="date" stroke={axisStroke} tick={{ fontSize: 10 }} />
                      <YAxis stroke={axisStroke} tick={{ fontSize: 10 }} />
                      <Tooltip
                        {...tooltipStyle}
                        formatter={(v, name) => [`${v} ventes`, name === "abs_error" ? "Erreur abs." : name]}
                      />
                      <Bar dataKey="abs_error" radius={[4, 4, 0, 0]} name="Erreur abs.">
                        {errorData.map((d, i) => (
                          <Cell
                            key={i}
                            fill={d.abs_error < 10 ? "#10b981" : d.abs_error < 25 ? "#f59e0b" : "#ef4444"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>
            )}

            {/* Comparison table */}
            {mergedTable.length > 0 && !loading && (
              <div className={`${card} overflow-hidden`}>
                <div className={`flex items-center justify-between px-5 py-3 border-b ${dark ? "border-neutral-800" : "border-slate-100"}`}>
                  <h2 className="text-base font-semibold">Tableau comparatif</h2>
                  <span className={`${muted} text-xs`}>{mergedTable.length} lignes</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className={dark ? "bg-neutral-800/40" : "bg-slate-50"}>
                      <tr>
                        {["Date", "Type", "Réel", "Prévu", "Écart abs."].map(h => (
                          <th
                            key={h}
                            className={`${muted} text-xs uppercase tracking-wide font-medium py-2.5 ${
                              h === "Date" || h === "Type" ? "text-left px-5" : "text-right px-5"
                            }`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {mergedTable.map(row => {
                        const diff =
                          row.real != null && row.pred != null
                            ? Math.abs(row.real - row.pred)
                            : null;
                        const diffColor =
                          diff == null
                            ? ""
                            : diff < 10
                            ? "text-emerald-400"
                            : diff < 25
                            ? "text-yellow-400"
                            : "text-red-400";
                        return (
                          <tr
                            key={row.date}
                            className={`border-b transition ${
                              dark
                                ? "border-neutral-800/60 hover:bg-neutral-800/30"
                                : "border-slate-100 hover:bg-slate-50"
                            }`}
                          >
                            <td className={`px-5 py-2 font-mono text-xs ${row.isActual ? "text-blue-400" : "text-emerald-400"}`}>
                              {row.date}
                            </td>
                            <td className={`px-5 py-2 text-xs ${muted}`}>
                              {row.isActual ? "Réel" : "Prévu"}
                            </td>
                            <td className="px-5 py-2 text-right">
                              {row.real != null ? Math.round(row.real) : <span className={muted}>—</span>}
                            </td>
                            <td className="px-5 py-2 text-right">
                              {row.pred != null ? row.pred.toFixed(0) : <span className={muted}>—</span>}
                            </td>
                            <td className={`px-5 py-2 text-right font-semibold ${diffColor}`}>
                              {diff != null ? diff.toFixed(1) : <span className={muted}>—</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Empty state */}
            {!loading && !metrics && !error && (
              <div className={`${card} p-16 text-center`}>
                <p className="text-5xl mb-4">📊</p>
                <p className={`${muted} text-sm`}>
                  Configure les paramètres ci-dessus et clique sur{" "}
                  <strong className={dark ? "text-white" : "text-slate-900"}>
                    Lancer la prévision
                  </strong>{" "}
                  pour générer les prévisions.
                </p>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  );
}
