// Temporary read-only probe. No phone numbers, IDs, URLs, credentials or audio are logged.
const token=process.env.ZENVIA_VOICE_ACCESS_TOKEN;
const host='https://voice-api.zenvia.com';
const allowed=new Set(['voice-api.zenvia.com','voice-app.zenvia.com','api.evoline.com.br']);
const safe=u=>u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&allowed.has(u.hostname);
const api=async p=>fetch(host+p,{headers:{'Access-Token':token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
const inspect=async(raw)=>{
 let u;try{u=new URL(raw);}catch{return {state:'invalid_url'};}
 if(!safe(u))return {state:'unapproved_host'};
 const hostType=u.hostname;
 const r=await fetch(u,{headers:{Accept:'audio/*',Range:'bytes=0-63'},redirect:'manual',signal:AbortSignal.timeout(12000)});
 const type=(r.headers.get('content-type')||'').split(';')[0].slice(0,80);
 let redirectHost=null;
 if(r.status>=300&&r.status<400){try{const next=new URL(r.headers.get('location'),u);redirectHost=safe(next)?next.hostname:'other';}catch{}}
 let magic='none';
 if(r.ok&&r.body){const reader=r.body.getReader();try{const x=await reader.read(),b=Buffer.from(x.value||[]);if(b.subarray(0,3).toString()==='ID3'||(b[0]===255&&(b[1]&224)===224))magic='mp3';else if(b.subarray(0,4).toString()==='RIFF')magic='wav';else if(b.subarray(0,4).toString()==='OggS')magic='ogg';else if(b.subarray(4,8).toString()==='ftyp')magic='mp4';else if(/^\s*<!doctype|^\s*<html/i.test(b.subarray(0,40).toString()))magic='html';else if(b.length)magic='other';}finally{await reader.cancel().catch(()=>{});}}
 return {host:hostType,status:r.status,type,magic,redirectHost};
};
if(!token){console.log('AUDIO_PROBE token_not_available');process.exit(0);}
const to=new Date().toISOString().slice(0,10),from=new Date(Date.now()-6*86400000).toISOString().slice(0,10);
for(const [kind,route,detail] of [['inbound','/did/relatorio','/did/chamada/'],['outbound','/chamada/relatorio','/chamada/']]){
 try{
 const r=await api(route+'?'+new URLSearchParams({data_inicio:from,data_fim:to,posicao:'0',limite:'50'}));const data=await r.json().catch(()=>null);
 const rows=Array.isArray(data?.dados?.relatorio)?data.dados.relatorio:[];
 const sample=rows.find(x=>x?.url_gravacao&&/^\d{1,14}$/.test(String(x.id))&&Number(x.duracao_falada_segundos??x.destino?.duracao_falada_segundos??x.duracao_segundos??0)>0);
 console.log('AUDIO_PROBE '+JSON.stringify({kind,reportStatus:r.status,rows:rows.length,recorded:rows.filter(x=>x.url_gravacao).length,eligible:!!sample}));
 if(!sample)continue;
 const d=await api(detail+sample.id);const j=await d.json().catch(()=>null);const raw=j?.dados?.url_gravacao||sample.url_gravacao;
 console.log('AUDIO_PROBE '+JSON.stringify({kind,detailStatus:d.status,...await inspect(raw)}));
 }catch(e){console.log('AUDIO_PROBE '+JSON.stringify({kind,error:e.name||'Error'}));}
}
