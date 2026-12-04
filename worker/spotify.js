const PROFILE = 'https://open.spotify.com/';
const unavailable = status => Response.json({ available: false, profile: PROFILE }, { status, headers: { 'Cache-Control': 'no-store' } });
let tokenPromise;
let tokenCache;

function safeUrl(value, host) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === host ? url.href : null; } catch { return null; }
}

function track(item, playedAt = null, nowPlaying = false) {
  const url = safeUrl(item?.external_urls?.spotify, 'open.spotify.com');
  if (!url || !item?.name) return null;
  const image = item.album?.images?.map(i => safeUrl(i.url, 'i.scdn.co')).find(Boolean) || null;
  return { name: item.name, artist: (item.artists || []).map(a => a.name).filter(Boolean).join(', ') || 'Unknown artist', album: item.album?.name || '', url, image, nowPlaying, playedAt };
}

async function accessToken(env) {
  if (tokenCache && tokenCache.client === env.SPOTIFY_CLIENT_ID && tokenCache.refresh === env.SPOTIFY_REFRESH_TOKEN && tokenCache.expires > Date.now()) return tokenCache.value;
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SPOTIFY_REFRESH_TOKEN));
    const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    const key = `private/spotify/refresh-${id}`;
    const saved = await env.RESUMES?.get(key);
    const refresh = saved ? await saved.text() : env.SPOTIFY_REFRESH_TOKEN;
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }), signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Spotify token refresh failed');
    const data = await response.json();
    if (!data.access_token) throw new Error('Spotify token missing');
    if (data.refresh_token && data.refresh_token !== refresh) {
      if (!env.RESUMES) throw new Error('Token storage unavailable');
      await env.RESUMES.put(key, data.refresh_token);
    }
    tokenCache = { client: env.SPOTIFY_CLIENT_ID, refresh: env.SPOTIFY_REFRESH_TOKEN, value: data.access_token, expires: Date.now() + Math.max(0, (data.expires_in || 3600) - 60) * 1000 };
    return data.access_token;
  })();
  try { return await tokenPromise; } finally { tokenPromise = null; }
}

export async function recentMusic(request, env, ctx) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN) return unavailable(503);
  const cache = caches.default, key = new Request(new URL('/__music_cache/spotify-v1', request.url));
  const cached = await cache.match(key).catch(() => null);
  if (cached) return cached;
  try {
    const token = await accessToken(env);
    const get = path => fetch(`https://api.spotify.com/v1/me/player/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    const [currentResponse, recentResponse] = await Promise.all([get('currently-playing'), get('recently-played?limit=5')]);
    if ((!currentResponse.ok && currentResponse.status !== 204) || !recentResponse.ok) throw new Error('Spotify unavailable');
    const currentData = currentResponse.status === 204 ? null : await currentResponse.json();
    const recentData = await recentResponse.json();
    const playing = currentData?.is_playing ? track(currentData.item, null, true) : null;
    const history = (recentData.items || []).map(item => track(item.track, item.played_at)).filter(Boolean);
    const current = playing || history.shift() || null;
    const recent = history.filter(item => !playing || item.url !== playing.url).slice(0, 3);
    const result = Response.json({ available: true, profile: PROFILE, current, recent }, { headers: { 'Cache-Control': 'public, max-age=30', 'X-Content-Type-Options': 'nosniff' } });
    ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}));
    return result;
  } catch { return unavailable(502); }
}
