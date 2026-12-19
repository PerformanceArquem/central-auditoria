import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const script=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');

function loadScript(){
  const context={console:{log(){}},Date,JSON};
  vm.createContext(context);
  vm.runInContext(script,context);
  return context;
}

test('Keila attachment sanitizer removes all individual movement data',()=>{
  const context=loadScript();
  const legacy={
    schema:'arquem-mail-v1',title:'Keila',from:'2026-11-02',to:'2026-11-08',
    partial:false,metrics:{entered:2,exited:1},
    productionFlow:{
      entered:2,exited:1,
      movements:[{id:'90001',subject:'Assunto reservado',client:'Cliente reservado',
        fromTeam:'Suporte',toTeam:'Produção',responsible:'Pessoa reservada',actor:'Agente reservado'}]
    },
    tickets:[{id:'90001'}],collaborators:[{name:'Pessoa reservada'}]
  };
  const safe=context.arquemSanearFluxoProducao_(legacy);
  assert.deepEqual(JSON.parse(JSON.stringify(safe)),{
    schema:'arquem-mail-v1',title:'Keila',from:'2026-11-02',to:'2026-11-08',
    partial:false,historicalIncomplete:false,
    metrics:{entered:2,exited:1},productionFlow:{entered:2,exited:1}
  });
});

test('sector-specific packets remain untouched by the Keila-only sanitizer',()=>{
  const context=loadScript();
  const generic={
    schema:'arquem-mail-v1',
    reportSections:{daily_detail:true,customers:true,activities:false},
    collaborators:[{name:'Gestor Setorial'}],
    daily:[{person:'Pessoa autorizada'}],
    customers:[{name:'Empresa autorizada'}]
  };
  assert.equal(context.arquemSanearFluxoProducao_(generic),generic);
  assert.equal(generic.reportSections.daily_detail,true);
  assert.equal(generic.collaborators[0].name,'Gestor Setorial');
  assert.equal(generic.customers[0].name,'Empresa autorizada');
});

test('Keila dry-run contract emits totals only and never sends email or creates real files',()=>{
  const context=loadScript();
  let sent=0,packet=null;
  context.MailApp={sendEmail(){sent++;throw Error('Email must not be sent')}};
  context.GmailApp={sendEmail(){sent++;throw Error('Email must not be sent')}};
  context.arquemCreateReportAttachments_=(value)=>{
    packet=JSON.parse(JSON.stringify(value));
    return [
      {getContentType:()=> 'application/pdf',getName:()=> 'Keila.pdf',getBytes:()=>new Array(3000).fill(0)},
      {getContentType:()=> 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        getName:()=> 'Keila.xlsx',getBytes:()=>new Array(2000).fill(0)}
    ];
  };
  const result=context.arquemTesteKeilaSemEnvio();
  assert.equal(sent,0);
  assert.equal(result.sent,false);
  assert.equal(result.ok,true);
  assert.equal(result.files.length,2);
  assert.deepEqual(packet.productionFlow,{entered:2,exited:1});
  assert.deepEqual(Object.keys(packet),[
    'schema','title','from','to','partial','historicalIncomplete',
    'metrics','productionFlow','collaborators','daily','customers','activities',
    'forecastVariances','tickets'
  ]);
  assert.deepEqual(packet.tickets,[]);
  assert.equal(JSON.stringify(packet).includes('movements'),false);
});
