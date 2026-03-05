'use client';

import React from 'react';
import { ShieldAlert, ShieldCheck, Shield, TrendingDown } from 'lucide-react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    ReferenceLine
} from 'recharts';

interface RibbonProps {
    rating: string;
    baseline: number;
    riskAdjusted: number;
    survivalProb: number;
}

export default function ConfidenceRibbon({ rating, baseline, riskAdjusted, survivalProb }: RibbonProps) {

    // Choose colors/icons based on rating (AAA, AA, A, B, C)
    const getRatingStyle = (r: string) => {
        if (r.startsWith('A')) return { color: 'text-emerald-400', bg: 'bg-emerald-900/20', border: 'border-emerald-500/50', icon: ShieldCheck };
        if (r === 'B') return { color: 'text-yellow-400', bg: 'bg-yellow-900/20', border: 'border-yellow-500/50', icon: Shield };
        return { color: 'text-red-500', bg: 'bg-red-900/20', border: 'border-red-500/50', icon: ShieldAlert };
    };

    const style = getRatingStyle(rating);
    const Icon = style.icon;

    // Data for the Bar Chart comparison
    const data = [
        {
            name: 'Baseline',
            Biomass: baseline,
            fill: '#a3a3a3' // neutral-400
        },
        {
            name: 'Risk-Adjusted',
            Biomass: riskAdjusted,
            fill: rating.startsWith('A') ? '#34d399' : rating === 'B' ? '#fbbf24' : '#ef4444'
        }
    ];

    return (
        <div className={`mt-4 rounded-xl border ${style.border} ${style.bg} p-5 overflow-hidden relative shadow-[0_0_30px_rgba(0,0,0,0.3)]`}>

            {/* Header Section */}
            <div className="flex justify-between items-start mb-6">
                <div>
                    <h2 className="text-sm font-medium text-neutral-400 uppercase tracking-wider mb-1">Carbon Credit Rating</h2>
                    <div className="flex items-center gap-3">
                        <Icon className={`w-8 h-8 ${style.color}`} />
                        <span className={`text-4xl font-black ${style.color}`}>{rating}</span>
                    </div>
                </div>
                <div className="text-right">
                    <p className="text-xs text-neutral-500 mb-1">100-Year Survival Prob.</p>
                    <p className="text-xl font-bold text-neutral-200">{(survivalProb * 100).toFixed(1)}%</p>
                </div>
            </div>

            {/* Chart Section */}
            <div className="h-40 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#404040" vertical={false} />
                        <XAxis dataKey="name" stroke="#a3a3a3" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis stroke="#a3a3a3" fontSize={11} tickLine={false} axisLine={false} />
                        <Tooltip
                            cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                            contentStyle={{ backgroundColor: '#171717', border: '1px solid #404040', borderRadius: '8px' }}
                            itemStyle={{ color: '#fff' }}
                        />
                        <Bar dataKey="Biomass" radius={[4, 4, 0, 0]} maxBarSize={60} />
                    </BarChart>
                </ResponsiveContainer>
            </div>

            {/* Footer Metrics */}
            <div className="mt-4 pt-4 border-t border-neutral-700/50 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-neutral-400">
                    <TrendingDown className="w-4 h-4" />
                    <span>Expected Loss: <strong>{(baseline - riskAdjusted).toFixed(1)} t/ha</strong></span>
                </div>
                <span className="text-neutral-500 font-mono">Sim: 10,000 iter</span>
            </div>

        </div>
    );
}
