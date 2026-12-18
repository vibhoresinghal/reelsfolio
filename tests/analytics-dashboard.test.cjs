const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('browser badges use recognized local artwork and escape unknown browser names',()=>{
    const app=dashboard();
    for(const [name,key] of [['Chrome','chrome'],['Google Chrome 124','chrome'],['Microsoft Edge','edge'],['Firefox','firefox'],['Mobile Safari','safari'],['Opera','opera']]) {
        assert.equal(app.run(`browserInfo(${JSON.stringify(name)}).key`),key);
        assert.match(app.run(`browserBadge(${JSON.stringify(name)})`),new RegExp(`assets/analytics/browsers/${key}\\.png`));
    }
    assert.equal(app.run("browserInfo('Other').name"),'Browser not reported');
    assert.doesNotMatch(app.run("browserBadge('ChromeImposter')"),/<img/);
    assert.doesNotMatch(app.run(`browserBadge('<script>bad</script>')`),/<script>/);
    assert.equal(app.run("channelKind('Local')"),'local');
    assert.equal(app.run("channelKind('Source not shared')"),'unknown');
    assert.equal(app.run("channelKind('Figma Community')"),'figma');
    assert.equal(app.run("channelKind('Resume')"),'document');
    assert.equal(app.run("channelKind('acv.example.com')"),'website');
    for(const [name,key] of [['Windows 11','windows'],['iOS','ios'],['macOS','macos'],['Android 15','android']]) {
        assert.equal(app.run(`osInfo(${JSON.stringify(name)}).key`),key);
        assert.match(app.run(`browserBadge('Chrome',${JSON.stringify(name)})`),new RegExp('platform-'+key));
    }
    assert.equal(app.run("osInfo('unknown')"),null);
    assert.doesNotMatch(app.run("browserBadge('Chrome','unknown')"),/browser-corner/);
});

test('visitor browser artwork follows the matching visit instead of another visit in the group',()=>{
    const app=dashboard();
    app.run(`sessions=[
        {id:'new',visitor_id:'a',guest_number:20,started_at:30,device:'desktop',browser:'Chrome',os:'Windows',path:[]},
        {id:'old',visitor_id:'a',guest_number:20,started_at:20,device:'phone',browser:'Safari',os:'iOS',path:[]}
    ];`);
    app.element('deviceFilter').value='phone';
    app.run('renderVisits()');
    assert.match(app.element('visits').innerHTML,/browsers\/safari\.png/);
    assert.doesNotMatch(app.element('visits').innerHTML,/browsers\/chrome\.png/);
    assert.match(app.element('visits').innerHTML,/platform-ios/);
    assert.doesNotMatch(app.element('visits').innerHTML,/platform-windows/);
    assert.match(app.element('visits').innerHTML,/Guest 20/,'visitor identity stays readable outside the icon');
});

function dashboard(href = 'http://localhost/analytics.html') {
    const elements = new Map();
    function element(id) {
        if (!elements.has(id)) elements.set(id, { value: id === 'projectSort' ? 'website' : '', children: [], hidden: false,
            textContent: '', innerHTML: '', dataset: {}, attributes: {},
            setAttribute(key,value) { this.attributes[key]=value; }, removeAttribute(key) { delete this.attributes[key]; },
            querySelectorAll() { return []; }, focus() {} });
        return elements.get(id);
    }
    const links = ['overview','projects','visits','traffic'].map(view=>Object.assign(element('nav-'+view),{dataset:{view}}));
    element('viewNav').querySelectorAll=()=>links;
    const location = new URL(href);
    const history = {state:null,entries:[],pushState(state,unused,url){this.state=state;this.entries.push(String(url));location.href=String(url);},replaceState(state,unused,url){this.state=state;location.href=String(url);}};
    const context = vm.createContext({URL, URLSearchParams, Intl, Date, AbortController, setTimeout, clearTimeout,
        location, history, navigator:{onLine:true},
        localStorage:{getItem(){return null;}},sessionStorage:{getItem(){return null;}},
        document:{getElementById:element,querySelectorAll:selector=>selector==='[data-view]'?links:[]},
        window:{scrollTo(){}}, fetch:async()=>{throw new Error('Unexpected fetch');}});
    const source=fs.readFileSync(require.resolve('../analytics-dashboard.js'),'utf8');
    vm.runInContext(source.slice(0,source.indexOf("$('gateForm').onsubmit")),context);
    return { run:code=>vm.runInContext(code,context), element, location, history, context };
}

