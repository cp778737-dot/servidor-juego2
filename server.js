/* Servidor multijugador de "Quien me toco la pija"
   Uso:  npm install   y despues   npm start      (puerto = variable PORT, por defecto 8080)
   En el juego: CONFIG.mpServidorUrl = 'wss://TU-SERVIDOR'   (ws://IP:8080 si es en tu red) */
const http=require('http'), {WebSocketServer}=require('ws');
const PORT=process.env.PORT||8080;
const rooms=new Map();     // id -> {id,name,pass,priv,max,mode,started,ts,members:Set<ws>}
let nextId=1;
const server=http.createServer((req,res)=>{ res.writeHead(200,{'Content-Type':'text/plain'}); res.end('Multiplayer server OK - rooms: '+rooms.size); });
const wss=new WebSocketServer({server, maxPayload:4096});
const send=(ws,o)=>{ if(ws.readyState===1) ws.send(JSON.stringify(o)); };
const clean=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,n);
const pub=r=>({id:r.id,name:r.name,pass:!!r.pass,max:r.max,players:r.members.size,mode:r.mode,started:r.started});
function listFor(){ return [...rooms.values()].filter(r=>!r.priv).map(pub); }
function leave(ws){
  const r=ws.room; if(!r) return; ws.room=null; r.members.delete(ws);
  for(const m of r.members) send(m,{t:'peerLeft',id:ws.cid});
  if(!r.members.size) rooms.delete(r.id);
}
wss.on('connection',ws=>{
  ws.cid='p'+(nextId++); ws.room=null; ws.alive=true; ws.on('pong',()=>{ ws.alive=true; });
  ws.on('message',raw=>{
    let m; try{ m=JSON.parse(raw); }catch(e){ return; } if(!m||typeof m!=='object') return;
    switch(m.t){
      case 'list': send(ws,{t:'list',servers:listFor()}); break;
      case 'create': {
        if(ws.room) leave(ws);
        const name=clean(m.name,24); if(!name){ send(ws,{t:'err',msg:'Write a name for the server'}); break; }
        if([...rooms.values()].some(r=>r.name.toLowerCase()===name.toLowerCase())){ send(ws,{t:'err',msg:'That name is already taken'}); break; }
        const r={id:'s'+(nextId++).toString(36)+Math.floor(Math.random()*1e5).toString(36),name,pass:clean(m.pass,24),priv:!!m.priv,
          max:Math.min(10,Math.max(1,parseInt(m.max)||10)),mode:clean(m.mode,12)||'main',started:false,members:new Set()};
        rooms.set(r.id,r); r.members.add(ws); ws.room=r; ws.pname=clean(m.pname,12)||'Player';
        send(ws,{t:'joined',id:r.id,host:true,mode:r.mode,name:r.name}); break; }
      case 'join': {
        const r=rooms.get(String(m.id)); if(!r){ send(ws,{t:'err',msg:'Server not found'}); break; }
        if(r.started){ send(ws,{t:'err',msg:'The game already started'}); break; }
        if(r.members.size>=r.max){ send(ws,{t:'err',msg:'Server is full'}); break; }
        if(r.pass&&clean(m.pass,24)!==r.pass){ send(ws,{t:'err',msg:'Wrong password'}); break; }
        if(ws.room) leave(ws);
        r.members.add(ws); ws.room=r; ws.pname=clean(m.pname,12)||'Player';
        send(ws,{t:'joined',id:r.id,host:false,mode:r.mode,name:r.name}); break; }
      case 's': {        // posicion / estado del jugador -> los demas de su servidor
        const r=ws.room; if(!r) break;
        const o={t:'peer',id:ws.cid,name:clean(m.name,12)||ws.pname,x:+m.x||0,z:+m.z||0,yaw:+m.yaw||0,alive:!!m.alive,collected:parseInt(m.c)||0};
        for(const p of r.members) if(p!==ws) send(p,o); break; }
      case 'started': if(ws.room) ws.room.started=!!m.v; break;
      case 'win': { const r=ws.room; if(!r) break; r.started=false; for(const p of r.members) if(p!==ws) send(p,{t:'win',id:ws.cid}); break; }
      case 'leave': leave(ws); break;
    }
  });
  ws.on('close',()=>leave(ws)); ws.on('error',()=>{});
});
setInterval(()=>{ for(const ws of wss.clients){ if(!ws.alive){ ws.terminate(); continue; } ws.alive=false; try{ ws.ping(); }catch(e){} } },30000);
server.listen(PORT,()=>console.log('Multiplayer server on port '+PORT));
