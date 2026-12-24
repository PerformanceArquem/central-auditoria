import {buildKeilaProductionFlow,keilaProductionReport,isKeilaProductionFlowRecipient} from './production-flow-keila.ts';
function check(value:boolean,message:string){if(!value)throw new Error(message);}

Deno.test('Keila: somente rastreabilidade de entradas e saídas',()=>{
  const data=buildKeilaProductionFlow([], '2026-11-02','2026-11-08');
  const report=keilaProductionReport({...data,entered:14,exited:9},'weekly');
  const text=report.text.toLowerCase();
  const html=report.html.toLowerCase();
  const packet=JSON.stringify(report.packet).toLowerCase();
  check(text.includes('entradas: 14')&&text.includes('saídas: 9'),'Text must include both counts');
  check(html.includes('entradas')&&html.includes('saídas'),'Email must include chart labels');
  check(report.packet.productionFlow.entered===14 && report.packet.productionFlow.exited===9,'Packet counts must match');
  check(!Object.prototype.hasOwnProperty.call(report.packet.productionFlow,'movements'),'Packet must not transmit movement-level details');
  for(const forbidden of ['horas','apontamentos','colaborador','qualidade','csat','avaliaç','média','notas','responsável','origem','destino','movimentaç','productionworkload','productionquality','tickets":[{']){
    check(![text,html,packet].some(p=>p.includes(forbidden)),'Disallowed Keila content: '+forbidden);
  }
  check(Array.isArray(report.packet.tickets) && report.packet.tickets.length===0,'No ticket-level details in Keila email');
});

Deno.test('Keila recipient identity uses canonical email and does not depend on stale database ID',()=>{
  const base={active:true,name:'Keila',scope:'management',email:'inteligencia.gerencia@arquem.com.br'};
  check(isKeilaProductionFlowRecipient({...base,id:'e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d'}),'Canonical recipient ID must be accepted');
  check(isKeilaProductionFlowRecipient({...base,id:'a5329710-dd63-4bfd-bbd3-dc23e0efc8f0'}),'Legacy ID must not be required');
  check(!isKeilaProductionFlowRecipient({...base,email:'other@arquem.com.br'}),'Other email must be rejected');
  check(!isKeilaProductionFlowRecipient({...base,active:false}),'Inactive recipient must be rejected');
  check(!isKeilaProductionFlowRecipient({...base,scope:'individual'}),'Non-management recipient must be rejected');
});
