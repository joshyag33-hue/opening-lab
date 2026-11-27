import { Chess } from './pk/chess.js-1.4.0/package/dist/esm/chess.js';
import { spawn } from 'child_process';
import fs from 'fs';
const src = fs.readFileSync('library.js','utf8') + '\nexport default LIBRARY;';
fs.writeFileSync('/tmp/lib.mjs', src);
const LIBRARY = (await import('/tmp/lib.mjs')).default;
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function parse(pgn){ // returns nodes {fen,san,parentFen,note}
  const toks=[]; let i=0; const t=pgn;
  while(i<t.length){const c=t[i]; if(/\s/.test(c)){i++;continue} if(c==='{'){const j=t.indexOf('}',i); toks.push({t:'c',v:t.slice(i+1,j)}); i=j+1; continue} if(c==='('||c===')'){toks.push({t:c});i++;continue} let j=i; while(j<t.length&&!/[\s(){}]/.test(t[j]))j++; toks.push({t:'w',v:t.slice(i,j)}); i=j;}
  let cur=START, prev=null; const st=[]; const out=[]; let errs=[];
  for(const k of toks){ if(k.t==='c')continue; if(k.t==='('){st.push([cur,prev]);cur=prev;continue} if(k.t===')'){[cur,prev]=st.pop();continue}
    let w=k.v.replace(/^\d+\.+/,''); if(!w||/^(1-0|0-1|\*)$/.test(w))continue;
    if(!cur) continue; const c=new Chess(cur); let m; try{m=c.move(w)}catch(e){errs.push(w+' @ '+cur); cur=null; continue}
    out.push({before:cur, after:c.fen(), san:m.san, color:m.color}); prev=cur; cur=c.fen(); }
  return {out, errs};
}
const sf = spawn('node',['stockfish-18-lite-single.js']); let buf=''; let waiter=null; let lastInfo=null;
sf.stdout.on('data',d=>{buf+=d; let k; while((k=buf.indexOf('\n'))>=0){const line=buf.slice(0,k).trim(); buf=buf.slice(k+1); if(line.startsWith('info depth')&&line.includes(' pv ')&&line.includes('multipv 1')) lastInfo=line; if((line==='uciok'||line.startsWith('bestmove'))&&waiter){const w=waiter;waiter=null;w(line);} }});
const send=(c,wait)=>new Promise(r=>{ if(wait) waiter=r; sf.stdin.write(c+'\n'); if(!wait) r(); });
await send('uci',true);
const cache=new Map();
async function ev(fen){ if(cache.has(fen)) return cache.get(fen); const c=new Chess(fen); if(c.isGameOver()) return {cp: c.isCheckmate()? (c.turn()==='w'?-10000:10000):0};
  await send('position fen '+fen); lastInfo=null; const bm=await send('go depth 18',true); const m=lastInfo.match(/score (cp|mate) (-?\d+)/); let v= m[1]==='cp'? +m[2] : (+m[2]>0? 10000-+m[2]: -10000-+m[2]); if(fen.split(' ')[1]==='b') v=-v;
  const r={cp:v,best:bm.split(' ')[1]}; cache.set(fen,r); return r; }
const wp=cp=>50+50*(2/(1+Math.exp(-0.00368208*Math.max(-2000,Math.min(2000,cp))))-1);
for(const f of LIBRARY){
  const {out,errs}=parse(f.pgn); console.log('==',f.name,'moves',out.length,'errors',errs);
  const st=parse(f.start); 
  for(const n of out){ if(n.color!==f.color) continue; const b=await ev(n.before), a=await ev(n.after); const s=f.color==='w'?1:-1; const drop=wp(s*b.cp)-wp(s*a.cp);
    if(drop>=6) { const c=new Chess(n.before); let bs=b.best; try{bs=c.move({from:b.best.slice(0,2),to:b.best.slice(2,4),promotion:b.best[4]}).san}catch(e){} console.log(`  ${n.san} drop ${drop.toFixed(1)} (${b.cp}->${a.cp}) best ${bs} | ${n.before}`); }
  }
  // final positions eval sample
}
sf.stdin.write('quit\n');
