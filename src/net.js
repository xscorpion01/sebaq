import { Peer } from 'peerjs';
const PREFIX='sebaq-eg-';
const LETTERS='ABCDEFGHJKLMNPQRSTUVWXYZ';
const code=()=>Array.from({length:5},()=>LETTERS[Math.random()*LETTERS.length|0]).join('');
const opts=()=>window.SEBAQ_PEER||{};          // override for tests / self-hosting

function open(id){
  return new Promise((res,rej)=>{
    const p=new Peer(id,opts()); const t=setTimeout(()=>{ p.destroy(); rej(new Error('timeout')); },12000);
    p.on('open',()=>{ clearTimeout(t); res(p); });
    p.on('error',e=>{ clearTimeout(t); rej(e); });
  });
}
// host relays; handlers: onData(msg, connId), onLeave(connId), onClose()
export async function hostRoom(h){
  const c=code(), peer=await open(PREFIX+c), conns=new Map();
  peer.on('connection',conn=>{
    conn.on('open',()=>{ if(conns.size>=7){ conn.close(); return; } conns.set(conn.peer,conn); });
    conn.on('data',d=>h.onData(d,conn.peer));
    const gone=()=>{ if(conns.delete(conn.peer)) h.onLeave(conn.peer); };
    conn.on('close',gone); conn.on('error',gone);
    conn.on('iceStateChanged',s=>{ if(s==='disconnected'||s==='failed'||s==='closed') gone(); });
  });
  peer.on('disconnected',()=>{ if(!peer.destroyed) peer.reconnect(); });
  return { host:true, code:c, id:peer.id,
    send(msg,except){ for(const [k,v] of conns) if(k!==except&&v.open) v.send(msg); },
    close(){ peer.destroy(); } };
}
export async function joinRoom(room,h){
  const peer=await open(undefined);
  return new Promise((res,rej)=>{
    const fail=e=>{ clearTimeout(t); peer.destroy(); rej(e); };
    const t=setTimeout(()=>fail(new Error('timeout')),12000);
    peer.on('error',fail);
    const conn=peer.connect(PREFIX+room.toUpperCase(),{reliable:true});
    conn.on('open',()=>{ clearTimeout(t); let closed=false;
      const bye=()=>{ if(!closed){ closed=true; h.onClose(); } };
      conn.on('data',d=>h.onData(d,conn.peer)); conn.on('close',bye); conn.on('error',bye);
      conn.on('iceStateChanged',s=>{ if(s==='failed'||s==='closed') bye(); });
      res({ host:false, code:room.toUpperCase(), id:peer.id, send(msg){ if(conn.open) conn.send(msg); }, close(){ closed=true; peer.destroy(); } });
    });
  });
}
