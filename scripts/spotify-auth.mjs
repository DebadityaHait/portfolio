import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
const vars=readFileSync('.dev.vars','utf8');
const get=name=>vars.match(new RegExp(`^${name}=(.*)$`,'m'))?.[1]?.trim();
const client=get('SPOTIFY_CLIENT_ID'), secret=get('SPOTIFY_CLIENT_SECRET');
const redirect='http://127.0.0.1:43891/callback', state=randomBytes(32).toString('hex');
const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,redirect);
  if(u.pathname!=='/callback'){res.writeHead(404).end();return}
  if(u.searchParams.get('state')!==state||!u.searchParams.get('code')){res.writeHead(400).end('Authorization was not completed.');console.log('Authorization declined or invalid state.');server.close();return}
  try {
    const response=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${client}:${secret}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code:u.searchParams.get('code'),redirect_uri:redirect})});
    const data=await response.json();if(!response.ok||!data.refresh_token)throw new Error(data.error||'token exchange failed');
    writeFileSync('.dev.vars',readFileSync('.dev.vars','utf8').replace(/^SPOTIFY_REFRESH_TOKEN=.*\r?\n?/gm,'')+`\nSPOTIFY_REFRESH_TOKEN=${data.refresh_token}\n`);
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end('Spotify connected. You can close this window.');console.log('Spotify authorization completed.');
  } catch(e){res.writeHead(500).end('Spotify authorization failed. You can close this window.');console.log('Spotify authorization failed:',e.message)}
  server.close();
});
server.listen(43891,'127.0.0.1',()=>{
  const u=new URL('https://accounts.spotify.com/authorize');u.search=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:redirect,state,scope:'user-read-currently-playing user-read-recently-played'});
  execFile('rundll32.exe',['url.dll,FileProtocolHandler',u.href]);console.log('Spotify authorization page opened.');
});
