import { initialState, cloneState, legalMoves, makeMove, moveFromUci, toFEN, gameStatus, isInCheck, indexToAlgebraic, snapshot } from './chess-core.js';

const $ = (id) => document.getElementById(id);
const glyphs = { K:'♔', Q:'♕', R:'♖', B:'♗', N:'♘', P:'♙', k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' };
let game = initialState();
let playerColor = 'w';
let flipped = false;
let selected = null;
let selectedMoves = [];
let lastMove = null;
let snapshots = [];
let engineBusy = false;
let gameOver = false;
let deferredInstall = null;
let toastTimer = null;

function showToast(message) {
  const node=$('toast'); node.textContent=message; node.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>node.classList.remove('show'),2900);
}
function setServer(status, label) {
  const el=$('serverBadge'); el.className=`status-pill ${status}`; el.querySelector('span').textContent=label;
}
function coordsFromUci(uci) { return uci ? {from:uci.slice(0,2),to:uci.slice(2,4)} : null; }
function renderBoard() {
  const board=$('board'); board.innerHTML='';
  const moves=selected===null?[]:selectedMoves;
  const checkedKing=game.board.indexOf(game.turn==='w'?'K':'k');
  for(let visual=0;visual<64;visual++) {
    const i=flipped?63-visual:visual;
    const y=Math.floor(i/8), x=i%8;
    const sq=document.createElement('button'); sq.type='button'; sq.className=`square ${((y+x)%2===0)?'light':'dark'}`;
    sq.setAttribute('role','gridcell'); sq.setAttribute('aria-label',`${indexToAlgebraic(i)} ${game.board[i]?'기물 있음':'빈 칸'}`);
    const p=game.board[i];
    if(lastMove && (i===lastMove.from || i===lastMove.to)) sq.classList.add('last-move');
    if(i===selected) sq.classList.add('selected');
    if(i===checkedKing && isInCheck(game,game.turn)) sq.classList.add('check');
    const targetMove=moves.find(m=>m.to===i);
    if(targetMove) sq.classList.add(p?'capture':'legal');
    if(p) { const piece=document.createElement('span'); piece.className=`piece ${p===p.toUpperCase()?'white':'black'}`; piece.textContent=glyphs[p]; sq.append(piece); }
    if((flipped?y===0:y===7)) { const c=document.createElement('span'); c.className='coord'; c.textContent=flipped?'abcdefgh'[7-x]:'abcdefgh'[x]; sq.append(c); }
    sq.addEventListener('click',()=>onSquareClick(i));
    board.append(sq);
  }
  $('playerSub').textContent=(playerColor==='w'?'백':'흑')+' · 사용자';
  $('engineSub').textContent='Render 서버 엔진 · '+(playerColor==='w'?'흑':'백');
  $('thinkingDot').hidden=!engineBusy;
  $('turnIndicator').textContent=engineBusy?'엔진 분석 중':(game.turn===playerColor?'내 차례':'엔진 차례');
  $('turnIndicator').style.color=engineBusy?'#e4c58b':(game.turn===playerColor?'#b5e3ce':'#97a7c2');
}
function renderMoves() {
  const node=$('moveList'); node.innerHTML='';
  $('moveCount').textContent=`${game.log.length} PLY`;
  if(!game.log.length) { const p=document.createElement('p'); p.className='empty-moves'; p.textContent='첫 수를 기다리는 중'; node.append(p); return; }
  for(let i=0;i<game.log.length;i+=2) {
    const row=document.createElement('div'); row.className='move-row';
    const num=document.createElement('span'); num.textContent=String(Math.floor(i/2)+1)+'.';
    const white=document.createElement('b'); white.textContent=game.log[i]?.move||'';
    const black=document.createElement('b'); black.textContent=game.log[i+1]?.move||'';
    row.append(num,white,black); node.append(row);
  }
  node.scrollTop=node.scrollHeight;
}
function setStatus(extra='') {
  const status=gameStatus(game); gameOver=status.over;
  $('gameStatus').textContent=extra || status.text;
  $('undoBtn').disabled=snapshots.length===0 || engineBusy;
  $('hintBtn').disabled=engineBusy || gameOver;
  $('analyzeBtn').disabled=engineBusy;
  $('analyzeBtn').textContent=(!gameOver && game.turn!==playerColor)?'엔진 수 다시 요청':'현재 포지션 분석';
  $('newGameBtn').disabled=engineBusy;
}
function draw() { renderBoard(); renderMoves(); setStatus(); }
function clearAnalysis() {
  $('analysisState').hidden=false; $('analysisResult').hidden=true;
  $('analysisState').innerHTML='아직 분석 결과가 없습니다.<br><span>내 차례에 힌트를 요청하거나 엔진의 수를 기다리세요.</span>';
}
function resetAnalysisPending(label='Render 서버에 분석 요청 중…') {
  $('analysisState').hidden=false; $('analysisResult').hidden=true; $('analysisState').textContent=label;
}
function updateAnalysis(data) {
  $('analysisState').hidden=true; $('analysisResult').hidden=false;
  $('bestMove').textContent=data.bestMove || '—';
  const top=data.lines?.[0];
  let score='—';
  if(top?.mate!==null && top?.mate!==undefined) score=`#${top.mate}`;
  else if(Number.isFinite(top?.score)) score=(top.score>=0?'+':'')+(top.score/100).toFixed(2);
  $('bestScore').textContent=score;
  $('analysisMeta').textContent=`${data.engineVersion||'ChessCore'} · ${data.elapsedMs??'?'}ms · ${(data.nodes||0).toLocaleString()} nodes · ${(data.nps||0).toLocaleString()} NPS`;
  const list=$('pvList'); list.innerHTML='';
  (data.lines||[]).slice(0,3).forEach((line,index)=>{
    const row=document.createElement('div'); row.className='pv-row';
    const n=document.createElement('span'); n.textContent=`${index+1}.`;
    const seq=document.createElement('strong');
    const pv=Array.isArray(line.uci)?line.uci.slice(0,5).join(' '):(typeof line.uci==='string'?line.uci:'');
    seq.textContent=pv||data.bestMove||'—';
    const evalNode=document.createElement('em');
    evalNode.textContent=line.mate!==null&&line.mate!==undefined?`#${line.mate}`:(Number.isFinite(line.score)?((line.score>=0?'+':'')+(line.score/100).toFixed(2)):'');
    row.append(n,seq,evalNode); list.append(row);
  });
}
function saveAndMove(move) {
  snapshots.push(snapshot(game));
  const actual=makeMove(game,move);
  lastMove={from:actual.from,to:actual.to}; selected=null; selectedMoves=[];
  draw();
}
function onSquareClick(i) {
  if(engineBusy || gameOver || game.turn!==playerColor) return;
  const p=game.board[i];
  if(selected!==null) {
    const choices=selectedMoves.filter(m=>m.to===i);
    if(choices.length) {
      let chosen=choices.find(m=>m.promotion==='q')||choices[0];
      saveAndMove(chosen);
      clearAnalysis();
      const status=gameStatus(game);
      if(status.over) { setStatus(status.text); return; }
      setStatus('엔진이 수를 계산하고 있습니다…');
      computerMove();
      return;
    }
    if(i===selected) { selected=null; selectedMoves=[]; renderBoard(); return; }
  }
  if(p && (p===p.toUpperCase()?'w':'b')===playerColor && game.turn===playerColor) {
    selected=i; selectedMoves=legalMoves(game,i); renderBoard(); return;
  }
  selected=null; selectedMoves=[]; renderBoard();
}
async function requestAnalysis(playMove=false) {
  if(engineBusy) return null;
  engineBusy=true; selected=null; selectedMoves=[]; renderBoard(); setStatus('Render 서버에서 분석 중…'); resetAnalysisPending('Render 서버가 깨어나거나 포지션을 분석하는 중입니다.');
  $('analyzeBtn').disabled=true; $('hintBtn').disabled=true; $('undoBtn').disabled=true;
  try {
    const response=await fetch('/api/analyze',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({fen:toFEN(game),level:Number($('levelSelect').value),timeMs:Number($('timeSelect').value),multiPV:3,useBook:$('bookToggle').checked,allowBook:true}),
      signal:AbortSignal.timeout(75_000),
    });
    const data=await response.json().catch(()=>({error:'서버 응답을 읽을 수 없습니다.'}));
    if(!response.ok) throw new Error(data.error||`분석 요청 실패 (${response.status})`);
    updateAnalysis(data);
    setServer('ok','엔진 서버 정상');
    if(playMove && data.bestMove) {
      const move=moveFromUci(data.bestMove,legalMoves(game));
      if(!move) throw new Error(`엔진이 반환한 수(${data.bestMove})를 현재 포지션에서 찾지 못했습니다.`);
      saveAndMove(move);
      const st=gameStatus(game);
      if(st.over) { setStatus(st.text); showToast(st.text); }
      else setStatus(st.text);
    } else setStatus(gameStatus(game).text);
    return data;
  } catch(error) {
    const msg=error?.name==='TimeoutError'?'Render 응답 시간이 초과됐습니다. 무료 서버가 절전에서 깨어나는 중이면 다시 시도해 주세요.':(error?.message||'분석에 실패했습니다.');
    $('analysisState').hidden=false; $('analysisResult').hidden=true; $('analysisState').textContent=msg;
    setStatus(msg); showToast(msg); return null;
  } finally {
    engineBusy=false; renderBoard(); setStatus();
  }
}
async function computerMove() {
  if(gameOver || game.turn===playerColor) return;
  await requestAnalysis(true);
}
function startNewGame() {
  game=initialState(); playerColor=$('sideSelect').value; flipped=playerColor==='b';
  selected=null; selectedMoves=[]; lastMove=null; snapshots=[]; gameOver=false;
  clearAnalysis(); draw();
  if(playerColor==='b') { setStatus('엔진이 백의 첫 수를 계산하고 있습니다…'); computerMove(); }
  else showToast('새 대국을 시작합니다. 백부터 두세요.');
}
function undoMove() {
  if(engineBusy || !snapshots.length) return;
  // In a human-vs-engine match, undo a complete pair when possible.
  const undoCount=Math.min(2,snapshots.length);
  for(let i=0;i<undoCount;i++) game=snapshots.pop();
  lastMove=game.log.length ? coordsFromUci(game.log[game.log.length-1].move) : null;
  if(lastMove) { lastMove.from=(indexFromAlgebraic(lastMove.from)); lastMove.to=indexFromAlgebraic(lastMove.to); }
  selected=null; selectedMoves=[]; gameOver=false; clearAnalysis(); draw();
}
function indexFromAlgebraic(s) { return (8-Number(s[1]))*8+'abcdefgh'.indexOf(s[0]); }

$('newGameBtn').addEventListener('click',startNewGame);
$('undoBtn').addEventListener('click',undoMove);
$('flipBtn').addEventListener('click',()=>{flipped=!flipped;renderBoard();});
$('hintBtn').addEventListener('click',()=>requestAnalysis(false));
$('analyzeBtn').addEventListener('click',()=>requestAnalysis(!gameOver && game.turn!==playerColor));
$('sideSelect').addEventListener('change',startNewGame);

async function checkServer() {
  setServer('pending','서버 연결 확인 중');
  try {
    const response=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(70_000)});
    const data=await response.json();
    if(response.ok && data.upstream?.ok) setServer('ok','엔진 서버 정상');
    else setServer('bad','서버 점검 필요');
  } catch { setServer('bad','서버 연결 대기'); }
}

window.addEventListener('beforeinstallprompt',(event)=>{
  event.preventDefault(); deferredInstall=event; $('installBtn').hidden=false;
});
$('installBtn').addEventListener('click',async()=>{
  if(!deferredInstall) { showToast('Safari에서는 공유 메뉴의 홈 화면에 추가를 사용하세요.'); return; }
  deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall=null; $('installBtn').hidden=true;
});
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

clearAnalysis(); draw(); checkServer();
