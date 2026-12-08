const crypto = require('node:crypto');
const endpoint = '/internal/search/opensearch-with-long-numerals';
const fields = Object.freeze({ market:'logs.contextMap.siteUid', order:'logs.contextMap.order_code', paymentMode:'logs.contextMap.paymentMode_code', logger:'logs.loggerName', message:'logs.message', exception:'logs.message', logId:'logs.contextMap.logId', correlation:'logs.contextMap.logId', level:'logs.level', build:'logs.contextMap.build' });
function queryPlan(options) {
  const { environment, market, from, to, order, logId } = options;
  const start=Date.parse(from),end=Date.parse(to);
  if (!['S1','S2','S3'].includes(environment) || !['MX','PE','CO','CL'].includes(market) || !Number.isFinite(start) || !Number.isFinite(end) || start>=end || end-start>86400000) throw Error('KIBANA_QUERY_SCOPE_INVALID');
  if (!order && !logId && !options.correlation) throw Error('KIBANA_EXECUTION_CORRELATION_REQUIRED');
  if (order && !new RegExp('^'+market+'\\d{6}-\\d{8}(?:_\\d+)?$').test(order)) throw Error('KIBANA_ORDER_MARKET_MISMATCH');
  const site=options.site || market.toLowerCase();
  if (!new RegExp('^'+market.toLowerCase()+'(?:_[a-z0-9_]+)?$').test(site) && !(market==='MX'&&site==='pymesmx') && !(market==='CL'&&site==='alianzas')) throw Error('KIBANA_SITE_MARKET_MISMATCH');
  const filter=[{range:{'@timestamp':{gte:new Date(start).toISOString(),lte:new Date(end).toISOString()}}},{match_phrase:{[fields.market]:site}}];
  for (const key of ['order','logId','correlation','paymentMode','logger','message','level','build']) {
    if (options[key]===undefined) continue;
    const value=options[key];
    if (typeof value!=='string'||!value.trim()||value.length>500||/[\r\n\x00]/.test(value)) throw Error('KIBANA_FILTER_VALUE_INVALID');
    filter.push({match_phrase:{[fields[key]]:value}}); // Typed DSL, never concatenated query syntax.
  }
  const base={index:'logs-json-*',body:{size:50,track_total_hits:true,sort:[{'@timestamp':{order:'asc'}}],query:{bool:{filter}}}};
  if (options.exception!==undefined && (typeof options.exception!=='string'||!options.exception.trim()||options.exception.length>500||/[\r\n\x00]/.test(options.exception))) throw Error('KIBANA_EXCEPTION_FILTER_INVALID');
  const required=new Set(filter.flatMap(clause=>Object.keys(clause.range||clause.match_phrase||{})));
  if (options.exception) required.add(fields.exception);
  if (!Array.isArray(options.fieldsAvailable)||[...required].some(field=>!options.fieldsAvailable.includes(field))) throw Error('KIBANA_FIELD_CONTRACT_REQUIRED');
  return {environment,base,exception:options.exception};
}
function sanitizeHeaders(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name,value])=>!name.startsWith(':')&&!['host','content-length','connection','transfer-encoding'].includes(name.toLowerCase())&&typeof value==='string'));
}
function hits(payload) {
  if (payload.isPartial===true||payload.isRunning===true||!payload.rawResponse||payload.rawResponse.timed_out===true||payload.rawResponse._shards?.failed>0) throw Error('KIBANA_QUERY_INCOMPLETE');
  const raw=payload.rawResponse,total=typeof raw.hits?.total==='number'?raw.hits.total:raw.hits?.total?.value;
  if (!Number.isSafeInteger(total)||total<0||!Array.isArray(raw.hits?.hits)||raw.hits.total?.relation==='gte') throw Error('KIBANA_QUERY_TOTAL_UNPROVEN');
  return {total,records:raw.hits.hits};
}
function sanitizedProof(payload) {
  const result=hits(payload);
  return {total:result.total,returned:result.records.length,fingerprints:result.records.map(row=>crypto.createHash('sha256').update(String(row._id||'')+'|'+String(row._source?.['@timestamp']||'')).digest('hex'))};
}
function observedFields(payload) {
  const present=new Set();
  for (const row of hits(payload).records) {
    for (const field of ['@timestamp',...Object.values(fields)]) {
      let value=row._source;for(const part of field.split('.')) value=value?.[part];
      if (value!==undefined&&value!==null) present.add(field);
    }
  }
  return [...present].sort(); // Only field names; no raw log messages/identities.
}
async function executeRead(page,config,nativeRequest,params) {
  const url=new URL(nativeRequest.url());
  if (new URL(page.url()).origin!==config.origin||url.origin!==config.origin||url.pathname!==endpoint||url.search||nativeRequest.method()!=='POST'||params.index!=='logs-json-*') throw Error('KIBANA_NATIVE_QUERY_IDENTITY_REQUIRED');
  const original=nativeRequest.postDataJSON();
  if (original.params?.index!=='logs-json-*') throw Error('KIBANA_NATIVE_INDEX_UNPROVEN');
  const headers=sanitizeHeaders(await nativeRequest.allHeaders());
  let response;
  try { response=await page.context().request.post(config.origin+endpoint,{headers,data:{params},maxRedirects:0,failOnStatusCode:false,timeout:30000}); }
  catch { throw Error('KIBANA_READ_QUERY_TRANSPORT_FAILED'); }
  if (response.status()!==200||new URL(response.url()).origin!==config.origin||new URL(response.url()).pathname!==endpoint) throw Error('KIBANA_READ_QUERY_REJECTED');
  try { return await response.json(); } catch { throw Error('KIBANA_READ_QUERY_PAYLOAD_INVALID'); }
}
async function queryExecution(page,config,nativeRequest,options,{read=executeRead}={}) {
  const plan=queryPlan(options);
  if (config.environment!==plan.environment) throw Error('KIBANA_ENVIRONMENT_MISMATCH');
  const baseline=await read(page,config,nativeRequest,plan.base),proof=sanitizedProof(baseline);
  if (proof.total===0) return {status:'NO_EXECUTION_LOGS',environment:config.environment,index:plan.base.index,baseline:proof};
  if (!plan.exception) return {status:'QUERY_SUCCEEDED',environment:config.environment,index:plan.base.index,baseline:proof};
  const params=structuredClone(plan.base);params.body.query.bool.filter.push({match_phrase:{[fields.exception]:plan.exception}});
  const matching=sanitizedProof(await read(page,config,nativeRequest,params));
  return {status:matching.total?'MATCHING_EXCEPTION_OBSERVED':'EXCEPTION_NOT_OBSERVED',environment:config.environment,index:plan.base.index,baseline:proof,matching};
}
module.exports={endpoint,fields,queryPlan,sanitizeHeaders,hits,sanitizedProof,observedFields,executeRead,queryExecution};