test('traffic drill-down uses the same buckets as the analytics service',()=>{
    const app=dashboard();
    for(const [referrer,path,label] of [
        ['https://x.com/profile','https://folio.example','X'],
        ['https://t.co/abc','https://folio.example','X'],
        ['','https://folio.example/?utm_source=Twitter-newsletter','X'],
        ['https://google.com','https://folio.example/?src=LinkedIn-profile','LinkedIn'],
        ['','https://folio.example/?utm_source=NEWSLETTER','newsletter'],
        ['','https://folio.example/','Direct'],
        ['','http://localhost:8000/','Local'],
        ['https://www.google.com/search?q=test','https://folio.example/','google.com']
    ]) assert.equal(app.run(`sourceLabel(${JSON.stringify(referrer)},${JSON.stringify(path)})`),label);
});

test('combined visitor filters match a single visit and preserve the complete visitor history',()=>{
    const app=dashboard();
    app.run(`sessions=[
        {id:'a1',visitor_id:'a',started_at:30,device:'phone',path:['t1v1'],referrer:'https://linkedin.com',visit_number:2},
        {id:'a2',visitor_id:'a',started_at:20,device:'desktop',path:['t1v2'],referrer:'https://google.com',visit_number:1},
        {id:'b1',visitor_id:'b',started_at:10,device:'desktop',path:['t1v1'],referrer:'https://linkedin.com',visit_number:1}
    ];projectFilter='t1v1';sourceFilter='LinkedIn';`);
    app.element('deviceFilter').value='desktop';
    assert.equal(app.run('filteredGuests().map(g=>g.key).join()'),'b','must not combine one visit’s device with another visit’s project');
    app.element('deviceFilter').value='phone';
    assert.equal(app.run('filteredGuests()[0].visits.length'),2,'drawer retains the whole period history');
    assert.equal(app.run('matchingVisits(filteredGuests()[0])[0].id'),'a1');
    app.element('visitType').value='returning';
    assert.equal(app.run('filteredGuests().length'),1);
    app.element('visitorSearch').value='UNICORN';
    assert.equal(app.run('filteredGuests().length'),0);
    app.element('visitorSearch').value='acquisition';
    assert.equal(app.run('filteredGuests().length'),1);
});

test('project aliases and returning visitors are not confused with an extra browser tab',()=>{
    const app=dashboard();
    app.run(`sessions=[{id:'a',started_at:20,path:['landing-video'],visit_number:2,is_tab:1},{id:'b',started_at:10,path:['landing'],visit_number:3,is_tab:0}];projectFilter='landing';`);
    assert.equal(app.run('filteredGuests().length'),2);
    app.element('visitType').value='returning';
    assert.equal(app.run('filteredGuests().map(g=>g.key).join()'),'b');
});

test('URL navigation restores the section, date range, search, filters and sort',()=>{
    const app=dashboard('http://localhost/analytics.html?range=today&device=phone&type=returning&q=payzapp&project=t1v1&source=LinkedIn&sort=views#visits');
    app.run('readRoute()');
    assert.equal(app.element('pageTitle').textContent,'Visitors');
    assert.equal(app.element('deviceFilter').value,'phone');
    assert.equal(app.element('visitorSearch').value,'payzapp');
    assert.equal(app.run('range'),'today');
    app.run("setView('projects')");
    assert.equal(app.location.hash,'#projects');
    assert.equal(app.location.searchParams.get('range'),'today');
    assert.equal(app.location.searchParams.get('source'),'LinkedIn');
    assert.equal(app.element('nav-projects').attributes['aria-current'],'page');
    assert.equal(app.element('view-visits').hidden,true);
    app.location.href='http://localhost/analytics.html?range=invalid&device=bad&sort=bad#constructor';
    app.run('readRoute()');
    assert.equal(app.element('pageTitle').textContent,'Overview');
    assert.equal(app.element('deviceFilter').value,'');
    assert.equal(app.element('projectSort').value,'seconds');
    assert.equal(app.run('range'),'all');
    app.location.href='http://localhost/analytics.html?range=30d#projects';
    app.run('readRoute()');
    assert.equal(app.run('range'),'all','an old 30-day link opens all time');
});

