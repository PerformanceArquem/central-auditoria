// Invocation-local pacing. Never retries a write or a network failure.
export class RobotRateLimit extends Error {
 constructor(retryAfterMs){super('Movidesk rate limit');this.retryAfterMs=retryAfterMs;}
}
export function robotProviderFetch({fetcher=fetch,clock=()=>Date.now(),wait=ms=>new Promise(r=>setTimeout(r,ms)),intervalMs=1500,maxWaitMs=10000}={}){
 let next=0,tail=Promise.resolve();
 const run=async(input,init={})=>{
  const get=String(init.method||'GET').toUpperCase()==='GET';
  for(let attempt=0;;attempt++){
   await wait(Math.max(0,next-clock()));
   next=clock()+intervalMs;
   const response=await fetcher(input,init);
   if(response.status!==429)return response;
   const value=response.headers.get('retry-after');
   const seconds=value!==null&&/^\d+$/.test(value.trim())?Number(value)*1000:NaN;
   const date=value?Date.parse(value):NaN;
   const delay=Number.isFinite(seconds)?seconds:Number.isFinite(date)?Math.max(0,date-clock()):5000;
   next=Math.max(next,clock()+delay);
   // Only retry a confirmed GET rate-limit response, at most once.
   if(!get||attempt>=1||delay>maxWaitMs)throw new RobotRateLimit(delay);
  }
 };
 return (input,init)=>{
  const result=tail.then(()=>run(input,init));
  tail=result.catch(()=>{});
  return result;
 };
}
