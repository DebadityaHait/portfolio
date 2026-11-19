import React, { useEffect, useMemo, useState } from 'react';
import { ArrowClockwise, ArrowLeft, ArrowSquareOut, CaretDown, ChartBar, Globe, ShieldCheck } from '@phosphor-icons/react';
import './ResumeActivity.css';
const labels = { browser:'Browser-like', automated:'Probable automated', uncertain:'Uncertain' };
const date = value => new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function groupEvents(events) {
  const groups = [], latest = new Map();
  // Chronological grouping makes the session window independent of request ordering.
  for (const event of [...events].sort((a,b) => a.occurred_at-b.occurred_at || a.id-b.id)) {
    const key = JSON.stringify([event.slug,event.ip,event.user_agent,event.classification]);
    let group = latest.get(key);
    if (!group || event.occurred_at-group.last > 30*60*1000) { group={key:`${key}-${event.id}`,slug:event.slug,classification:event.classification,last:event.occurred_at,events:[]}; groups.push(group); latest.set(key,group); }
    group.last=event.occurred_at; group.events.push(event);
  }
  return groups.sort((a,b)=>b.last-a.last);
}
export default function ResumeActivity() {
  const [slug,setSlug]=useState(''),[category,setCategory]=useState('possible'),[days,setDays]=useState('30');
  const [totals,setTotals]=useState({}),[events,setEvents]=useState([]),[cursor,setCursor]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');setEvents([]);setCursor(null);
    const q=new URLSearchParams({slug,classification:category,days});
    fetch(`/admin/resumes/activity?${q}`,{signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setEvents(data.events);setTotals(data.totals || {});setCursor(data.more?{before:data.nextBefore,beforeId:data.nextBeforeId}:null)}).catch(e=>{if(e.name!=='AbortError')setError(e.message || 'Could not load activity.')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[slug,category,days,refresh]);
  async function loadMore(){setLoading(true);setError('');try{const q=new URLSearchParams({slug,classification:category,days,...cursor});const r=await fetch(`/admin/resumes/activity?${q}`),data=await r.json();if(!r.ok)throw Error(data.error);setEvents(previous=>[...previous,...data.events]);setCursor(data.more?{before:data.nextBefore,beforeId:data.nextBeforeId}:null)}catch(e){setError(e.message||'Could not load more requests.')}finally{setLoading(false)}}
  const groups=useMemo(()=>groupEvents(events),[events]);
  return <main className="activity-app"><div className="activity-shell">
    <header className="activity-topbar"><a href="/admin/resumes" className="activity-brand"><span>dh</span><strong>Resume manager</strong></a><nav aria-label="Resume navigation"><a href="/admin/resumes">Resumes</a><a href="/admin/resumes/dashboard" aria-current="page">Activity</a><a href="/" target="_blank" rel="noreferrer">Portfolio <ArrowSquareOut size={14}/></a></nav></header>
    <section className="resume-activity" aria-labelledby="activity-heading">
    <a className="activity-back" href="/admin/resumes"><ArrowLeft size={15}/> Manage resumes</a>
    <div className="activity-heading"><div><h1 id="activity-heading">Resume activity<span>.</span></h1><p>A closer look at requests to your company-specific links.</p></div><button type="button" className="activity-refresh" onClick={()=>setRefresh(n=>n+1)} aria-label="Refresh activity"><ArrowClockwise size={18}/> Refresh</button></div>
    <div className="activity-notice"><ShieldCheck size={22} aria-hidden="true"/><p>Requests can come from security scanners or previews. A browser-like request does not prove that someone read your resume.</p></div>
    <div className="activity-filters"><label>Company or link<input value={slug} onChange={e=>setSlug(e.target.value)} placeholder="Search link name"/></label><label>Activity<select value={category} onChange={e=>setCategory(e.target.value)}><option value="possible">Possible opens</option><option value="all">All requests</option><option value="automated">Probable automated</option><option value="uncertain">Uncertain</option><option value="browser">Browser-like</option></select></label><label>Period<select value={days} onChange={e=>setDays(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option><option value="3650">All time</option></select></label></div>
    <div className="activity-summary"><div><span>Estimated sessions</span><strong>{groups.length}</strong><small>from {events.length} loaded requests{cursor ? ' · more available' : ''}</small></div><div><span>Probable automated</span><strong>{totals.automated || 0}</strong><small>requests in selected period</small></div><div><span>Uncertain</span><strong>{totals.uncertain || 0}</strong><small>requests in selected period</small></div></div>
    <div className="activity-section-heading"><div><h2><ChartBar size={20}/> Request timeline</h2><p>Expand a session to inspect the individual requests.</p></div><span>Newest first</span></div>
    {error && <p className="activity-error" role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Try again</button></p>}
    {loading && events.length===0 && <p className="activity-empty" role="status">Loading activity…</p>}
    {!loading && !error && groups.length===0 && <p className="activity-empty">No requests match these filters yet.</p>}
    <div className="activity-timeline">{groups.map(group=>{const event=group.events.at(-1);return <details className="activity-session" key={group.key}><summary><span className="activity-marker" aria-hidden="true"/><span className="activity-main"><strong>{group.slug}</strong><span>{date(group.last)} · {group.events.length} {group.events.length===1?'request':'requests'}</span></span><span className={`activity-badge ${group.classification}`}>{labels[group.classification]}</span><CaretDown size={16} className="activity-caret"/></summary><div className="activity-details"><p><Globe size={16}/> {[event.city,event.country,event.organization].filter(Boolean).join(' · ') || 'Location and network unavailable'}</p>{group.events.slice().reverse().map(item=><div className="activity-request" key={item.id}><strong>{date(item.occurred_at)} · {item.method} {item.status}</strong><dl><dt>IP</dt><dd>{item.ip||'Unknown'}</dd><dt>Location</dt><dd>{[item.city,item.country].filter(Boolean).join(', ')||'Unknown'}</dd><dt>Network</dt><dd>{[item.asn&&`AS${item.asn}`,item.organization].filter(Boolean).join(' · ')||'Unknown'}</dd><dt>Browser</dt><dd>{item.browser||'Unknown'}</dd><dt>Request</dt><dd>{item.request_kind || 'legacy'}</dd><dt>Range</dt><dd>{item.range_header||'None'}</dd><dt>User agent</dt><dd>{item.user_agent||'Not provided'}</dd><dt>Why</dt><dd>{item.reasons.join('; ')}</dd></dl></div>)}</div></details>})}</div>
    {cursor && <button className="activity-more" type="button" disabled={loading} onClick={loadMore}>{loading?'Loading…':'Load more requests'}</button>}
    <p className="activity-footnote">Sessions are estimates based on matching IP, user agent and timing. Cached opens may not reach this site.</p>
  </section></div></main>;
}