test('failed date-range refresh keeps the previous data and restores its date label and URL',async()=>{
    const app=dashboard('http://localhost/analytics.html?range=today#projects');
    app.run("overview={visitors:5};loadedRange='all';readRoute();renderAll=()=>{};api=async()=>{throw new Error('Network unavailable');}");
    await assert.rejects(app.run('loadBoard()'),/Network unavailable/);
    assert.equal(app.run('range'),'all');
    assert.equal(app.run('overview.visitors'),5);
    assert.equal(app.location.searchParams.get('range'),null);
    assert.equal(app.element('refreshBtn').disabled,false);
    assert.equal(app.element('dashboardContent').attributes['aria-busy'],'false');
});

test('changing periods aborts the earlier load so late results cannot replace the newest data',async()=>{
    const app=dashboard();
    app.run(`renderAll=()=>{};let finishOld;
        api=(path,signal)=>path.includes('overview')?new Promise(resolve=>{finishOld=resolve;}):Promise.resolve({sessions:[],total:0});
        var first=loadBoard();range='today';
        api=async path=>path.includes('overview')?{visitors:30,localExcluded:true}:{sessions:[],total:0,localExcluded:true};
        var second=loadBoard();`);
    await app.run('second');
    app.run('finishOld({visitors:7})');
    await app.run('first');
    assert.equal(app.run('overview.visitors'),30);
    assert.equal(app.run('loadedRange'),'today');
});

test('local traffic scope survives navigation and is sent with session requests',()=>{
    const app=dashboard('http://localhost/analytics.html?range=all&excludeLocal=1#traffic');
    app.run('readRoute()');
    assert.equal(app.run('excludeLocal'),true);
    assert.equal(app.run("listParams().get('excludeLocal')"),'1');
    app.run("setView('visits')");
    assert.equal(app.location.searchParams.get('excludeLocal'),'1');
    app.run('excludeLocal=false;writeRoute()');
    assert.equal(app.location.searchParams.get('excludeLocal'),'0');
});

test('an older server cannot silently show unfiltered totals with exclusion enabled',async()=>{
    const app=dashboard();
    app.run(`overview={visitors:8};loadedExcludeLocal=false;excludeLocal=true;renderAll=()=>{};
        api=async path=>path.includes('overview')?{visitors:8}:{sessions:[],total:0};`);
    await assert.rejects(app.run('loadBoard()'),/updated analytics server/);
    assert.equal(app.run('excludeLocal'),false);
    assert.equal(app.run('overview.visitors'),8);
    assert.equal(app.element('excludeLocal').attributes['aria-checked'],'false');
    assert.equal(app.location.searchParams.get('excludeLocal'),'0');
});

test('a filtered shared link can still unlock against an older server with a visible fallback notice',async()=>{
    const app=dashboard('http://localhost/analytics.html?excludeLocal=1#overview');
    app.run(`readRoute();renderAll=()=>{};api=async path=>path.includes('overview')?{visitors:8}:{sessions:[],total:0};`);
    assert.equal(await app.run('loadBoard()'),true);
    assert.equal(app.run('excludeLocal'),false);
    assert.equal(app.element('errorBanner').hidden,false);
    assert.match(app.element('errorMessage').textContent,/updated analytics server/);
    assert.equal(app.location.searchParams.get('excludeLocal'),'0');
});

test('journey grouping preserves order, project changes, intervening actions and long gaps',()=>{
    const app=dashboard();
    const events=[
        {action:'session_start',ts:0},
        {action:'video_view',ts:1,payload:{videoId:'landing-video'}},
        {action:'video_heartbeat',ts:15001,payload:{videoId:'landing',seconds:15}},
        {action:'video_heartbeat',ts:30001,payload:{videoId:'landing',seconds:15}},
        {action:'outbound_click',ts:31000,payload:{label:'Email'}},
        {action:'video_heartbeat',ts:45000,payload:{videoId:'landing',seconds:5}},
        {action:'video_view',ts:46000,payload:{videoId:'t1v1'}},
        {action:'video_heartbeat',ts:150000,payload:{videoId:'t1v1',seconds:10}}
    ];
    const result=JSON.parse(app.run(`JSON.stringify(groupActivity(${JSON.stringify(events)}))`));
    assert.equal(result.length,6);
    assert.equal(result[1].id,'landing');
    assert.equal(result[1].seconds,30);
    assert.equal(result[1].records,3);
    assert.equal(result[2].event.action,'outbound_click');
    assert.equal(result[3].seconds,5);
    assert.equal(result[4].opens,1);
    assert.equal(result[5].opens,0);
});

