const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');

// Run the actual reporting SQL against SQLite, including JSON aggregation.
const sqlite = `import sys,json,sqlite3
d=json.load(sys.stdin)
c=sqlite3.connect(':memory:')
c.row_factory=sqlite3.Row
c.executescript(d['schema'])
for table,rows in d['seed'].items():
 for row in rows:
  keys=list(row)
  c.execute('INSERT INTO '+table+' ('+','.join(keys)+') VALUES ('+','.join('?' for k in keys)+')',[row[k] for k in keys])
print(json.dumps([{'results':[dict(r) for r in c.execute(q['sql'],q['args'])]} for q in d['queries']]))
`;
// macOS ships only `python3`; Windows and some Linux setups only `python`.
const python=['python3','python'].find(name=>spawnSync(name,['--version']).status===0);
assert.ok(python,'these tests run the reporting SQL through Python: install Python 3');
function worker() {
    const now=Date.now(),day=86400000;
    const records=[
        ['public-a','v1',1,'https://folio.example/',''],
        ['public-b','v1',2,'https://folio.example/','https://google.com/'],
        ['local','v1',1,'HTTP://LOCALHOST:8000/',''],
        ['loopback','v2',1,'http://[::1]:8000/',''],
        ['prefix','v3',1,'http://localhost.example/',''],
        ['mention','v4',1,'https://folio.example/?next=localhost',''],
        ['unknown','v5',1,null,null],
        ['referrer','v6',1,'https://folio.example/','http://127.0.0.1:8000/'],
        ['old-public','v7',10,'https://folio.example/',''],
        ['old-local','v8',10,'https://localhost/','']
    ];
    const sessions=records.map(([id,visitor_id,days,landing_path,referrer])=>({id,visitor_id,started_at:now-days*day,ended_at:now-days*day+10000,landing_path,referrer,device:'desktop',load_ms:id.includes('local')?5000:100}));
    // Places: public-a was placed by Cloudflare; public-b came before places were kept and has only its time zone.
    Object.assign(sessions.find(r=>r.id==='public-a'),{country:'IN',city:'Bengaluru',timezone:'Asia/Kolkata'});
    Object.assign(sessions.find(r=>r.id==='public-b'),{timezone:'Europe/Berlin'});
    // Machines: both of v1's public visits report the same graphics card, one other visitor another, a local visit a third.
    for(const [id,gpu] of [['public-a','Apple GPU'],['public-b','Apple GPU'],['mention','Adreno (TM) 740'],['local','Mali-G78']])Object.assign(sessions.find(r=>r.id===id),{hardware:JSON.stringify({gpu,cores:8})});
    const events=sessions.flatMap(s=>['video_view','video_heartbeat','outbound_click'].map((action,i)=>({session_id:s.id,ts:s.started_at+1000+i,action,payload:JSON.stringify(action==='outbound_click'?{label:'Email'}:{videoId:'t1v1',seconds:['local','loopback','referrer','old-local'].includes(s.id)?100:10})})));
    events.push(...[
        ['public-a',100,'t1v1',true],['public-a',200,'t1v1',false],['public-a',300,'t1v2',true],
        // Last week's likes, for the comparison: one like and one unlike nine days ago.
        ['old-public',-9*day,'t1v1',true],['old-public',-9*day+100,'t1v2',false]
    ].map(([session_id,offset,videoId,liked])=>({session_id,ts:now+offset,action:'like_toggle',payload:JSON.stringify({videoId,liked})})));
    // Case studies: one public visit opens Growth twice, reads on and closes after 40s then 20s; another public
    // visit opens it once; a local visit opens Acquisition.
    events.push(...[
        ['public-a',400,'case_open',{videoId:'t1v2',label:'Growth & Retention on PayZapp',chapter:1}],
        ['public-a',410,'case_chapter',{videoId:'t1v2',label:'Recap 2026',chapter:2}],
        ['public-a',420,'case_close',{videoId:'t1v2',label:'Growth & Retention on PayZapp',chapter:2,seconds:40}],
        ['public-a',430,'case_open',{videoId:'t1v2',label:'Growth & Retention on PayZapp',chapter:1}],
        ['public-a',440,'case_close',{videoId:'t1v2',label:'Growth & Retention on PayZapp',chapter:1,seconds:20}],
        ['public-b',450,'case_open',{videoId:'t1v2',label:'Growth & Retention on PayZapp',chapter:1}],
        ['local',460,'case_open',{videoId:'t1v1',label:'Acquisition on PayZapp',chapter:1}]
    ].map(([session_id,offset,action,payload])=>({session_id,ts:now+offset,action,payload:JSON.stringify(payload)})));
    // Comments: v1 comments during public-a and again days later (no visit then); the author comments during
    // 'referrer'; v2 comments during the local 'loopback' visit.
    const at=id=>sessions.find(s=>s.id===id).started_at;
    const comments=[
        ['v1',at('public-a')+5000,'visitor'],['v1',now-5*day,'visitor'],['v6',at('referrer')+5000,'author'],['v2',at('loopback')+5000,'visitor']
    ].map(([visitor_id,created_at,ip_hash],i)=>({video_id:'t1v1',text:'Comment '+i,visitor_id,created_at,ip_hash,status:'visible'}));
    const schema=fs.readFileSync(require.resolve('../schema.sql'),'utf8');
    const run=queries=>{
        const result=spawnSync(python,['-c',sqlite],{input:JSON.stringify({schema,seed:{sessions,events,comments},queries}),encoding:'utf8'});
        assert.equal(result.status,0,result.stderr);
        return JSON.parse(result.stdout);
    };
    const db={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async all(){return run([this])[0];},async run(){return run([this])[0];},async first(){return run([this])[0].results[0]||null;}};},async batch(queries){return run(queries);}};
    const context=vm.createContext({URL,URLSearchParams,Response,Headers,Date,console,crypto,TextEncoder,env:{ANALYTICS:db}});
    vm.runInContext(fs.readFileSync(require.resolve('../cloudflare-worker.js'),'utf8').replace('export default','const worker ='),context);
    return async (fn,query)=>{
        const response=await vm.runInContext(`${fn}(new URL('https://test/analytics?${/range=/.test(query)?'':'range=7d&'}tz=0&${query}'),env,{})`,context);
        return response.json();
    };
}
test('local exclusion scopes every overview aggregate and its comparison without removing public visits from the same browser',async()=>{
    const call=worker();
    const all=await call('handleOverview','');
    const filtered=await call('handleOverview','excludeLocal=1');
    assert.equal(all.visits,8);
    assert.equal(filtered.localExcluded,true);
    assert.equal(filtered.localVisitCount,3);
    assert.equal(filtered.visits,5);
    assert.equal(filtered.visitors,4);
    assert.equal(filtered.clips[0].n,5);
    assert.equal(filtered.watchSeconds,50);
    assert.equal(filtered.outboundTotal,5);
    assert.equal(filtered.deltas.watch,400);
    assert.equal(filtered.load.load,100);
    assert.equal(filtered.avgSessionMs,10000);
    assert.equal(filtered.sources.reduce((n,s)=>n+s.n,0),5);
    assert.equal(filtered.daily.reduce((n,d)=>n+d.n,0),5);
});
test('session pagination and totals use the same local exclusion with exact host boundaries',async()=>{
    const call=worker();
    const result=await call('handleSessionList','excludeLocal=1');
    assert.equal(result.localExcluded,true);
    assert.equal(result.total,5);
    assert.deepEqual(result.sessions.map(s=>s.id).sort(),['mention','prefix','public-a','public-b','unknown']);
    assert.equal(result.sessions.find(s=>s.id==='public-a').visit_count,2,'excluded local visits do not inflate visitor history');
    const next=await call('handleSessionList','excludeLocal=1&offset=3');
    assert.equal(next.total,5);
    assert.equal(next.sessions.length,2);
});

