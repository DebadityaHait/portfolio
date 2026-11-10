function parseRange(value, size) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null; // Ignore malformed or multi-range requests.
  let start, end;
  if (!match[1]) { const suffix = Number(match[2]); if (!Number.isSafeInteger(suffix) || suffix <= 0 || !size) return false; start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1; if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return false; end = Math.min(end, size - 1); }
  return {start, end};
}
export async function serveResume(request, env, { role, standard, filename, unlisted, fallback }) {
  const key = standard ? role : `custom/${role}`;
  const metadata = await env.RESUMES?.head(key);
  if (!metadata) {
    if (!fallback) return new Response(role === 'general' ? 'General resume not yet available' : 'Resume not found', { status:404, headers:{'Cache-Control':'no-store'} });
    const url = new URL(request.url); url.pathname = `/resume-files/${fallback}`;
    const result = await env.ASSETS.fetch(new Request(url, request));
    if (![200,206,304,416].includes(result.status) || (![304,416].includes(result.status) && !result.headers.get('Content-Type')?.toLowerCase().startsWith('application/pdf'))) return new Response('Resume unavailable', {status:404,headers:{'Cache-Control':'no-store'}});
    const headers = new Headers(result.headers); headers.set('Content-Disposition', `inline; filename="${filename}"`); headers.set('X-Content-Type-Options','nosniff');
    if (unlisted) {headers.set('Cache-Control','private, no-store');headers.set('X-Robots-Tag','noindex, nofollow');}
    headers.set('Accept-Ranges','bytes');
    // Workers Assets can ignore Range in production even when the local runtime handles it.
    // The bundled fallback PDFs are small; slice a full response if the binding returned 200.
    if (result.status === 200 && request.method === 'GET' && request.headers.has('range')) {
      const ifRange = request.headers.get('if-range'), etag = headers.get('ETag'), lastModified = headers.get('Last-Modified');
      const matches = !ifRange || (etag && !ifRange.startsWith('W/') && ifRange === etag) || (lastModified && Number.isFinite(Date.parse(ifRange)) && Date.parse(lastModified) <= Date.parse(ifRange));
      if (matches) {
        const bytes = await result.arrayBuffer(), range = parseRange(request.headers.get('range'), bytes.byteLength);
        if (range === false) { headers.set('Content-Range', `bytes */${bytes.byteLength}`); headers.delete('Content-Length'); return new Response(null,{status:416,headers}); }
        if (range) { headers.set('Content-Range', `bytes ${range.start}-${range.end}/${bytes.byteLength}`); headers.set('Content-Length',String(range.end-range.start+1)); return new Response(bytes.slice(range.start,range.end+1),{status:206,headers}); }
        return new Response(bytes,{status:200,headers});
      }
    }
    return new Response(request.method === 'HEAD' ? null : result.body,{status:result.status,statusText:result.statusText,headers});
  }
  const headers = new Headers({'Content-Type':'application/pdf','Content-Disposition':`inline; filename="${filename}"`,'Cache-Control':unlisted?'private, no-store':'public, max-age=0, must-revalidate','ETag':metadata.httpEtag,'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'});
  if (unlisted) headers.set('X-Robots-Tag','noindex, nofollow');
  const lastModified = metadata.uploaded ? new Date(metadata.uploaded).toUTCString() : null;
  if (lastModified) headers.set('Last-Modified', lastModified);
  const match = request.headers.get('if-match');
  if (match && !match.split(',').some(tag => tag.trim() === '*' || tag.trim() === metadata.httpEtag)) return new Response(null,{status:412,headers});
  const unmodified = request.headers.get('if-unmodified-since');
  if (!match && unmodified && lastModified && Date.parse(lastModified) > Date.parse(unmodified)) return new Response(null,{status:412,headers});
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch && ifNoneMatch.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//,'') === metadata.httpEtag)) return new Response(null,{status:304,headers});
  const modified = request.headers.get('if-modified-since');
  if (!ifNoneMatch && modified && lastModified && Date.parse(lastModified) <= Date.parse(modified)) return new Response(null,{status:304,headers});
  let range = request.method === 'GET' ? parseRange(request.headers.get('range'),metadata.size) : null;
  const ifRange = request.headers.get('if-range');
  if (ifRange && ifRange !== metadata.httpEtag && !(lastModified && Number.isFinite(Date.parse(ifRange)) && Date.parse(lastModified) <= Date.parse(ifRange))) range = null;
  if (range === false) {headers.set('Content-Range',`bytes */${metadata.size}`);return new Response(null,{status:416,headers});}
  const length = range ? range.end - range.start + 1 : metadata.size;
  headers.set('Content-Length',String(length));
  if (range) headers.set('Content-Range',`bytes ${range.start}-${range.end}/${metadata.size}`);
  if (request.method === 'HEAD') return new Response(null,{status:200,headers});
  // Fetch against the same version used to construct range and entity headers.
  const object = await env.RESUMES.get(key,{onlyIf:{etagMatches:metadata.etag},...(range?{range:{offset:range.start,length}}:{})});
  if (!object?.body) return new Response('Resume changed. Please retry.',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(object.body,{status:range?206:200,headers});
}