test('journey merges playback into one step and distinguishes likes from unlikes',()=>{
    const app=dashboard();
    const html=app.run(`renderActivity([
        {action:'video_view',ts:1000,payload:{videoId:'landing'}},
        {action:'video_heartbeat',ts:2000,payload:{videoId:'landing',seconds:5}},
        {action:'like_toggle',ts:3000,payload:{videoId:'landing',liked:true}},
        {action:'like_toggle',ts:4000,payload:{videoId:'landing',liked:false}}
    ])`);
    assert.equal((html.match(/<li /g)||[]).length,3);
    assert.match(html,/is-liked/);assert.match(html,/is-unliked/);
    const text=html.replace(/<[^>]*>/g,'');
    assert.match(text,/Watched Introduction 5s/);assert.match(text,/Liked Introduction/);assert.match(text,/Unliked Introduction/);
});
test('the visit environment is shown open, with no loading accordion',()=>{
    const app=dashboard();
    const html=app.run(`renderDeviceDetails({ttfb_ms:100,fcp_ms:200,load_ms:400,connection:'4g'},{})`);
    assert.doesNotMatch(html,/<details|Page loading/);assert.match(html,/4g/);
    assert.match(app.run('renderDeviceDetails({},{})'),/Not reported/);
});
test('loading tiles: ready in on a fast-to-slow scale, and each wait marked where it fell in the visit',()=>{
    const app=dashboard();
    const visit=(s,events=[])=>{app.context.s=s;app.context.ev=events;return app.run('loadingTiles(s,ev)');};
    const text=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    // A smooth visit: ready in 1.2 s, no waiting.
    const smooth=visit({started_at:0,ended_at:60000,ready_ms:1200,video_ms:1800});
    assert.match(text(smooth),/Ready in 1\.2s .*video ready at 1\.8s/);assert.match(text(smooth),/Waiting None .*never saw the loader/);
    assert.match(smooth,/left:20\.0%/,'1.2 s sits a fifth of the way along a six-second scale');
    assert.equal((smooth.match(/loading-dot good/g)||[]).length,2);
    // Some waiting: 2.8 s to show, two waits that add up to 4.1 s, at 0:09 and 0:41 of a 3m 40s visit.
    const some=visit({started_at:0,ended_at:220000,ready_ms:2800,video_ms:3400},[
        {action:'video_wait',ts:11300,payload:{videoId:'t1v1',waitMs:2300}},{action:'video_wait',ts:42800,payload:{videoId:'t1v1',waitMs:1800}},{action:'video_view',ts:5000,payload:{}}]);
    assert.match(text(some),/Waiting 4\.1s .*the loader showed 2 times/);
    assert.match(some,/left:4\.09%;width:1\.05%/);assert.match(some,/2\.3s at 0:09/);assert.match(some,/1\.8s at 0:41/);
    assert.match(some,/loading-dot some/);assert.match(text(some),/0:00 3:40/);
    // Slow: past four seconds to show, or a lot of waiting.
    const slow=visit({started_at:0,ended_at:60000,ready_ms:9000},[1,2,3].map(n=>({action:'video_wait',ts:n*10000,payload:{waitMs:2000}})));
    assert.equal((slow.match(/loading-dot slow/g)||[]).length,2);assert.match(slow,/left:100\.0%/,'off the scale stays at its end');
    assert.match(text(slow),/no video was ready yet/);
    // A visit from before loading was measured says so, rather than claiming there was no waiting.
    const old=visit({started_at:0,ended_at:60000,fcp_ms:900});
    assert.equal((text(old).match(/Not recorded/g)||[]).length,2);assert.doesNotMatch(old,/loading-dot|None/);
});
test('a wait reads as a step in the journey',()=>{
    const app=dashboard();
    assert.equal(app.run(`eventText({action:'video_wait',payload:{videoId:'landing',waitMs:2300}})`),`Waited 2.3s for ${app.run("clipName('landing')")} to load`);
});

