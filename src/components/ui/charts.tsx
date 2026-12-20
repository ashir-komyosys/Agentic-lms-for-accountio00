"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface TrendPoint {
  label: string;
  value: number;
}

export function EnrollmentTrendChart({
  data,
  valueLabel = "Students",
  height = 200,
}: {
  data: TrendPoint[];
  valueLabel?: string;
  height?: number;
}) {
  if (!data.length) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
        No trend data available yet.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }} aria-label={`${valueLabel} trend chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="accOrangeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#EA5003" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#EA5003" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              borderRadius: 12,
              fontSize: 12,
              color: "var(--text-primary)",
              boxShadow: "var(--shadow-md)",
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            name={valueLabel}
            stroke="#EA5003"
            strokeWidth={2.2}
            fillOpacity={1}
            fill="url(#accOrangeFill)"
            activeDot={{ r: 5, fill: "#EA5003", stroke: "#FFFFFF", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WeeklyBarChart({
  data,
  valueLabel = "Count",
  height = 190,
}: {
  data: TrendPoint[];
  valueLabel?: string;
  height?: number;
}) {
  if (!data.length) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
        No chart records available.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }} aria-label={`${valueLabel} bar chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: "var(--primary-soft)", opacity: 0.5 }}
            contentStyle={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              borderRadius: 12,
              fontSize: 12,
              color: "var(--text-primary)",
              boxShadow: "var(--shadow-md)",
            }}
          />
          <Bar
            dataKey="value"
            name={valueLabel}
            fill="#EA5003"
            radius={[6, 6, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
