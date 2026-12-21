import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight } from "lucide-react";
import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { countPercent } from "./analytics-data";

const number = new Intl.NumberFormat();
const display = value => Number.isSafeInteger(value) ? number.format(value) : "Unavailable";
const percent = value => value == null ? "—" : value + "%";

export function AnalyticsPanel({ title, description, action, icon: Icon, children, className = "" }) {
  return <section className={`analysis-panel ${className}`} aria-label={title}>
    <header className="analysis-panel-heading">
      <div className="analysis-panel-identity">
        {Icon && <Icon className="analysis-section-icon" size={24} aria-hidden="true"/>}
        <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
      </div>
      {action && <Link className="analysis-link" to={action.to}>{action.label}<ArrowUpRight size={14} aria-hidden="true" /></Link>}
    </header>
    {children}
  </section>;
}

function ChartMessage({ distribution }) {
  return <p className="analysis-chart-message">{distribution ? "No records in this distribution." : "Distribution unavailable."}</p>;
}

function CountTooltip({ active, payload, host, total }) {
  const point = active && payload?.[0]?.payload;
  if (!point?.name) return null;
  const content = <div className="analysis-tooltip">
    <span className="analysis-swatch" style={{ background: point.color }} aria-hidden="true"/>
    <strong>{point.name}</strong><span>{display(point.value)}{total != null && <> ({percent(countPercent(point.value,total))})</>}</span>
  </div>;
  return host ? createPortal(content, host) : content;
}

export function CountLegend({ distribution, links, percentages = false, compact = false }) {
  if (!distribution) return null;
  return <ul className={`analysis-legend ${compact ? "analysis-legend-compact" : ""}`}>
    {distribution.data.map(row => {
      const content = <><span className="analysis-swatch" style={{background:row.color}} aria-hidden="true" />
        <span>{row.name}</span><b>{display(row.value)}</b>
        {percentages && <small>{percent(countPercent(row.value, distribution.total))}</small>}</>;
      return <li key={row.key}>{links?.[row.key] ? <Link to={links[row.key]}>{content}</Link> : <div>{content}</div>}</li>;
    })}
  </ul>;
}

export function CountColumns({ distribution, links }) {
  const gradient = useId().replace(/[^a-z0-9-]/gi, "");
  return <>
    {distribution?.total > 0 ? <div className="analysis-bar-area" data-platform-chart="columns">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width:320,height:240}}>
        <BarChart accessibilityLayer data={distribution.data} margin={{top:24,right:14,bottom:0,left:0}}>
          <defs>{distribution.data.map(row => <linearGradient id={gradient+row.key} key={row.key} x2="0" y2="1">
            <stop offset="0" stopColor={row.color}/><stop offset="1" stopColor={row.color} stopOpacity=".72"/>
          </linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="var(--analysis-grid)" strokeDasharray="3 5" />
          <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} tickMargin={10}
            tick={{fill:"var(--ui-muted)",fontSize:11}} />
          <YAxis width={38} allowDecimals={false} axisLine={false} tickLine={false}
            tick={{fill:"var(--ui-muted)",fontSize:11}} tickFormatter={value=>number.format(value)} />
          <Tooltip content={<CountTooltip/>} cursor={{fill:"var(--ui-hover)"}} isAnimationActive={false}/>
          <Bar dataKey="value" radius={[7,7,2,2]} maxBarSize={62} isAnimationActive={false}>
            {distribution.data.map(row=><Cell key={row.key} fill={`url(#${gradient+row.key})`}/>)}
            <LabelList dataKey="value" position="top" fill="var(--ui-ink)" fontSize={12} formatter={display}/>
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div> : <ChartMessage distribution={distribution}/>}
    <CountLegend distribution={distribution} links={links} compact/>
  </>;
}

export function CountDonut({ distribution, links, centerValue, centerLabel = "Customers" }) {
  const [tooltipHost, setTooltipHost] = useState(null);
  return <div className="analysis-donut-layout">
    {distribution?.total > 0 ? <div className="analysis-donut-area" data-platform-chart="donut">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width:180,height:180}}>
        <PieChart accessibilityLayer>
          <Pie data={distribution.data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="92%"
            paddingAngle={distribution.data.filter(row=>row.value>0).length>1?2:0}
            cornerRadius={3} stroke="none" isAnimationActive={false}>
            {distribution.data.map(row=><Cell key={row.key} fill={row.color}/>)}
          </Pie>
          {tooltipHost && <Tooltip content={<CountTooltip host={tooltipHost} total={distribution.total}/>} isAnimationActive={false}/>}
        </PieChart>
      </ResponsiveContainer>
      <span className="analysis-donut-total"><b>{centerValue ?? display(distribution.total)}</b><small>{centerLabel}</small></span>
    </div> : <ChartMessage distribution={distribution}/>}
    {distribution?.total > 0 && <div ref={setTooltipHost} className="analysis-donut-tooltip-slot"/>}
    <CountLegend distribution={distribution} links={links} percentages/>
  </div>;
}

export function CountStack({ distribution, links }) {
  if (!distribution?.total) return <><ChartMessage distribution={distribution}/><CountLegend distribution={distribution} links={links}/></>;
  return <>
    <div className="analysis-stacked" aria-hidden="true">
      {distribution.data.filter(row=>row.value>0).map(row=><span key={row.key}
        style={{flexGrow:row.value,background:row.color}}/>)}
    </div>
    <CountLegend distribution={distribution} links={links} percentages/>
  </>;
}

export function CoverageRing({ value, total }) {
  const ratio = countPercent(value,total);
  return <div className="analysis-coverage">
    <span className="analysis-coverage-ring" style={{"--coverage":(ratio ?? 0)+"%"}} aria-hidden="true"><b>{percent(ratio)}</b></span>
    <span><strong>GPS Installation Coverage</strong><small>{ratio === null ? "Coverage unavailable" :
      `${percent(ratio)} · ${display(value)} of ${display(total)} ${total === 1 ? "vehicle" : "vehicles"}`}</small></span>
  </div>;
}
