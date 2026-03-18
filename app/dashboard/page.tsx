'use client';

/**
 * @fileoverview Dashboard Principal - Braiins-Lean V1
 * 
 * Interfaz de gestión premium para la orquestación de Spot Mining.
 * Proporciona visibilidad en tiempo real de exposiciones, profits,
 * y permite operaciones manuales críticas.
 * 
 * @module Dashboard
 * @requires React
 * @requires lucide-react - Iconografía profesional
 */

import React, { useState, useEffect } from 'react';
import {
  Zap,
  TrendingUp,
  ShieldCheck,
  Cpu,
  PlusCircle,
  Clock,
  Bitcoin,
  Share2,
  Bell,
  AlertTriangle,
  RefreshCw,
  Copy,
  CheckCircle
} from 'lucide-react';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Interfaz para las estadísticas principales del dashboard
 */
interface DashboardStats {
  /** Exposición activa total en BTC */
  exposure: number;
  /** Profit acumulado en BTC */
  profit: number;
  /** Número de bids activos */
  bids: number;
  /** Estado operacional del sistema */
  status: 'Operational' | 'Degraded' | 'Maintenance';
  /** Hashrate activo en TH/s */
  hashrate: number;
}

/**
 * Interfaz para las órdenes/bids del marketplace
 */
interface BidOrder {
  id: string;
  amount: string;
  created: Date;
  status: 'Matched' | 'Out bidded' | 'Completed' | 'Pending';
  priority: 'High' | 'Standard' | 'Low';
}

/**
 * Interfaz para los logs del sistema
 */
interface SystemLog {
  timestamp: Date;
  source: 'poll-braiins' | 'webhooks/btcpay' | 'manual/override' | 'system';
  message: string;
  level: 'info' | 'warning' | 'error' | 'success';
}

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

