import fs from 'node:fs';
import path from 'node:path';

const [root,source,guardPath]=process.argv.slice(2);
if(!root||!source||!guardPath)
  throw Error('Usage: install-triage-extension <remote-source-dir> <triage-source.gs> <email-control-guard.gs>');

const names=fs.readdirSync(root).filter(x=>x.endsWith('.js'));
const posts=names.filter(x=>/function\s+doPost\s*\(/.test(fs.readFileSync(path.join(root,x),'utf8')));
if(posts.length!==1)throw Error('Esperado exatamente um doPost; nenhum arquivo alterado');

const target=path.join(root,posts[0]);
let text=fs.readFileSync(target,'utf8');
const capsMarker="if (dados.action === 'capabilities')";
const emailMarker="const email = String(dados.email || '').trim();";
let capsIndex=text.indexOf(capsMarker);
const auth=text.indexOf('dados.token');
if(capsIndex<0||auth<0||auth>capsIndex||!text.slice(auth,capsIndex).includes('throw'))
  throw Error('Ponto de integração autenticado não reconhecido; preservar instalação');

// Remove the legacy triage insertion, which placed triage_send before the pause gate.
text=text.replace(
  /if \(dados\.action === 'triage_validate' \|\| dados\.action === 'triage_send'\) \{ return resposta\(arquemTriageAction_\(dados\)\); \}\s*/g,
  ''
);
capsIndex=text.indexOf(capsMarker);

const controlRoute =
  "if (dados.action === 'email_delivery_control') {\n" +
  "      if (typeof arquemEmailDeliveryControl_ !== 'function')\n" +
  "        throw new Error('Controle administrativo de e-mails indisponível');\n" +
  "      return resposta(arquemEmailDeliveryControl_(dados,props));\n" +
  "    }\n    ";
if(!text.includes("dados.action === 'email_delivery_control'"))
  text=text.slice(0,capsIndex)+controlRoute+text.slice(capsIndex);

const emailIndex=text.indexOf(emailMarker);
if(emailIndex<0||emailIndex<text.indexOf(capsMarker))
  throw Error('Ponto anterior ao envio não reconhecido; preservar instalação');

const pauseMarker="dados.action !== 'voice_chat_preview' && props.getProperty('ARQUEM_EMAILS_PAUSED') !== 'false'";
const triageValidateMarker="if (dados.action === 'triage_validate')";
const triageSendMarker="if (dados.action === 'triage_send')";
if(!text.includes(pauseMarker)){
  const safeRoutes =
    "if (dados.action === 'triage_validate') {\n" +
    "      if (typeof arquemTriageAction_ !== 'function')\n" +
    "        throw new Error('Validação da Triagem indisponível');\n" +
    "      return resposta(arquemTriageAction_(dados));\n" +
    "    }\n\n" +
    "    // Fail-closed in the existing provider itself. Missing means paused.\n" +
    "    if (dados.action !== 'voice_chat_preview' && props.getProperty('ARQUEM_EMAILS_PAUSED') !== 'false')\n" +
    "      throw new Error('Envio de e-mails desligado pelo administrador.');\n\n" +
    "    if (dados.action === 'triage_send') {\n" +
    "      if (typeof arquemTriageAction_ !== 'function')\n" +
    "        throw new Error('Envio da Triagem indisponível');\n" +
    "      return resposta(arquemTriageAction_(dados));\n" +
    "    }\n\n    ";
  text=text.slice(0,emailIndex)+safeRoutes+text.slice(emailIndex);
}else{
  const validateIndex=text.indexOf(triageValidateMarker);
  const pauseIndex=text.indexOf(pauseMarker);
  const sendIndex=text.indexOf(triageSendMarker);
  if(validateIndex<0||pauseIndex<0||sendIndex<0||!(validateIndex<pauseIndex&&pauseIndex<sendIndex&&sendIndex<text.indexOf(emailMarker)))
    throw Error('A trava existente não respeita a ordem segura; preservar instalação');
}

if(!text.includes('const props = PropertiesService.getScriptProperties()'))
  throw Error('Script Properties indisponível; preservar instalação');

const extension=fs.readFileSync(source,'utf8');
const guard=fs.readFileSync(guardPath,'utf8');
new Function(text);
new Function(extension);
new Function(guard);

// Write only to the temporary source directory prepared by the controlled workflow.
fs.writeFileSync(target,text);
fs.writeFileSync(path.join(root,'intelligence-triage-mail.js'),extension);
fs.writeFileSync(path.join(root,'email-delivery-control-guard.js'),guard);
console.log('Triagem integrada após autenticação; validação liberada e todo envio atrás da chave global.');
