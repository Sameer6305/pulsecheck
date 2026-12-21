/**
 * Average response time per bucket (Recharts). Buckets that contained failed checks get a red
 * marker on the baseline, so outages stay visible even when no response time was recorded
 * (a request that timed out has no response time).
 */
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatChartTick, formatDateTime } from '../utils/format';

function OutageMarker({ cx, cy, payload }) {
  if (!payload.down || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  return <circle cx={cx} cy={cy} r={4} fill="var(--down)" stroke="#fff" strokeWidth={1.5} />;
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <strong>{formatDateTime(point.timestamp)}</strong>
      <span>
        Avg response: {point.avgResponseTimeMs === null ? '—' : `${point.avgResponseTimeMs} ms`}
      </span>
      <span>
        Checks: {point.up} up{point.down ? `, ${point.down} down` : ''}
      </span>
    </div>
  );
}

export default function ResponseTimeChart({ points, range }) {
  // `outage` is 0 (the baseline) for buckets with failed checks, null otherwise.
  const data = points.map((point) => ({ ...point, outage: point.down ? 0 : null }));
  return (
    <div className="chart" aria-label="Response time chart">
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="timestamp"
            tickFormatter={(value) => formatChartTick(value, range)}
            minTickGap={40}
            tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
            stroke="var(--border)"
          />
          <YAxis
            unit=" ms"
            width={70}
            tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
            stroke="var(--border)"
          />
          <Tooltip content={<ChartTooltip />} />
          <Line
            type="monotone"
            dataKey="avgResponseTimeMs"
            stroke="var(--brand)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 5 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="outage"
            stroke="none"
            dot={<OutageMarker />}
            activeDot={false}
            legendType="none"
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
