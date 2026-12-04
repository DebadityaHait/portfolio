import assert from 'node:assert/strict';
import { recentMusic } from '../worker/spotify.js';

const request = new Request('https://example.com/api/music/recent');
const ctx = { waitUntil: promise => promise.catch(() => {}) };
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const objects = new Map();
const env = { SPOTIFY_CLIENT_ID: 'client', SPOTIFY_CLIENT_SECRET: 'secret', SPOTIFY_REFRESH_TOKEN: 'refresh', RESUMES: {
  get: async key => objects.has(key) ? { text: async () => objects.get(key) } : null,
  put: async (key, value) => objects.set(key, value),
} };
const item = { name: 'Track', artists: [{ name: 'Artist' }], album: { name: 'Album', images: [{ url: 'https://i.scdn.co/image/123' }] }, external_urls: { spotify: 'https://open.spotify.com/track/123' } };
let playing = true, fail = false, tokenRequests = 0;
globalThis.fetch = async (url, options) => {
  if (String(url).includes('accounts.spotify.com')) { tokenRequests++; assert.equal(options.body.get('refresh_token'), 'refresh'); return Response.json({ access_token: 'token', refresh_token: 'rotated', expires_in: 3600 }); }
  if (fail) return new Response('', { status: 503 });
  if (String(url).includes('currently-playing')) return playing ? Response.json({ is_playing: true, item }) : new Response(null, { status: 204 });
  return Response.json({ items: [{ track: item, played_at: '2026-01-01T00:00:00Z' }] });
};
assert.equal((await recentMusic(request, {}, ctx)).status, 503);
let result = await (await recentMusic(request, env, ctx)).json();
assert.equal(result.current.nowPlaying, true); assert.equal(result.current.image, 'https://i.scdn.co/image/123');
assert.equal(result.recent.length, 0); assert.equal([...objects.values()][0], 'rotated');
playing = false; result = await (await recentMusic(request, env, ctx)).json();
assert.equal(result.current.nowPlaying, false); assert.equal(result.current.playedAt, '2026-01-01T00:00:00Z'); assert.equal(tokenRequests, 1);
fail = true; assert.equal((await recentMusic(request, env, ctx)).status, 502);
console.log('Spotify current, recent, artwork, token rotation, missing credentials and upstream failure passed.');