test('visitor list returns the last recorded reaction per project including unlikes',async()=>{
    const result=await worker()('handleSessionList','excludeLocal=1');
    const reactions=result.sessions.find(s=>s.id==='public-a').reactions;
    assert.equal(reactions.length,2);
    assert.equal(reactions.find(r=>r.videoId==='t1v1').liked,false);
    assert.equal(reactions.find(r=>r.videoId==='t1v2').liked,true);
    assert.deepEqual(result.sessions.find(s=>s.id==='public-b').reactions,[]);
});

test('new likes counts positive events without counting unlikes',async()=>{
    const result=await worker()('handleOverview','excludeLocal=1');
    // Two likes this week against one the week before.
    assert.equal(result.deltas.likes,100);
    assert.equal(result.newLikes.find(r=>r.videoId==='t1v1').n,1);
    assert.equal(result.newLikes.find(r=>r.videoId==='t1v2').n,1);
});
test('case studies are summarised per reel and respect local exclusion',async()=>{
    const call=worker();
    const all=await call('handleOverview','');
    const filtered=await call('handleOverview','excludeLocal=1');
    assert.deepEqual(all.cases.map(c=>c.videoId),['t1v2','t1v1']);
    assert.deepEqual(filtered.cases,[{videoId:'t1v2',label:'Growth & Retention on PayZapp',opens:3,visits:2,readOn:1,seconds:30}]);
    assert.equal(all.cases[1].seconds,null);
});
test('the worker accepts case study events and keeps their details',()=>{
    const context=vm.createContext({URL,URLSearchParams,Response,Headers,Date,console});
    vm.runInContext(fs.readFileSync(require.resolve('../cloudflare-worker.js'),'utf8').replace('export default','const worker ='),context);
    for(const action of ['case_open','case_chapter','case_close']) assert.equal(vm.runInContext(`ALLOWED_ACTIONS.has('${action}')`,context),true);
    const payload=JSON.parse(vm.runInContext(`JSON.stringify(buildPayload({label:'Growth',videoId:'t1v2',chapter:2,seconds:99999,secret:'x'}))`,context));
    assert.deepEqual(payload,{chapter:2,videoId:'t1v2',seconds:3600,label:'Growth'});
});
test('the funnel counts visits that watched, liked, commented, opened a case study and reached out',async()=>{
    const call=worker();
    const filtered=(await call('handleOverview','excludeLocal=1')).funnel;
    assert.deepEqual(filtered,{visits:5,watched:5,read:2,liked:1,commented:1,reached:5});
    const all=(await call('handleOverview','')).funnel;
    assert.equal(all.visits,8);
    assert.equal(all.read,3);
    // The local visit's comment counts only when test visits are included; the author's never does.
    assert.equal(all.commented,2);
});

