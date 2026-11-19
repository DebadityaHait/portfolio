const text = (value, max = 256) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) || null : null;
const automated = /proofpoint|urldefense|safelinks|safelink|mimecast|barracuda|messagelabs|symantec|trendmicro|cisco.?talos|urlscan|virustotal|googleimageproxy|facebookexternalhit|linkedinbot|slackbot|discordbot|twitterbot|telegrambot|crawler|spider|bot\b|headlesschrome|wget|curl\//i;
const browserPattern = /edg\/[\d.]+|opr\/[\d.]+|firefox\/[\d.]+|crios\/[\d.]+|chrome\/[\d.]+|version\/[\d.]+.*safari/i;
const networkPattern = /proofpoint|mimecast|barracuda|messagelabs|zscaler|netskope|security/i;
export function classify(request) {
  const ua = request.headers.get('user-agent') || '', cf = request.cf || {}, reasons = [];
  const verified = cf.botManagement?.verifiedBot === true;
  if (verified) reasons.push('Cloudflare verified bot');
  if (automated.test(ua)) reasons.push('Known automation or scanner user agent');
  const botScore = cf.botManagement?.score;
  if (Number.isFinite(botScore) && botScore > 0 && botScore < 30) reasons.push('Cloudflare reports likely automation');
  if (verified || automated.test(ua) || (Number.isFinite(botScore) && botScore > 0 && botScore < 30)) return { classification: 'automated', reasons };
  if (!ua) reasons.push('User agent missing');
  if (request.method === 'HEAD') reasons.push('HEAD request may be a preview or availability check');
  if (networkPattern.test(cf.asOrganization || '')) reasons.push('Security or proxy network; a person may also use this network');
  if (!browserPattern.test(ua)) reasons.push('No recognizable browser user agent');
  if (reasons.length) return { classification: 'uncertain', reasons };
  return { classification: 'browser', reasons: ['Recognizable browser user agent; identity is unverified'] };
}
function browser(ua) {
  const m = ua.match(/(Edg|OPR|Firefox|CriOS|Chrome|Version)\/([\d.]+)/i);
  if (!m) return null;
  return `${({Edg:'Edge',OPR:'Opera',CriOS:'Chrome iOS',Version:'Safari'})[m[1]] || m[1]} ${m[2]}`;
}
export function recordResumeRequest(request, env, ctx, slug, status, kind = 'legacy') {
  if (!env.DB || !ctx?.waitUntil) return;
  const cf = request.cf || {}, ua = text(request.headers.get('user-agent'), 512), { classification, reasons } = classify(request);
  const values = [Date.now(), slug, text(request.headers.get('cf-connecting-ip'), 64), request.method, status, text(request.headers.get('range'), 256), ua, text(cf.country, 8), text(cf.city, 128), Number.isInteger(cf.asn) ? cf.asn : null, text(cf.asOrganization, 256), browser(ua || ''), classification, JSON.stringify(reasons), kind];
  ctx.waitUntil(Promise.resolve().then(() => env.DB.prepare('INSERT INTO resume_request_events (occurred_at,slug,ip,method,status,range_header,user_agent,country,city,asn,organization,browser,classification,reasons,request_kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...values).run()).catch(() => {}));
}
export async function activityApi(request, env) {
  if (request.method !== 'GET') return Response.json({error:'Method not allowed.'},{status:405,headers:{'Cache-Control':'no-store'}});
  try {
    const url = new URL(request.url), slug = (url.searchParams.get('slug') || '').slice(0,60), category = url.searchParams.get('classification') || 'all';
    const days = Math.min(3650, Math.max(1, Number.parseInt(url.searchParams.get('days') || '30', 10) || 30));
    const before = Number.parseInt(url.searchParams.get('before') || '', 10) || Date.now() + 1;
    const beforeId = Number.parseInt(url.searchParams.get('beforeId') || '', 10) || Number.MAX_SAFE_INTEGER;
    if (!['all','possible','automated','uncertain','browser'].includes(category)) return Response.json({error:'Invalid filter.'},{status:400});
    const cond = ['occurred_at >= ?', '(occurred_at < ? OR (occurred_at = ? AND id < ?))'], args = [Date.now()-days*86400000, before, before, beforeId];
    if (slug) { cond.push('slug LIKE ? ESCAPE \'\\\''); args.push(`%${slug.replace(/[\\%_]/g, '\\$&')}%`); }
    const totalsWhere = cond.slice(0, 1); const totalsArgs = args.slice(0, 1);
    if (slug) { totalsWhere.push(cond.at(-1)); totalsArgs.push(args.at(-1)); }
    const totalsResult = await env.DB.prepare(`SELECT classification, count(*) AS count FROM resume_request_events WHERE ${totalsWhere.join(' AND ')} GROUP BY classification`).bind(...totalsArgs).all();
    const totals = Object.fromEntries(totalsResult.results.map(row => [row.classification, row.count]));
    if (category === 'possible') cond.push("classification = 'browser' AND method = 'GET' AND status IN (200,206,304)");
    else if (category !== 'all') { cond.push('classification = ?'); args.push(category); }
    const where = cond.join(' AND ');
    const result = await env.DB.prepare(`SELECT * FROM resume_request_events WHERE ${where} ORDER BY occurred_at DESC, id DESC LIMIT 501`).bind(...args).all();
    const rows = result.results; const more = rows.length > 500; if (more) rows.pop();
    // Include rows sharing a timestamp in the next page rather than silently dropping them.
    const nextBefore = more ? rows.at(-1)?.occurred_at : null;
    const nextBeforeId = more ? rows.at(-1)?.id : null;
    const events = rows.map(row => ({...row, reasons: JSON.parse(row.reasons)}));
    return Response.json({events, more, nextBefore, nextBeforeId, totals}, {headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  } catch { return Response.json({error:'Activity is unavailable. Check that the database migration has been applied.'},{status:503,headers:{'Cache-Control':'no-store'}}); }
}
