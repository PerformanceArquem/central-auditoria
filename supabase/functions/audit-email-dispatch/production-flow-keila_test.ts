import {buildKeilaProductionFlow,keilaProductionReport} from './production-flow-keila.ts';
function check(value:boolean,message:string){if(!value)throw new Error(message);}

Deno.test('Keila: conta chamados distintos por direção e exporta somente totais',()=>{
  const rows=[
    {ticket_id:'5001',subject:'Não exportar assunto',clients:[{businessName:'Cliente reservado'}],
      ownerHistories:[
        {ownerTeam:'Suporte',changedDate:'2026-11-03T10:00:00Z'},
        {ownerTeam:'Produção - CPO',changedDate:'2026-11-03T11:00:00Z'},
        {ownerTeam:'Suporte',changedDate:'2026-11-03T12:00:00Z'}
      ]},
    {ticket_id:'5002',ownerHistories:[
      {ownerTeam:'Inteligência',changedDate:'2026-11-03T13:00:00Z'},
      {ownerTeam:'Produção',changedDate:'2026-11-03T14:00:00Z'}
    ]},
    {ticket_id:'5003',ownerHistories:[
      {ownerTeam:'Produção',changedDate:'2026-10-31T14:00:00Z'},
      {ownerTeam:'Suporte',changedDate:'2026-11-03T15:00:00Z'}
    ]}
  ];
  const data=buildKeilaProductionFlow(rows,'2026-11-02','2026-11-08');
  check(data.entered===2,'Must count two distinct entries');
  check(data.exited===2,'A ticket that enters and exits in the period counts once in each direction');
  const report=keilaProductionReport(data,'weekly');
  const text=report.text.toLowerCase();
  const html=report.html.toLowerCase();
  const packet=JSON.stringify(report.packet).toLowerCase();
  check(text.includes('entradas: 2')&&text.includes('saídas: 2'),'Email must include both counts');
  check(html.includes('entradas')&&html.includes('saídas')&&html.includes('comparativo'),'Email must include comparison chart labels');
  check(report.packet.productionFlow.entered===2 && report.packet.productionFlow.exited===2,'Packet counts must match');
  check(Object.keys(report.packet.productionFlow).sort().join(',')==='entered,exited','Packet must contain aggregate fields only');
  for(const forbidden of ['5001','5002','5003','assunto','cliente reservado','movements','ticket_id','responsible','ownerhistories','productionworkload','productionquality','tickets":[{']){
    check(![text,html,packet].some(p=>p.includes(forbidden)),'Disallowed Keila content: '+forbidden);
  }
  check(Array.isArray(report.packet.tickets) && report.packet.tickets.length===0,'No tickets in Keila attachment packet');
});
