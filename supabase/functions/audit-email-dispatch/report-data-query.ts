type Row=Record<string,any>;

export function reportClientTicketIds(appointments:Row[], alerts?:Row):string[] {
 const ids=new Set<string>();
 for(const row of appointments||[]){
  const id=String(row?.ticket_id??'').trim();
  if(/^\d+$/.test(id))ids.add(id);
 }
 const attached=Array.isArray(alerts?.attachmentTickets)?alerts.attachmentTickets:[];
 for(const row of attached){
  const id=String(row?.id??'').trim();
  if(/^\d+$/.test(id))ids.add(id);
 }
 return [...ids].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
}

export function comparisonHistoryFilter(from:string):string {
 const parsed=/^\d{4}-\d{2}-\d{2}$/.test(from)?new Date(from+'T12:00:00Z'):null;
 if(!parsed||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==from)
  throw new Error('Data inicial inválida para a consulta do histórico.');
 // last_update_source has a descending index. Event dates remain filtered
 // in buildComparisons; later ticket edits cannot inflate the reporting interval.
 return 'last_update_source=gte.'+encodeURIComponent(from+'T00:00:00-03:00');
}
