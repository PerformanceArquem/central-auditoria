import test from 'node:test';
import assert from 'node:assert/strict';
import chats from '../lib/monitoria-candidates-handler.js';
import voice from '../lib/monitoria-zenvia-handler.js';
const prior={fetch:globalThis.fetch,env:{...process.env}};
test.afterEach(()=>{globalThis.fetch=prior.fetch;for(const k of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','ZENVIA_VOICE_ACCESS_TOKEN','MOVIDESK_TOKEN','ZENVIA_VOICE_QUEUE_ID']){if(prior.env[k]===undefined)delete process.env[k];else process.env[k]=prior.env[k];}});
const res=()=>({statusCode:200,setHeader(){},status(c){this.statusCode=c;return this},json(b){this.body=b;return this}});
function setup({reviewed=false,owner='Ana',ramalName='Ana',historyFails=false,login='ana@example.com',people=null,links=[],linksFail=false,rosterName='Ana',extensionName='Ana',queueOperators=null,queueId=''}={}){
 process.env.SUPABASE_URL='https://unit.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='test';process.env.ZENVIA_VOICE_ACCESS_TOKEN='test';process.env.MOVIDESK_TOKEN='test-movidesk';if(queueId)process.env.ZENVIA_VOICE_QUEUE_ID=queueId;
 const calls=[];
 const rpcCalls=[];calls.rpcCalls=rpcCalls;
 globalThis.fetch=async(url,options={})=>{
  const u=new URL(url);calls.push(u);
  const reply=(data,ok=true)=>({ok,json:async()=>data});
  if(u.pathname==='/auth/v1/user')return reply({id:'test'});
  if(u.pathname.endsWith('/audit_users'))return reply([{role:'admin',is_active:true}]);
  if(u.pathname.endsWith('/rpc/audit_monitoria_chat_candidates_full')){const b=JSON.parse(options.body);rpcCalls.push(b);const candidate=owner===b.p_name&&!reviewed?{ticketId:'123',date:'2026-12-01',interactions:2}:null;return reply({valid:true,candidateCount:reviewed?0:1,eligibleCount:candidate?1:0,sample:candidate,list:b.p_list&&candidate?[candidate]:[]},!historyFails);}
  if(u.pathname.endsWith('/audit_direct_appointments'))return reply((Array.isArray(rosterName)?rosterName:[rosterName]).map(collaborator_name=>({collaborator_name,ticket_id:'123',appointment_date:'2026-12-01'})));
  if(u.pathname.endsWith('/audit_direct_tickets'))return reply([{ticket_id:'123',payload:{actions:[{description:'a'},{description:'b'}]}}]);
  if(u.pathname.endsWith('/audit_support_chat_times'))return reply([{ticket_id:'123',owner_name:owner}]);
  if(u.pathname.endsWith('/audit_monitoria_reviews'))return reply(reviewed?[{source_id:u.searchParams.get('channel')==='eq.chat'?'123':'10',recording_kind:'outbound'}]:[],!historyFails);
  if(u.pathname.endsWith('/audit_monitoria_extension_links'))return reply(links,!linksFail);
  if(u.hostname==='api.movidesk.com'&&u.pathname==='/public/v1/persons'){
   const source=people??[{email:login,collaborator_name:ramalName}];
   return reply(source.map((p,i)=>({id:String(p.id||'agent-'+i),businessName:String(p.businessName||p.collaborator_name||ramalName||extensionName),isActive:p.isActive!==false,personType:p.personType??1,profileType:p.profileType??1,userName:p.userName,email:p.primaryEmail,emails:Array.isArray(p.emails)?p.emails:(p.email!==undefined?[{email:p.email}]:[])})));
  }
  if(u.pathname==='/fila/123'){
   return reply({sucesso:true,dados:{ramais:queueOperators||[]}});
  }
  if(u.pathname==='/ramal/relatorio'){
   assert.equal(u.searchParams.get('data_inicio'),'2000-01-01');
   assert.equal(u.searchParams.get('data_fim')?.length,10);
   assert.equal(u.searchParams.get('posicao'),'0');
   assert.equal(u.searchParams.get('limite'),'200');
   return reply({sucesso:true,dados:{relatorio:[{id:7,ramal:'100',login}] }});
  }
  if(u.pathname==='/chamada/relatorio')return reply({sucesso:true,dados:{relatorio:[{id:10,ramal_id_origem:7,data_criacao:'2026-12-01',destino:{duracao_falada_segundos:30}},{id:11,ramal_id_origem:8,destino:{duracao_falada_segundos:30}}]}});
  if(u.pathname==='/did/relatorio')return reply({sucesso:true,dados:{relatorio:[]}});
  throw Error('Unexpected '+u.pathname);
 };return calls;
}
const request=extra=>({method:'GET',headers:{authorization:'Bearer test'},query:{from:'2026-12-01',to:'2026-12-02',collaborator:'Ana',...extra}});
test('sorteio de chat exige vínculo de chat e respeita o período solicitado',async()=>{const calls=setup(),r=res();await chats(request(),r);assert.equal(r.statusCode,200);assert.equal(r.body.people[0].chatCandidate.ticketId,'123');assert.deepEqual(calls.rpcCalls[0],{p_name:'Ana',p_from:'2026-12-01',p_to:'2026-12-02',p_list:false});assert.equal(calls.some(u=>u.pathname.endsWith('/audit_direct_appointments')),false);});
test('chat já monitorado não é sorteado',async()=>{setup({reviewed:true});const r=res();await chats(request(),r);assert.equal(r.statusCode,200);assert.equal(r.body.people.length,0);});
test('apontamento de uma pessoa não comprova autoria do chat de outra',async()=>{setup({owner:'Outra pessoa'});const r=res();await chats(request(),r);assert.equal(r.body.people[0].chatCandidate,null);});
test('falha no histórico impede sorteio de chat',async()=>{setup({historyFails:true});const r=res();await chats(request(),r);assert.equal(r.statusCode,503);});
test('voz sorteável pertence somente ao ramal vinculado pelo cadastro',async()=>{setup();const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);assert.equal('extensionId' in r.body.calls[0],false);});
test('voz já monitorada é excluída',async()=>{setup({reviewed:true});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.body.calls.length,0);});
test('nome sem correspondência não recebe ligação de outro colaborador',async()=>{setup({ramalName:'Outra pessoa'});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.body.calls.length,0);assert.match(r.body.reason,/ramal/);});
test('busca manual por data funciona sem colaborador',async()=>{const calls=setup();const r=res();await voice(request({action:'calls',collaborator:''}),r);assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,2);assert.equal(calls.some(u=>u.pathname==='/ramal/relatorio'),false);});
test('busca de voz rejeita período maior que 31 dias',async()=>{setup();const r=res();await voice(request({action:'calls',from:'2026-01-01'}),r);assert.equal(r.statusCode,400);});

