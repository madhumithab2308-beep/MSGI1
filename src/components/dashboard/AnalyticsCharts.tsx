import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  AreaChart,
  Area,
  CartesianGrid,
} from 'recharts';
import { PieChart, TrendingUp, Briefcase } from 'lucide-react';
import { INDUSTRY_BREAKDOWN, BATCH_GROWTH_DATA } from '../../data/mockStats';

export const AnalyticsCharts: React.FC = () => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Chart 1: Industry Distribution (7 cols) */}
      <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-blue-50 text-[#164B91]">
                <Briefcase className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Alumni by Industry & Domain
                </h3>
                <p className="text-xs text-slate-500">Distribution across tech, core engineering, and leadership</p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              12,500+ Sample
            </span>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={INDUSTRY_BREAKDOWN}
                margin={{ top: 10, right: 10, left: -20, bottom: 25 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white text-xs p-2.5 rounded-xl shadow-xl">
                          <p className="font-bold">{data.name}</p>
                          <p className="text-slate-300 mt-0.5">
                            Alumni: <span className="font-bold text-[#E9B52E]">{data.count.toLocaleString()}</span>
                          </p>
                          <p className="text-slate-400">Share: {data.percentage}%</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="count" fill="#164B91" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
          <span>Technology & Core Engineering lead with 60%+ representation</span>
          <span className="font-semibold text-[#164B91]">Updated Nov 2026</span>
        </div>
      </div>

      {/* Chart 2: Batch Growth & Mentorship Expansion (5 cols) */}
      <div className="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
                <TrendingUp className="w-5 h-5 text-[#E9B52E]" />
              </span>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Network Growth Trajectory
                </h3>
                <p className="text-xs text-slate-500">Registered alumni & mentors per batch</p>
              </div>
            </div>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={BATCH_GROWTH_DATA}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#09285C" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#09285C" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorMentors" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E9B52E" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="#E9B52E" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-slate-900 text-white text-xs p-2.5 rounded-xl shadow-xl">
                          <p className="font-bold text-[#E9B52E]">Batch of {label}</p>
                          <p className="text-slate-300 mt-1">
                            Alumni: <span className="font-bold">{payload[0]?.value}</span>
                          </p>
                          <p className="text-amber-300">
                            Mentors: <span className="font-bold">{payload[1]?.value}</span>
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#09285C"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorCount)"
                  name="Alumni"
                />
                <Area
                  type="monotone"
                  dataKey="mentors"
                  stroke="#E9B52E"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorMentors)"
                  name="Mentors"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#09285C]" /> Alumni
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E9B52E]" /> Mentors
            </span>
          </div>
          <span className="font-semibold text-emerald-600">+18% Annual Acceleration</span>
        </div>
      </div>
    </div>
  );
};