test('visitor like badges use the latest reaction across visits and omit removed likes',()=>{
    const app=dashboard();
    const html=app.run(`visitorLikes([{reactions:[{videoId:'t1v1',liked:true,ts:1,eventId:1},{videoId:'t1v2',liked:true,ts:1,eventId:2}]},{reactions:[{videoId:'t1v1',liked:false,ts:2,eventId:3}]}])`);
    assert.match(html.replace(/<[^>]*>/g,''),/1 like/);
    assert.equal(app.run(`visitorLikes([{reactions:[{videoId:'landing',liked:true,ts:1},{videoId:'landing-video',liked:false,ts:2}]}])`),'');
    assert.equal(app.run('visitorLikes([{}])'),'');
});

test('local visits are excluded by default and an explicit opt-out survives reload',()=>{
    const app=dashboard();
    app.run('readRoute()');
    assert.equal(app.run('excludeLocal'),true);
    assert.equal(app.run("listParams().get('excludeLocal')"),'1');
    app.run('excludeLocal=false;writeRoute();readRoute()');
    assert.equal(app.run('excludeLocal'),false);
    assert.equal(app.location.searchParams.get('excludeLocal'),'0');
});

test('social attribution normalizes known domains without guessing from unrelated hostnames',()=>{
    const app=dashboard();
    for(const [host,label] of [['l.instagram.com','Instagram'],['m.facebook.com','Facebook'],['web.whatsapp.com','WhatsApp'],['t.co','X'],['www.linkedin.com','LinkedIn'],['mail.google.com','Email'],['youtu.be','YouTube'],['www.reddit.com','Reddit'],['t.me','Telegram'],['www.tiktok.com','TikTok'],['threads.net','Threads'],['pin.it','Pinterest']]) {
        assert.equal(app.run(`sourceLabel('https://${host}/','https://folio.example/')`),label);
        assert.notEqual(app.run(`channelKind('${label}')`),'website');
    }
    assert.equal(app.run("sourceLabel('https://instagram.com.example.org/','https://folio.example/')"),'instagram.com.example.org');
    assert.equal(app.run("sourceLabel('','https://folio.example/')"),'Direct');
    assert.equal(app.run("JSON.stringify(groupedSources([{label:'l.instagram.com',n:2},{label:'instagram.com',n:3}]))"),'[{"label":"Instagram","n":5}]');
});

test('visitor pagination loads remaining pages concurrently and keeps ordered complete results',async()=>{
    const app=dashboard();
    app.run(`var requested=[], pending=[];
        api=async path=>{
            const offset=Number(new URL(path,'https://test').searchParams.get('offset'));
            requested.push(offset);
            if(offset===0)return {sessions:[{id:'first'}],total:257,limit:80,localExcluded:true};
            return new Promise(resolve=>pending.push(()=>resolve({sessions:[{id:String(offset)}],localExcluded:true})));
        }; var listing=fetchGuestSessions(new AbortController().signal);`);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(app.run('requested.join()'),'0,80,160,240');
    app.run('pending.forEach(resolve=>resolve())');
    const result=await app.run('listing');
    assert.equal(result.sessions.map(s=>s.id).join(),'first,80,160,240');
    assert.equal(result.total,257);
});


test('project totals use public lifetime likes independently of visitor reactions and filters', () => {
    const app=dashboard();
    app.run(`overview={clips:[{videoId:'t1v1',n:3},{videoId:'landing-video',n:2}],watch:[]};
        totalLikes={landing:242,t1v1:30}; sessions=[]; range='all'; excludeLocal=true;`);
    assert.equal(app.run("projectsData().find(p=>p.id==='landing').likes"),242);
    assert.equal(app.run("projectsData().find(p=>p.id==='t1v1').likes"),30);
    app.run('renderProjects()');
    const html=app.element('projects').innerHTML;
    assert.ok(html.indexOf('Introduction')<html.indexOf('Acquisition'));
    assert.match(html,/data-label="Total likes"/);
    app.run('totalLikes=null');
    assert.equal(app.run("projectsData()[0].likes"),null,'unavailable totals must not display zero');
});