test('places group visits by country, and by time zone where no country was kept',async()=>{
    const places=(await worker()('handleOverview','excludeLocal=1')).places;
    assert.deepEqual(places.find(p=>p.country==='IN'),{country:'IN',timezone:null,visits:1});
    assert.deepEqual(places.find(p=>p.timezone==='Europe/Berlin'),{country:null,timezone:'Europe/Berlin',visits:1});
    assert.equal(places.reduce((n,p)=>n+p.visits,0),5,'every visit in the period is counted once');
});
test('graphics cards count visitors, not visits, and leave out local ones when asked',async()=>{
    const graphics=(await worker()('handleOverview','excludeLocal=1')).graphics;
    assert.deepEqual(graphics.sort((a,b)=>a.gpu<b.gpu?-1:1),[{gpu:'Adreno (TM) 740',visitors:1},{gpu:'Apple GPU',visitors:1}]);
    const all=(await worker()('handleOverview','')).graphics;
    assert.ok(all.some(g=>g.gpu==='Mali-G78'));
});

test('today comes with visitors by hour; longer periods do not',async()=>{
    const today=await worker()('handleOverview','range=today&excludeLocal=1');
    assert.ok(Array.isArray(today.hourly));
    assert.equal((await worker()('handleOverview','range=all')).hourly,undefined);
});
