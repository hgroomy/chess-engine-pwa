import assert from 'node:assert/strict';
import worker from '../worker.js';

const originalFetch=globalThis.fetch;
let captured=null;
globalThis.fetch=async (url, options={})=>{
  captured={url:String(url),options};
  if(String(url).endsWith('/health')) return new Response(JSON.stringify({ok:true,service:'chess-engine'}),{status:200,headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({bestMove:'e2e4',lines:[{uci:['e2e4'],score:25}],engineVersion:'5.0-render'}),{status:200,headers:{'Content-Type':'application/json'}});
};

const env={ENGINE_API_KEY:'server-secret',RENDER_ENGINE_URL:'https://chess-engine-pqfb.onrender.com',ASSETS:{fetch:async()=>new Response('static')} };
try {
  const health=await worker.fetch(new Request('https://pwa.example/api/health'),env);
  assert.equal(health.status,200);
  assert.equal((await health.json()).upstream.ok,true);

  const analyze=await worker.fetch(new Request('https://pwa.example/api/analyze',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.55'},body:JSON.stringify({fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',level:3})}),env);
  assert.equal(analyze.status,200);
  assert.equal((await analyze.json()).bestMove,'e2e4');
  assert.equal(captured.options.headers.Authorization,'Bearer server-secret');
  assert.equal(captured.url,'https://chess-engine-pqfb.onrender.com/analyze');

  const wrongMethod=await worker.fetch(new Request('https://pwa.example/api/analyze',{method:'GET'}),env);
  assert.equal(wrongMethod.status,405);
  const asset=await worker.fetch(new Request('https://pwa.example/'),env);
  assert.equal(await asset.text(),'static');
  console.log('Worker proxy tests passed: health, API key forwarding, POST proxy, method guard, static asset fallback.');
} finally { globalThis.fetch=originalFetch; }