test('dated project likes use period events and merge intro aliases instead of lifetime totals', () => {
    const app=dashboard();
    app.run(`overview={clips:[{videoId:'landing',n:2}],newLikes:[{videoId:'landing',n:2},{videoId:'landing-video',n:1},{videoId:'t1v1',n:5}]};totalLikes={landing:242};range='today';`);
    assert.equal(app.run("projectsData().find(p=>p.id==='landing').likes"),3);
    assert.equal(app.run("projectsData().find(p=>p.id==='t1v1').likes"),5);
    app.run('renderProjects()');
    assert.equal(app.element('projectLikesHeading').textContent,'New likes');
});


test('overview becomes usable before visitor pagination finishes and late pages cannot overwrite a newer range',async()=>{
    const app=dashboard();
    app.run(`renderAll=renderOverview=renderVisits=renderProjects=()=>{};var finishVisitors;
        api=async()=>({visitors:3,localExcluded:true});
        fetchGuestSessions=()=>new Promise(resolve=>{finishVisitors=resolve;});`);
    assert.equal(await app.run('loadBoard()'),true);
    assert.equal(app.run('overview.visitors'),3);
    assert.equal(app.run('sessionsLoading'),true);
    assert.equal(app.element('refreshBtn').disabled,false);
    app.run(`var oldFinish=finishVisitors; range='today';api=async()=>({visitors:1,localExcluded:true});`);
    await app.run('loadBoard()');
    app.run(`oldFinish({sessions:[{id:'stale'}],total:1});`);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(app.run('sessions.length'),0);
    app.run(`finishVisitors({sessions:[{id:'current'}],total:1});`);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(app.run('sessions[0].id'),'current');
    assert.equal(app.run('sessionsLoading'),false);
});