test('nome abreviado do seletor encontra agente único no Movidesk pelo login da Zenvia',async()=>{setup({login:'ana@example.com',ramalName:'Ana Maria',rosterName:'Ana Maria'});const r=res();await voice(request({action:'calls',collaborator:'Ana M.'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);});
test('abreviação ambígua entre colaboradores do Suporte não associa ramal',async()=>{
 setup({login:'ana@example.com',ramalName:'Ana Maria',rosterName:['Ana Maria','Ana Moreira']});
 const r=res();await voice(request({action:'calls',collaborator:'Ana M.'}),r);
 assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);
 assert.match(r.body.reason,/Movidesk/);
});
test('falha de identificação não deve aparecer como consulta parcial',async()=>{
 setup({ramalName:'Outra pessoa'});
 const original=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{
  const u=new URL(url);
  if(u.pathname==='/chamada/relatorio')return {ok:true,json:async()=>({sucesso:true,dados:{relatorio:Array.from({length:100},(_,i)=>({id:100+i,ramal_id_origem:7,destino:{duracao_falada_segundos:30}}))}})};
  return original(url,options);
 };
 const r=res();await voice(request({action:'calls'}),r);
 assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);assert.equal(r.body.partial,false);
 assert.match(r.body.reason,/Movidesk/);
});
test('login vazio não vincula ramal a cadastro com email vazio',async()=>{setup({login:'',people:[{email:'',collaborator_name:'Ana'}],extensionName:'Nome diferente'});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);});
test('login compartilhado por agentes diferentes bloqueia o vínculo',async()=>{setup({people:[{email:'ana@example.com',collaborator_name:'Ana'},{email:'ana@example.com',collaborator_name:'Outra pessoa'}]});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);});
test('login normalizado aceita espaços e diferenças de caixa',async()=>{setup({login:' ANA@EXAMPLE.COM ',people:[{email:' ana@example.com ',collaborator_name:'Ana'}]});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);});
test('consulta de agentes usa userName e não seleciona email como propriedade raiz inexistente',async()=>{
 const calls=setup({login:'rhyan.m',people:[{userName:'rhyan.m',email:'rhyan@example.com',collaborator_name:'Rhyan Martins'}],ramalName:'Rhyan Martins',rosterName:'Rhyan Martins'});
 const r=res();await voice(request({action:'calls',collaborator:'Rhyan Martins'}),r);
 assert.equal(r.statusCode,200);
 const query=calls.find(u=>u.hostname==='api.movidesk.com'&&u.pathname==='/public/v1/persons');
 assert.ok(query);
 assert.equal(query.searchParams.get('$select'),'id,businessName,isActive,personType,profileType,userName');
 assert.equal(query.searchParams.get('$expand'),'emails');
 assert.equal(query.searchParams.get('$select').split(',').includes('email'),false);
});
test('login da Zenvia pode corresponder ao userName único do agente no Movidesk',async()=>{
 setup({login:'rhyan.m',people:[{userName:'rhyan.m',email:'rhyan.alternate@arquem.com.br',collaborator_name:'Rhyan Martins'}],ramalName:'Rhyan Martins',rosterName:'Rhyan Martins'});
 const r=res();await voice(request({action:'calls',collaborator:'Rhyan Martins'}),r);
 assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);
});
test('userName duplicado entre agentes diferentes bloqueia a associação automática',async()=>{
 setup({login:'rhyan.m',people:[{userName:'rhyan.m',email:'a@arquem.com.br',collaborator_name:'Rhyan Martins'},{userName:'other',email:'rhyan.m',collaborator_name:'Outra pessoa'}],ramalName:'Rhyan Martins',rosterName:'Rhyan Martins'});
 const r=res();await voice(request({action:'calls',collaborator:'Rhyan Martins'}),r);
 assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);
 assert.match(r.body.reason,/Movidesk/);
});