export default function Dashboard() {
  // Estados del dashboard
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    exposure: 2.45,
    profit: 0.1245,
    bids: 3,
    status: 'Operational',
    hashrate: 156.7
  });

  // Estados para formularios
  const [bidAmount, setBidAmount] = useState<string>('');
  const [bidPriority, setBidPriority] = useState<'High' | 'Standard' | 'Low'>('Standard');
  const [referralName, setReferralName] = useState<string>('');
  const [referralLink, setReferralLink] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  // Estados para datos mock (en producción vendrían de la API)
  const [activeBids, setActiveBids] = useState<BidOrder[]>([
    { id: '#B-9201', amount: '42 SAT/Th', created: new Date(Date.now() - 120000), status: 'Matched', priority: 'High' },
    { id: '#B-9195', amount: '40 SAT/Th', created: new Date(Date.now() - 900000), status: 'Out bidded', priority: 'Standard' },
    { id: '#B-9182', amount: '38 SAT/Th', created: new Date(Date.now() - 3600000), status: 'Completed', priority: 'Low' },
  ]);

  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([
    { timestamp: new Date(Date.now() - 30000), source: 'poll-braiins', message: 'Checking spot opportunities...', level: 'info' },
    { timestamp: new Date(Date.now() - 28000), source: 'poll-braiins', message: 'Condition not met: min_margin < 15%', level: 'warning' },
    { timestamp: new Date(Date.now() - 90000), source: 'poll-braiins', message: 'Polling baseline updated.', level: 'success' },
    { timestamp: new Date(Date.now() - 185000), source: 'webhooks/btcpay', message: 'Invoice #1029 Settled. Profit tracked.', level: 'success' },
  ]);

  // ==========================================================================
  // EFECTOS
  // ==========================================================================

  /**
   * Simula la carga inicial y establece polling de estadísticas
   */
  useEffect(() => {
    const loadDashboard = async () => {
      try {
        // En producción: fetch real a /api/stats
        await new Promise(resolve => setTimeout(resolve, 800));
        setLoading(false);
      } catch (error) {
        console.error('Error loading dashboard:', error);
        setLoading(false);
      }
    };

    loadDashboard();

    // Simular actualizaciones en tiempo real
    const interval = setInterval(() => {
      // En producción: actualizar con datos reales
      setStats(prev => ({
        ...prev,
        exposure: prev.exposure + 0.001,
        profit: prev.profit + 0.0005
      }));
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  // ==========================================================================
  // MANEJADORES DE EVENTOS
  // ==========================================================================

  /**
   * Maneja la creación de un bid manual
   * @param e - Evento del formulario
   */
  const handleManualBid = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!bidAmount || parseFloat(bidAmount) <= 0) {
      alert('Please enter a valid bid amount');
      return;
    }

    try {
      // En producción: POST a /api/manual/bid
      console.log('Placing bid:', { amount: bidAmount, priority: bidPriority });

      // Simular éxito
      const newBid: BidOrder = {
        id: `#B-${Math.floor(Math.random() * 10000)}`,
        amount: `${bidAmount} SAT/Th`,
        created: new Date(),
        status: 'Pending',
        priority: bidPriority
      };

      setActiveBids(prev => [newBid, ...prev]);
      setBidAmount('');

      // Añadir log del sistema
      addSystemLog('manual/override', `Manual bid placed: ${bidAmount} SAT/Th`, 'success');

    } catch (error) {
      console.error('Error placing bid:', error);
      alert('Error placing bid. Please try again.');
    }
  };

  /**
   * Genera un link de referido para Aureo
   * @param e - Evento del formulario
   */
  const generateReferral = (e: React.FormEvent) => {
    e.preventDefault();

    if (!referralName.trim()) {
      alert('Please enter a unique identifier');
      return;
    }

    const link = `https://braiins.app/?ref=${encodeURIComponent(referralName.trim())}`;
    setReferralLink(link);

    // Log del sistema
    addSystemLog('system', `Referral link generated for: ${referralName}`, 'info');
  };

  /**
   * Copia el link de referido al portapapeles
   */
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Error copying to clipboard:', error);
    }
  };

  /**
   * Añade una entrada al log del sistema
   */
  const addSystemLog = (source: SystemLog['source'], message: string, level: SystemLog['level'] = 'info') => {
    const newLog: SystemLog = {
      timestamp: new Date(),
      source,
      message,
      level
    };
    setSystemLogs(prev => [newLog, ...prev.slice(0, 49)]); // Mantener últimos 50 logs
  };

  /**
   * Refresca las estadísticas manualmente
   */
  const refreshStats = async () => {
    setLoading(true);
    try {
      // En producción: fetch real
      await new Promise(resolve => setTimeout(resolve, 500));
      // Aquí iría la actualización real
      setLoading(false);
    } catch (error) {
      console.error('Error refreshing stats:', error);
      setLoading(false);
    }
  };

  // ==========================================================================
  // RENDERIZADO CONDICIONAL (LOADING)
  // ==========================================================================

  if (loading) {
    return (
      <div className="flex bg-[#09090b] h-screen items-center justify-center">
        <div className="flex flex-col items-center">
          <Zap className="text-[#f59e0b] w-12 h-12 mb-4 animate-bounce" />
          <p className="text-[#a1a1aa] font-medium tracking-widest uppercase text-sm">
            Synchronizing Engine...
          </p>
          <p className="text-[#71717a] text-xs mt-2">
            Loading real-time metrics
          </p>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // RENDERIZADO PRINCIPAL
  // ==========================================================================

  return (
    <div className="min-h-screen bg-[#09090b] text-[#fafafa] p-6 lg:p-12">
      {/* Background Glow Effects */}
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-[#f59e0b]/10 blur-[100px] pointer-events-none -z-10" />
      <div className="fixed bottom-0 right-1/4 w-[500px] h-[500px] bg-[#ca8a04]/5 blur-[100px] pointer-events-none -z-10" />

      {/* Header */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-12 gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight mb-1">
            <span className="bg-gradient-to-r from-amber-500 to-yellow-500 text-transparent bg-clip-text">
              Braiins-Lean
            </span>{' '}
            <span className="text-zinc-500 font-light">V1</span>
          </h1>
          <p className="text-zinc-400">Advanced Spot Mining Orchestrator</p>
        </div>

        <div className="flex items-center gap-4">
          {/* Status Indicator */}
          <div className="flex items-center gap-4 bg-zinc-900/50 border border-zinc-800 p-2 rounded-2xl glass px-4 py-2">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${stats.status === 'Operational' ? 'bg-emerald-500 animate-pulse' :
                  stats.status === 'Degraded' ? 'bg-yellow-500' : 'bg-red-500'
                }`} />
              <span className={`text-sm font-semibold ${stats.status === 'Operational' ? 'text-emerald-500' :
                  stats.status === 'Degraded' ? 'text-yellow-500' : 'text-red-500'
                }`}>{stats.status}</span>
            </div>
            <div className="h-4 w-[1px] bg-zinc-700" />
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-zinc-500" />
              <span className="text-sm text-zinc-400">
                {systemLogs.filter(l => l.level === 'warning' || l.level === 'error').length} Alerts
              </span>
            </div>
            <button
              onClick={refreshStats}
              className="p-1 hover:bg-zinc-800 rounded-lg transition-colors"
              title="Refresh stats"
            >
              <RefreshCw className="w-4 h-4 text-zinc-500" />
            </button>
          </div>
        </div>
      </header>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <StatCard
          icon={<Cpu className="w-5 h-5 text-amber-500" />}
          label="Active Exposure"
          value={`${stats.exposure.toFixed(3)} BTC`}
          trend={`${stats.hashrate} TH/s active`}
          trendUp={true}
        />
        <StatCard
          icon={<TrendingUp className="w-5 h-5 text-emerald-500" />}
          label="Total Profit"
          value={`+${stats.profit.toFixed(4)} BTC`}
          trend="5.2% ROI (24h)"
          trendUp={true}
        />
        <StatCard
          icon={<ShieldCheck className="w-5 h-5 text-blue-500" />}
          label="Live Bids"
          value={stats.bids.toString()}
          trend="Spot Optimal Conditions"
          trendUp={undefined}
        />
        <StatCard
          icon={<Clock className="w-5 h-5 text-zinc-500" />}
          label="Next Poll"
          value="42s"
          trend="Interval: 60s | Auto"
          trendUp={undefined}
        />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Manual Bid Section */}
        <section className="lg:col-span-2 glass p-8 glow-card">
          <div className="flex items-center gap-3 mb-6">
            <PlusCircle className="w-6 h-6 text-amber-500" />
            <h2 className="text-xl font-bold">Place Manual Bid</h2>
            <span className="text-xs bg-amber-500/10 text-amber-500 px-2 py-1 rounded-full ml-auto">
              Override Active
            </span>
          </div>

          <form onSubmit={handleManualBid} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-sm text-zinc-400">Bid Amount (SAT/Th)</label>
                <input
                  type="number"
                  value={bidAmount}
                  onChange={(e) => setBidAmount(e.target.value)}
                  placeholder="e.g. 50"
                  min="0.01"
                  step="0.01"
                  className="w-full bg-black/30 border border-zinc-800 rounded-lg p-3 outline-none focus:border-amber-500/50 transition-colors"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm text-zinc-400">Priority Level</label>
                <select
                  value={bidPriority}
                  onChange={(e) => setBidPriority(e.target.value as typeof bidPriority)}
                  className="w-full bg-black/30 border border-zinc-800 rounded-lg p-3 outline-none focus:border-amber-500/50 transition-colors"
                >
                  <option value="Standard">Standard</option>
                  <option value="High">High (Aggressive)</option>
                  <option value="Low">Low (Preserve Margin)</option>
                </select>
              </div>
            </div>

            <div className="flex gap-4">
              <button type="submit" className="bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-600 hover:to-yellow-700 text-black font-semibold py-3 px-8 rounded-lg transition-all transform hover:scale-105">
                Execute Strategy
              </button>
              <button type="button" className="border border-zinc-700 hover:bg-zinc-800 py-3 px-6 rounded-lg text-sm transition-colors">
                Advanced Parameters
              </button>
            </div>
          </form>

          {/* Active Marketplace Bids Table */}
          <div className="mt-12">
            <h3 className="text-lg font-semibold mb-6">Active Marketplace Bids</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-zinc-800 border-b text-zinc-500 text-sm">
                    <th className="pb-4 font-normal">ID</th>
                    <th className="pb-4 font-normal">Amount</th>
                    <th className="pb-4 font-normal">Priority</th>
                    <th className="pb-4 font-normal">Created</th>
                    <th className="pb-4 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {activeBids.map((bid) => (
                    <BidRow
                      key={bid.id}
                      id={bid.id}
                      amount={bid.amount}
                      priority={bid.priority}
                      time={formatTimeAgo(bid.created)}
                      status={bid.status}
                      statusColor={getStatusColor(bid.status)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Side Panel */}
        <div className="space-y-8">
          {/* Referral Section */}
          <section className="glass p-8 glow-card overflow-hidden relative">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <Bitcoin className="w-24 h-24" />
            </div>
            <div className="flex items-center gap-3 mb-6">
              <Share2 className="w-6 h-6 text-zinc-400" />
              <h2 className="text-xl font-bold">Aureo Referral</h2>
            </div>
            <p className="text-sm text-zinc-400 mb-6">
              Earn 50% commission contribution from referred node revenue.
            </p>

            <form onSubmit={generateReferral} className="space-y-4">
              <input
                type="text"
                value={referralName}
                onChange={(e) => setReferralName(e.target.value)}
                placeholder="Unique identifier (e.g., company name)"
                className="w-full bg-black/30 border border-zinc-800 rounded-lg p-3 outline-none focus:border-amber-500/50 transition-colors"
                required
              />
              <button
                type="submit"
                className="bg-zinc-800 hover:bg-zinc-700 w-full py-3 rounded-lg text-sm font-semibold transition-colors"
              >
                Generate Referral Link
              </button>
            </form>

            {referralLink && (
              <div className="mt-6 p-4 bg-zinc-900 rounded-lg border border-dashed border-zinc-700 animate-in fade-in slide-in-from-top-2">
                <div className="flex justify-between items-center mb-2">
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest">
                    Your Unique Referral Link
                  </p>
                  <button
                    onClick={copyToClipboard}
                    className="text-zinc-500 hover:text-amber-500 transition-colors"
                    title="Copy to clipboard"
                  >
                    {copied ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-sm truncate text-amber-500 font-mono bg-black/30 p-2 rounded">
                  {referralLink}
                </p>
              </div>
            )}
          </section>

          {/* System Logs */}
          <section className="glass p-8 glow-card">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold">System Logs</h2>
              <span className="text-xs text-zinc-500">Live Feed</span>
            </div>
            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-zinc-800">
              {systemLogs.map((log, index) => (
                <LogItem
                  key={index}
                  time={formatTime(log.timestamp)}
                  source={log.source}
                  msg={log.message}
                  level={log.level}
                />
              ))}
            </div>
          </section>

          {/* System Health Alert */}
          {stats.status !== 'Operational' && (
            <section className="glass p-6 glow-card border-yellow-500/20 bg-yellow-500/5">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-yellow-500" />
                <div>
                  <h3 className="font-semibold">System Degraded</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Some operations may be delayed. Engineering team notified.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// COMPONENTES AUXILIARES
// ============================================================================

/**
 * Tarjeta de estadísticas
 */
function StatCard({ icon, label, value, trend, trendUp }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  trend: string;
  trendUp?: boolean;
}) {
  return (
    <div className="glass p-6 glow-card hover:border-zinc-700 transition-colors">
      <div className="flex justify-between items-start mb-4">
        <div className="p-2 bg-zinc-900 rounded-lg">
          {icon}
        </div>
      </div>
      <p className="text-zinc-500 text-sm mb-1">{label}</p>
      <h3 className="text-2xl font-bold mb-2">{value}</h3>
      <p className={`text-xs flex items-center gap-1 ${trendUp === true ? 'text-emerald-500' :
          trendUp === false ? 'text-red-500' :
            'text-zinc-400'
        }`}>
        <span className="w-1 h-1 rounded-full bg-current" />
        {trend}
      </p>
    </div>
  );
}

/**
 * Fila de la tabla de bids
 */
function BidRow({ id, amount, priority, time, status, statusColor }: {
  id: string;
  amount: string;
  priority: string;
  time: string;
  status: string;
  statusColor: string;
}) {
  return (
    <tr className="border-zinc-900 border-b last:border-0 hover:bg-zinc-900/20 transition-colors">
      <td className="py-4 text-zinc-400 font-mono">{id}</td>
      <td className="py-4 font-semibold">{amount}</td>
      <td className="py-4">
        <span className={`text-xs px-2 py-1 rounded-full ${priority === 'High' ? 'bg-red-500/10 text-red-500' :
            priority === 'Standard' ? 'bg-blue-500/10 text-blue-500' :
              'bg-zinc-500/10 text-zinc-500'
          }`}>
          {priority}
        </span>
      </td>
      <td className="py-4 text-zinc-500">{time}</td>
      <td className={`py-4 font-medium ${statusColor}`}>{status}</td>
    </tr>
  );
}

/**
 * Elemento de log del sistema
 */
function LogItem({ time, msg, source, level }: {
  time: string;
  msg: string;
  source: string;
  level: 'info' | 'warning' | 'error' | 'success';
}) {
  const getLevelColor = () => {
    switch (level) {
      case 'success': return 'text-emerald-500';
      case 'warning': return 'text-yellow-500';
      case 'error': return 'text-red-500';
      default: return 'text-blue-500';
    }
  };

  return (
    <div className="flex gap-3 text-xs group hover:bg-zinc-900/30 p-2 rounded-lg transition-colors">
      <span className="text-zinc-600 shrink-0 font-mono">{time}</span>
      <div className="flex-1 min-w-0">
        <span className={`font-semibold mr-2 ${getLevelColor()}`}>
          [{source}]
        </span>
        <span className="text-zinc-400 group-hover:text-zinc-300 transition-colors">
          {msg}
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// FUNCIONES UTILITARIAS
// ============================================================================

/**
 * Formatea una fecha para mostrar tiempo relativo
 */
function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);

  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/**
 * Formatea timestamp para logs
 */
function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/**
 * Obtiene color según estado del bid
 */
function getStatusColor(status: BidOrder['status']): string {
  switch (status) {
    case 'Matched': return 'text-emerald-500';
    case 'Out bidded': return 'text-red-500';
    case 'Completed': return 'text-zinc-500';
    case 'Pending': return 'text-yellow-500';
    default: return 'text-zinc-400';
  }
}