test('visitor load failure keeps the usable overview and offers retry instead of showing zero visitors',async()=>{
    const app=dashboard();
    app.run(`renderAll=renderOverview=renderProjects=()=>{};
        api=async()=>({visitors:3,localExcluded:true});
        fetchGuestSessions=async()=>{throw new Error('Network unavailable');};`);
    await app.run('loadBoard()');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(app.run('overview.visitors'),3);
    assert.equal(app.run('sessionsLoading'),false);
    assert.match(app.element('visits').innerHTML,/Could not load visitors/);
    assert.equal(app.element('errorBanner').hidden,false);
});
test('case study activity reads as plain sentences',()=>{
    const app=dashboard();
    assert.equal(app.run("eventText({action:'case_open',payload:{label:'Growth & Retention on PayZapp'}})"),'Opened the Growth & Retention on PayZapp case study');
    assert.equal(app.run("eventText({action:'case_chapter',payload:{label:'Recap 2026'}})"),'Read on to Recap 2026');
    assert.match(app.run("eventText({action:'case_close',payload:{seconds:130}})"),/^Closed the case study after /);
    assert.equal(app.run("caseNote({seconds:null,visits:2,readOn:0})"),'');
    assert.match(app.run("caseNote({seconds:30,visits:2,readOn:1})"),/on average · 1 of 2 visits read past the first chapter$/);
});
test('funnel steps are shares of all visits and survive an empty period',()=>{
    const app=dashboard();
    const steps=JSON.parse(app.run("JSON.stringify(funnelSteps({visits:10,watched:6,liked:3,commented:1,read:2,reached:1}))"));
    assert.deepEqual(steps.map(s=>[s.label,s.n,s.share]),[['Visited',10,100],['Watched a project',6,60],['Liked a project',3,30],['Left a comment',1,10],['Opened a case study',2,20],['Clicked resume or contact',1,10]]);
    assert.equal(JSON.parse(app.run("JSON.stringify(funnelSteps(undefined))"))[1].share,0);
});
test('site comments leave out the author, deleted ones and other periods',()=>{
    const app=dashboard();
    const now=Date.now();
    app.run(`range='7d'; comments=[
        {id:1,videoId:'t1v1',time:${now},status:'visible'},
        {id:2,videoId:'landing-video',time:${now},status:'visible'},
        {id:3,videoId:'t1v1',time:${now},status:'visible',author:true},
        {id:4,videoId:'t1v1',time:${now},status:'hidden'},
        {id:5,videoId:'t1v1',time:${now - 10*86400000},status:'visible'}
    ];`);
    assert.equal(app.run("siteComments().length"),2);
    assert.equal(app.run("siteComments(periodStart(),Infinity,'landing').length"),1);
    assert.equal(app.run("siteComments(previousStart(),periodStart()).length"),1);
    assert.equal(app.run("commentsChange()"),100);
});
test('places read the country Cloudflare kept, else the time zone, and group the rest as unknown',()=>{
    const app=dashboard();
    assert.equal(app.run("placeLabel({country:'IN',city:'Bengaluru',timezone:'Asia/Kolkata'})"),'Bengaluru, India');
    assert.equal(app.run("placeLabel({timezone:'Europe/Berlin'})"),'Germany','no city from a time zone');
    assert.equal(app.run("placeLabel({timezone:'Mars/Olympus'})"),'');
    const result=JSON.parse(app.run(`JSON.stringify(placeRows([{country:'IN',visits:3},{timezone:'Asia/Kolkata',visits:2},{timezone:'Europe/London',visits:1},{timezone:'Mars/Olympus',visits:4},{visits:1}]))`));
    assert.deepEqual(result.rows.map(r=>[r.name,r.n]),[['India',5],['United Kingdom',1]]);
    assert.equal(result.unknown,5);
    assert.equal(result.total,11);
    assert.equal(app.run("flag('IN')"),'🇮🇳');
});
test('comments can be ordered by likes, newest first among equals',()=>{
    const app=dashboard();
    app.run(`$('commentSort').value='liked';`);
    const order=JSON.parse(app.run(`JSON.stringify(orderComments([{id:1,time:1,likes:0},{id:2,time:2,likes:3},{id:3,time:3,likes:3},{id:4,time:4}]).map(c=>c.id))`));
    assert.deepEqual(order,[3,2,4,1]);
    assert.match(app.run("commentLikes({likes:2})"),/2<span class="sr-only"> likes/);
    assert.equal(app.run("commentLikes({likes:0})"),'');
});
test('your name for a visitor beats theirs, in visits and in comments, and clearing it brings theirs back',()=>{
    const app=dashboard();
    app.run(`globalThis.g={key:'visitor-aaaaaa',visits:[{guest_name:'Kabir'}],latest:{guest_number:7}};globalThis.h={key:'visitor-bbbbbb',visits:[{}],latest:{guest_number:7}};`);
    assert.equal(app.run('guestName(g)'),'Kabir');
    assert.equal(app.run('guestName(h)'),'Guest 7');
    assert.equal(app.run(`guestName({key:'visitor-cccccc',visits:[{is_local:true}],latest:{is_local:true}})`),'Local','a visit on this machine has no number');
    assert.equal(app.run(`guestName({key:'visitor-dddddd',visits:[{}],latest:{guest_number:12345}})`),'Guest 12,345');
    app.run(`labels={'visitor-aaaaaa':'Priya, Stripe','visitor-bbbbbb':'Recruiter'};`);
    assert.equal(app.run('guestName(g)'),'Priya, Stripe');
    assert.equal(app.run('autoName(g)'),'Kabir');
    assert.equal(app.run('guestName(h)'),'Recruiter');
    assert.equal(app.run(`commenterLabel({visitorId:'visitor-aaaaaa',name:'Kabir'})`),'Priya, Stripe');
    assert.equal(app.run(`commenterLabel({author:true,visitorId:'visitor-aaaaaa'})`),'You');
    app.run(`delete labels['visitor-aaaaaa'];`);
    assert.equal(app.run('guestName(g)'),'Kabir');
});
test('a graphics card reads by its plain name, and a visit lists only what its machine reported',()=>{
    const app=dashboard();
    const names={
        'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)':'Apple M1 Pro',
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)':'NVIDIA GeForce RTX 3060',
        'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)':'Intel UHD Graphics 620',
        'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics OpenGL Engine, OpenGL 4.1)':'Intel Iris Plus Graphics',
        'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar':'NVIDIA GeForce GTX 980',
        'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)':'Software rendering',
        'Adreno (TM) 740':'Adreno 740','Apple GPU':'Apple GPU','Mali-G78':'Mali-G78'
    };
    for(const [raw,name] of Object.entries(names)){app.context.raw=raw;assert.equal(app.run('gpuName(raw)'),name);}
    assert.deepEqual(JSON.parse(app.run(`JSON.stringify(hardwareFacts({hardware:{gpu:'Apple GPU',cores:8,memory:8,screen:'1512x982',dpr:2,hz:120}}).map(f=>f.slice(1)))`)),
        [['Graphics','Apple GPU'],['Processor and memory','8 cores · about 8 GB'],['Screen','1512 × 982 @2x · 120 Hz']]);
    assert.deepEqual(JSON.parse(app.run(`JSON.stringify(hardwareFacts({hardware:'{"screen":"390x844","dpr":3,"model":"Pixel 8"}'}).map(f=>f.slice(1)))`)),
        [['Screen','390 × 844 @3x'],['Model','Pixel 8']]);
    assert.equal(app.run('hardwareFacts({}).length'),0,'an older visit shows nothing extra');
    assert.deepEqual(JSON.parse(app.run(`JSON.stringify(graphicsRows([{gpu:'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)',visitors:2},{gpu:'ANGLE (Apple, Apple M1 Pro, OpenGL 4.1)',visitors:1},{gpu:'Apple GPU',visitors:1}]))`)),
        {rows:[{name:'Apple M1 Pro',n:3},{name:'Apple GPU',n:1}],total:4});
});