test('vínculo manual confirmado prevalece sobre correspondência automática',async()=>{setup({ramalName:'Outra pessoa',links:[{extension_id:'7',collaborator_name:'Ana',active:true}]});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);});
test('vínculo desativado não bloqueia correspondência automática pelo Movidesk',async()=>{setup({links:[{extension_id:'7',collaborator_name:'Ana',active:false}]});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.calls.map(c=>c.id),['10']);});
test('ramal confirmado para outra pessoa não pode ser sorteado',async()=>{setup({links:[{extension_id:'7',collaborator_name:'Outra pessoa',active:true}]});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,200);assert.equal(r.body.calls.length,0);});
test('falha no cadastro manual suspende sorteio mas preserva busca manual',async()=>{setup({linksFail:true});const r=res();await voice(request({action:'calls'}),r);assert.equal(r.statusCode,503);const m=res();await voice(request({action:'calls',collaborator:''}),m);assert.equal(m.statusCode,200);assert.equal(m.body.calls.length,2);});

test('busca de chats retorna candidatos elegíveis do colaborador',async()=>{setup();const r=res();await chats(request({mode:'list'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.people[0].chatCandidates.map(c=>c.ticketId),['123']);});
test('busca de chats exige colaborador e exclui já monitorados',async()=>{setup({reviewed:true});const r=res();await chats(request({mode:'list'}),r);assert.equal(r.statusCode,200);assert.equal(r.body.people.length,0);const m=res();await chats(request({mode:'list',collaborator:''}),m);assert.equal(m.statusCode,400);});
test('cadastro de colaboradores independe de data selecionada e não consulta tickets',async()=>{const calls=setup();const r=res();await chats(request({mode:'people',from:'invalid',to:'invalid'}),r);assert.equal(r.statusCode,200);assert.deepEqual(r.body.people,[{name:'Ana'}]);assert.equal(calls.some(u=>u.pathname.endsWith('/audit_direct_tickets')),false);assert.equal(calls.find(u=>u.pathname.endsWith('/audit_direct_appointments')).searchParams.get('select'),'collaborator_name');});

test('full period lists over 100 eligible chats and draws from complete result without silent cutoff',async()=>{setup();const fetcher=globalThis.fetch;const list=Array.from({length:169},(_,i)=>({ticketId:String(200+i),date:'2026-12-01',interactions:2}));globalThis.fetch=async(url,opt)=>new URL(url).pathname.endsWith('/rpc/audit_monitoria_chat_candidates_full')?{ok:true,json:async()=>({valid:true,candidateCount:169,eligibleCount:169,sample:list[168],list:JSON.parse(opt.body).p_list?list:[]})}:fetcher(url,opt);const r=res();await chats(request({mode:'list'}),r);assert.equal(r.statusCode,200);assert.equal(r.body.people[0].chatCandidates.length,169);assert.equal(r.body.people[0].eligibleChats,169);assert.equal(r.body.partial,false);const draw=res();await chats(request(),draw);assert.equal(draw.body.people[0].chatCandidate.ticketId,'368');assert.equal(draw.body.coverage,'full-period');});
test('full period explicitly reports list limit but draw still covers entire population',async()=>{setup();const fetcher=globalThis.fetch;const list=Array.from({length:5000},(_,i)=>({ticketId:String(i+1),date:'2026-12-01',interactions:2}));globalThis.fetch=async(url,opt)=>new URL(url).pathname.endsWith('/rpc/audit_monitoria_chat_candidates_full')?{ok:true,json:async()=>({valid:true,candidateCount:5001,eligibleCount:5001,sample:{ticketId:'5001',date:'2026-12-01',interactions:2},list:JSON.parse(opt.body).p_list?list:[]})}:fetcher(url,opt);const r=res();await chats(request({mode:'list'}),r);assert.equal(r.body.partial,true);assert.equal(r.body.people[0].eligibleChats,5001);const draw=res();await chats(request(),draw);assert.equal(draw.body.partial,false);assert.equal(draw.body.people[0].chatCandidate.ticketId,'5001');});
test('malformed full-period result fails closed instead of returning unchecked sample',async()=>{setup();const fetcher=globalThis.fetch;globalThis.fetch=async(url,opt)=>new URL(url).pathname.endsWith('/rpc/audit_monitoria_chat_candidates_full')?{ok:true,json:async()=>({valid:true,candidateCount:1,eligibleCount:1,sample:{ticketId:'123',date:'2026-11-30',interactions:1},list:[]})}:fetcher(url,opt);const r=res();await chats(request(),r);assert.equal(r.statusCode,503);});


test('cadastro administrativo exibe número real do ramal e nome sem expor login',async()=>{
 const calls=setup({login:'ana@example.com',ramalName:'Ana Maria'});
 const r=res();await voice(request({action:'extensions'}),r);
 assert.equal(r.statusCode,200);
 assert.deepEqual(r.body.extensions,[{id:'7',number:'100',name:'Ana Maria'}]);
 assert.equal(JSON.stringify(r.body).includes('ana@example.com'),false);
 assert.ok(calls.some(u=>u.pathname==='/ramal/relatorio'));
});

test('nome retornado pela fila Zenvia preenche ramal quando login não cruza com Movidesk',async()=>{
 const calls=setup({login:'ramal-ana',people:[{userName:'outro-login',email:'outro@example.com',collaborator_name:'Outra pessoa'}],queueId:'123',queueOperators:[{id:7,nome:'Ana Operadora',ramal:'100',login:'ramal-ana'}]});
 const r=res();await voice(request({action:'extensions'}),r);
 assert.equal(r.statusCode,200);
 assert.deepEqual(r.body.extensions,[{id:'7',number:'100',name:'Ana Operadora'}]);
 assert.ok(calls.some(u=>u.pathname==='/fila/123'));
 assert.equal(JSON.stringify(r.body).includes('ramal-ana'),false);
});
test('nome oficial do Movidesk tem prioridade sobre nome de exibição da fila',async()=>{
 setup({login:'ana@example.com',ramalName:'Ana Maria',queueId:'123',queueOperators:[{id:7,nome:'Ana no painel',ramal:'100',login:'ana@example.com'}]});
 const r=res();await voice(request({action:'extensions'}),r);
 assert.equal(r.statusCode,200);
 assert.equal(r.body.extensions[0].name,'Ana Maria');
});