test('today is drawn by the hour: all 24, the ones still to come empty and marked',()=>{
    const app=dashboard();
    const now=new Date().getHours();
    const hours=app.run(`fillHours([{hour:0,n:2},{hour:${now},n:'3'},{hour:23,n:9}])`);
    assert.equal(hours.length,24);
    assert.equal(hours[0].label,'12 AM');
    assert.equal(hours[0].span,'from 12 AM to 1 AM');
    assert.equal(hours[now].n,3);
    assert.equal(hours.filter(h=>h.future).length,23-now);
    if(now<23) assert.equal(hours[23].n,0);
});

test('the visits chart: dots by the hour, a counted block a day over dated tiles, weeks set apart',()=>{
    const app=dashboard();
    assert.deepEqual([0,1,2,3,4,5,8].map(n=>app.run(`heatLevel(${n},8)`)),[0,1,1,2,2,3,4]);
    // 13 to 18 Dec 2026: Sunday 13th, then Monday 14th starts a week.
    const days=JSON.stringify([['2026-12-13',2],['2026-12-14',0],['2026-12-15',4],['2026-12-16',1]].map(([day,n])=>({day,label:day,n})));
    const html=app.run(`chartMarkup(${days},false)`);
    assert.equal((html.match(/class="vchart-num"/g)||[]).length,4,'every day carries its count, none too');
    assert.match(html,/data-heat="4">15</);
    assert.match(html,/class="vchart-col is-zero is-break" data-i="1"/);
    assert.match(html,/<span class=" is-weekend"><b>S<\/b><\/span><span class=" is-zero is-break"><b>M<\/b><em>2026-12-14<\/em><\/span>/);
    const hours=app.run(`chartMarkup(fillHours([{hour:0,n:1},{hour:0,n:4}]).map((h,i)=>({...h,future:i>2,n:i===1?4:i===2?2:0})),true)`);
    assert.equal((hours.match(/class="vchart-num"/g)||[]).length,1,'hours number only the busiest');
    assert.equal((hours.match(/<i><\/i>/g)||[]).length,4*3+2*3,'up to twelve visits, a visit is three dots');
    assert.equal((app.run(`chartMarkup([{day:'0',label:'',n:1}],true)`).match(/<i><\/i>/g)||[]).length,3,'one visit does not fill the chart');
    assert.match(app.run(`chartMarkup([{day:'2026-12-14',label:'',n:1}],false)`),/--p:0.250/);
    assert.match(hours,/<span class=" is-zero is-future is-break">6 AM<\/span>/);
});
