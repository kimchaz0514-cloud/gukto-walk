{
'use strict';
/* ---------- 설정 ---------- */
const PRESETS = [
  {id:'ttg', name:'땅끝마을 → 통일전망대 (남북 종단, 추정 경유)', wps:[
    ['땅끝마을',34.2982,126.5273],['강진',34.6420,126.7672],['광주',35.1595,126.8526],['정읍',35.5699,126.8560],
    ['전주',35.8242,127.1480],['논산',36.1872,127.0987],['대전',36.3504,127.3845],['청주',36.6424,127.4890],
    ['충주',36.9910,127.9259],['원주',37.3422,127.9202],['홍천',37.6971,127.8888],['인제',38.0697,128.1707],
    ['진부령',38.2667,128.3720],['통일전망대',38.5880,128.3714]]},
  {id:'bs', name:'부산 → 서울 (낙동강·남한강 방향, 추정 경유)', wps:[
    ['부산역',35.1151,129.0415],['물금',35.3100,129.0060],['밀양',35.5038,128.7464],['창녕',35.5446,128.4923],
    ['대구',35.8714,128.6014],['구미',36.1195,128.3446],['상주',36.4110,128.1591],['문경',36.5866,128.1867],
    ['수안보',36.8460,127.9930],['충주',36.9910,127.9259],['여주',37.2982,127.6375],['양평',37.4917,127.4875],['서울역',37.5547,126.9707]]},
  {id:'sw', name:'짧은 테스트: 수원역 → 화성행궁 → 광교호수', wps:[
    ['수원역',37.2659,127.0001],['화성행궁',37.2818,127.0136],['광교호수공원',37.2836,127.0655]]},
  {id:'custom', name:'직접 지정 (지도에서 출발·도착 찍기)', wps:[]}
];
const OSRM = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
const OVP = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
const KEY = 'gtj.v1';
const SEV_COL = ['#2f9e44','#f2a90c','#e03131'];
const CAT = {eat:['식당','#e8590c'],shop:['편의점·마트','#1c7ed6'],cafe:['카페','#9c36b5'],sleep:['숙소','#1f4d3a'],water:['물·화장실','#0c8599']};

/* ---------- 상태 ---------- */
const S = {preset:'ttg', perDay:25, pace:4, startT:'08:00', day:1, custom:{a:null,b:null}, route:null, followDay:true};
const cache = {food:{}, risk:{}};
let pos = null, watchId = null, pickMode = null, foodCat = 'all';
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e) {}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e) { toast('저장 공간이 부족해 경로를 기기에 저장하지 못했습니다'); } }

/* ---------- 유틸 ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const R = Math.PI/180;
function hav(a,b){ const dl=(b[0]-a[0])*R, dn=(b[1]-a[1])*R; const h=Math.sin(dl/2)**2+Math.cos(a[0]*R)*Math.cos(b[0]*R)*Math.sin(dn/2)**2; return 12742000*Math.asin(Math.sqrt(h)); }
const km = m => (m/1000).toFixed(m<10000?1:0);
const hm = min => { min=Math.round(min); const h=Math.floor(((min%1440)+1440)%1440/60), m=((min%60)+60)%60; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`; };
const dur = min => { min=Math.round(min); return min>=60 ? `${Math.floor(min/60)}시간 ${min%60}분` : `${min}분`; };
let tt; function toast(t, ms=2600){ const e=$('toast'); e.textContent=t; e.classList.add('show'); clearTimeout(tt); tt=setTimeout(()=>e.classList.remove('show'), ms); }

function cumul(pts){ const c=[0]; for(let i=1;i<pts.length;i++) c.push(c[i-1]+hav(pts[i-1],pts[i])); return c; }
function thin(pts, min){ const o=[pts[0]]; for(let i=1;i<pts.length-1;i++) if(hav(o[o.length-1],pts[i])>=min) o.push(pts[i]); o.push(pts[pts.length-1]); return o; }
function idxAt(d){ const c=S.route.cum; let lo=0, hi=c.length-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(c[m]<=d) lo=m; else hi=m; } return lo; }
function pointAt(d){ const {pts,cum}=S.route; d=Math.max(0,Math.min(d,cum[cum.length-1])); const i=idxAt(d); if(i>=pts.length-1) return pts[pts.length-1]; const t=(d-cum[i])/((cum[i+1]-cum[i])||1); return [pts[i][0]+(pts[i+1][0]-pts[i][0])*t, pts[i][1]+(pts[i+1][1]-pts[i][1])*t]; }
function slice(a,b){ const {pts,cum}=S.route; const o=[pointAt(a)]; for(let i=idxAt(a)+1;i<pts.length&&cum[i]<b;i++) o.push(pts[i]); o.push(pointAt(b)); return o; }
function samples(a,b,step){ const o=[]; for(let d=a; d<b; d+=step) o.push({d, p:pointAt(d)}); o.push({d:b, p:pointAt(b)}); return o; }
function xy(p,lat0){ return [p[1]*111320*Math.cos(lat0*R), p[0]*110540]; }
function segD(p,a,b){ const dx=b[0]-a[0], dy=b[1]-a[1]; const l=dx*dx+dy*dy; let t=l?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l:0; t=Math.max(0,Math.min(1,t)); const x=a[0]+t*dx-p[0], y=a[1]+t*dy-p[1]; return Math.sqrt(x*x+y*y); }
function nearestOnRoute(p){ const {pts,cum}=S.route; let best=1e12, bi=0; for(let i=0;i<pts.length;i+=1){ const d=(pts[i][0]-p[0])**2+((pts[i][1]-p[1])*0.8)**2; if(d<best){best=d;bi=i;} } return {d:cum[bi], off:hav(pts[bi],p)}; }

function dayRange(n){ const tot=S.route.cum[S.route.cum.length-1]; const a=(n-1)*S.perDay*1000; return [a, Math.min(tot, a+S.perDay*1000)]; }
function nDays(){ return Math.max(1, Math.ceil(S.route.cum[S.route.cum.length-1]/(S.perDay*1000))); }
function walkMin(m){ const h=m/1000/S.pace; return h*60 + Math.floor(h)*10; } // 1시간마다 10분 휴식
function startMin(){ const [h,m]=S.startT.split(':').map(Number); return h*60+(m||0); }

/* 일몰(NOAA 근사), 기기 시간대 분 단위 */
function sun(lat,lng,date=new Date()){
  const doy=Math.floor((date-new Date(date.getFullYear(),0,0))/864e5), g=2*Math.PI/365*(doy-1);
  const eq=229.18*(0.000075+0.001868*Math.cos(g)-0.032077*Math.sin(g)-0.014615*Math.cos(2*g)-0.040849*Math.sin(2*g));
  const dec=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g);
  const ha=Math.acos(Math.cos(90.833*R)/(Math.cos(lat*R)*Math.cos(dec))-Math.tan(lat*R)*Math.tan(dec))/R;
  const tz=-date.getTimezoneOffset();
  return {rise:720-4*(lng+ha)-eq+tz, set:720-4*(lng-ha)-eq+tz};
}

async function getJSON(url, opt, tries=2){
  let err; for(let i=0;i<tries;i++){ try{ const r=await fetch(url,opt); if(r.status===429||r.status>=500) throw new Error('서버 혼잡('+r.status+')'); if(!r.ok) throw new Error('요청 실패('+r.status+')'); return await r.json(); }catch(e){ err=e; await new Promise(z=>setTimeout(z,1500*(i+1))); } } throw err;
}
async function overpass(q){
  let err; for(const u of OVP){ try{ return await getJSON(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(q)},1); }catch(e){ err=e; } } throw err||new Error('Overpass 응답 없음');
}
const around = (sm,r) => `around:${r},`+sm.map(s=>s.p[0].toFixed(5)+','+s.p[1].toFixed(5)).join(',');

/* ---------- 지도 ---------- */
const map = L.map('map',{zoomControl:false, attributionControl:true}).setView([36.4,127.8],7);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19, subdomains:'abc', attribution:'© OpenStreetMap'}).addTo(map);
const lyr = {route:L.layerGroup().addTo(map), day:L.layerGroup().addTo(map), risk:L.layerGroup().addTo(map), poi:L.layerGroup().addTo(map), me:L.layerGroup().addTo(map), pick:L.layerGroup().addTo(map)};
const pin = c => L.divIcon({className:'', html:`<div class="pin ${c}"></div>`, iconSize:[26,26], iconAnchor:[13,26]});

function drawRoute(){
  lyr.route.clearLayers();
  if(!S.route) return;
  L.polyline(S.route.pts,{color:'#1f4d3a',weight:4,opacity:.55}).addTo(lyr.route);
  L.marker(S.route.pts[0],{icon:pin('a')}).addTo(lyr.route);
  L.marker(S.route.pts[S.route.pts.length-1],{icon:pin('b')}).addTo(lyr.route);
  const n=nDays();
  for(let i=1;i<n;i++){ const p=pointAt(i*S.perDay*1000); L.marker(p,{icon:L.divIcon({className:'',html:`<span class="dk">${i}일차 끝</span>`,iconSize:[0,0]})}).on('click',()=>setDay(i)).addTo(lyr.route); }
}
function drawDay(fit){
  lyr.day.clearLayers(); lyr.risk.clearLayers(); lyr.poi.clearLayers();
  if(!S.route) return;
  const [a,b]=dayRange(S.day);
  const line=L.polyline(slice(a,b),{color:'#e8590c',weight:6,opacity:.9}).addTo(lyr.day);
  if(cache.risk[key()]) drawRisk(cache.risk[key()]);
  if(cache.food[key()]) drawFood();
  if(fit) map.fitBounds(line.getBounds(),{paddingTopLeft:[20,20], paddingBottomRight:[20, sheetH()+20]});
}
function sheetH(){ return $('sheet').getBoundingClientRect().height; }
const key = () => `${S.route.id}|${S.perDay}|${S.day}`;

/* ---------- 경로 만들기 ---------- */
async function build(){
  const pr=PRESETS.find(p=>p.id===S.preset);
  let wps = pr.wps;
  if(pr.id==='custom'){
    if(!S.custom.a||!S.custom.b){ toast('지도에서 출발과 도착을 먼저 찍어주세요'); return; }
    wps=[['출발',...S.custom.a],['도착',...S.custom.b]];
  }
  const btn=$('build'); btn.disabled=true;
  let pts=[];
  try{
    for(let i=0;i<wps.length-1;i++){
      btn.innerHTML=`<span class="spin"></span>경로 계산 중 ${i+1}/${wps.length-1} (${esc(wps[i][0])} → ${esc(wps[i+1][0])})`;
      const a=wps[i], b=wps[i+1];
      const j=await getJSON(`${OSRM}${a[2]},${a[1]};${b[2]},${b[1]}?overview=full&geometries=geojson&steps=false`);
      if(j.code!=='Ok'||!j.routes?.length) throw new Error(`${wps[i][0]} → ${wps[i+1][0]} 구간 경로를 못 찾았습니다`);
      const seg=j.routes[0].geometry.coordinates.map(c=>[+c[1].toFixed(6),+c[0].toFixed(6)]);
      pts = pts.length ? pts.concat(seg.slice(1)) : seg;
    }
    pts=thin(pts,12);
    S.route={id:pr.id+'-'+Date.now(), name:pr.id==='custom'?'직접 지정한 코스':pr.name.split(' (')[0], wps:wps.map(w=>w[0]), pts, cum:cumul(pts)};
    S.day=1; cache.food={}; cache.risk={};
    save(); drawRoute(); drawDay(true); render();
    toast(`총 ${km(S.route.cum.at(-1))}km, ${nDays()}일 코스를 만들었습니다`);
  }catch(e){
    toast('경로 계산 실패: '+e.message+'. 잠시 후 다시 눌러보세요', 5000);
  }finally{ btn.disabled=false; btn.textContent='경로 만들기'; }
}

/* ---------- 화면 ---------- */
function render(){
  const r=S.route;
  if(!r){ $('days').innerHTML=''; return; }
  const tot=r.cum.at(-1), n=nDays();
  let prog='';
  if(pos){ const nr=nearestOnRoute(pos); prog = nr.off>300 ? ` · 경로에서 ${km(nr.off)}km 벗어남` : ` · 진행 ${km(nr.d)}km (${Math.round(nr.d/tot*100)}%)`; }
  const [a,b]=dayRange(S.day);
  $('sum').innerHTML=`<b>${esc(r.name)} · ${km(tot)}km · ${n}일</b><small>${S.day}일차 ${km(a)}–${km(b)}km 구간${esc(prog)}</small>`;
  $('days').innerHTML=Array.from({length:n},(_,i)=>{ const [x,y]=dayRange(i+1); return `<button class="dayrow${i+1===S.day?' cur':''}" data-d="${i+1}"><b>${i+1}일차</b><span>${km(x)} → ${km(y)}km</span><span>${km(y-x)}km · ${dur(walkMin(y-x))}</span></button>`; }).join('');
  renderDay();
  const c=map.getCenter();
  $('kakaoNear').href=`kakaomap://search?q=${encodeURIComponent('식당')}&p=${c.lat.toFixed(5)},${c.lng.toFixed(5)}`;
  $('naverNear').href=`nmap://search?query=${encodeURIComponent('식당')}&appname=gtj.walk`;
}
function renderDay(){
  if(!S.route){ $('dayInfo').innerHTML='<p class="note">먼저 경로를 만들어주세요.</p>'; $('dayHead').textContent=''; return; }
  const [a,b]=dayRange(S.day), len=b-a, mid=pointAt((a+b)/2), s=sun(mid[0],mid[1]);
  const st=startMin(), arr=st+walkMin(len);
  const end=pointAt(b);
  $('dayHead').textContent=`${S.day}일차 / ${nDays()}일`;
  let left='';
  if(pos){ const nr=nearestOnRoute(pos); if(nr.off<300 && nr.d>=a && nr.d<=b){ const rem=b-nr.d; const now=new Date(), nm=now.getHours()*60+now.getMinutes(); left=`<div class="warn${nm+walkMin(rem)>s.set?' bad':''}">지금 위치에서 오늘 끝까지 ${km(rem)}km, 약 ${dur(walkMin(rem))}. 지금 출발하면 ${hm(nm+walkMin(rem))} 도착.</div>`; } }
  const risk=cache.risk[key()];
  $('dayInfo').innerHTML=`
    <div class="kv">
      <div><small>거리</small><b>${km(len)}km</b></div>
      <div><small>예상 소요 (휴식 포함)</small><b>${dur(walkMin(len))}</b></div>
      <div><small>${hm(st)} 출발 시 도착</small><b>${hm(arr)}</b></div>
      <div><small>오늘 일몰</small><b>${hm(s.set)}</b></div>
    </div>
    ${arr>s.set-30?`<div class="warn bad">일몰(${hm(s.set)}) 무렵이나 그 뒤에 도착합니다. 출발을 당기거나 하루 거리를 줄이세요.</div>`:''}
    ${left}
    ${risk?`<div class="warn${risk.sevKm[2]>0.5?' bad':''}">위험 ${km(risk.sevKm[2]*1000)}km · 주의 ${km(risk.sevKm[1]*1000)}km · 오르막 합계 ${Math.round(risk.ascent)}m</div>`:'<p class="note">위험도 탭에서 이 구간을 분석할 수 있습니다.</p>'}
    <div class="row">
      <a class="btn ghost" href="https://map.kakao.com/link/to/${encodeURIComponent(S.day+'일차 도착')},${end[0].toFixed(6)},${end[1].toFixed(6)}" target="_blank" rel="noopener">카카오맵 길안내</a>
      <a class="btn ghost" href="https://map.kakao.com/link/search/${encodeURIComponent('숙박')}" target="_blank" rel="noopener">숙소 검색</a>
    </div>
    <p class="note">도착 지점 좌표 ${end[0].toFixed(5)}, ${end[1].toFixed(5)}. 구간은 하루 거리로 똑같이 자른 것이라 도착지에 숙소가 없을 수 있습니다. 먹을 곳 탭의 숙소 목록으로 확인하세요.</p>`;
}
function setDay(n){ if(!S.route) return; S.day=Math.max(1,Math.min(nDays(),n)); save(); drawDay(true); render(); }

/* ---------- 먹을 곳 ---------- */
function catOf(t){
  if(t.tourism) return 'sleep';
  if(t.shop) return 'shop';
  if(t.amenity==='cafe') return 'cafe';
  if(t.amenity==='drinking_water'||t.amenity==='toilets') return 'water';
  return 'eat';
}
async function loadFood(){
  if(!S.route){ toast('먼저 경로를 만들어주세요'); return; }
  const k=key(), [a,b]=dayRange(S.day), sm=samples(a,b,350), btn=$('loadFood');
  btn.disabled=true; btn.innerHTML='<span class="spin"></span>OpenStreetMap에서 찾는 중';
  try{
    const near=around(sm,400), far=around(sm,1500);
    const q=`[out:json][timeout:40];(nwr(${near})[amenity~"^(restaurant|fast_food|cafe|food_court|drinking_water|toilets)$"];nwr(${near})[shop~"^(convenience|supermarket|bakery)$"];nwr(${far})[tourism~"^(hotel|motel|guest_house|hostel|camp_site)$"];);out center tags;`;
    const j=await overpass(q);
    const fine=samples(a,b,100);
    const items=j.elements.map(e=>{
      const p=e.type==='node'?[e.lat,e.lon]:[e.center.lat,e.center.lon];
      let bd=1e12, bk=a; for(const s of fine){ const d=hav(s.p,p); if(d<bd){bd=d;bk=s.d;} }
      const t=e.tags||{};
      const name=t.name||t['name:ko']||({drinking_water:'식수대',toilets:'화장실'}[t.amenity])||({convenience:'편의점',supermarket:'마트',bakery:'빵집'}[t.shop])||(t.cuisine?`식당(${t.cuisine})`:'이름 없음');
      return {name, cat:catOf(t), p, at:bk, off:bd, kind:t.cuisine||t.shop||t.tourism||t.amenity||''};
    }).sort((x,y)=>x.at-y.at);
    cache.food[k]=items; drawFood(); renderFood();
    if(!items.length) toast('OpenStreetMap에 등록된 곳이 없습니다. 카카오맵·네이버지도 버튼을 써보세요',4500);
  }catch(e){ toast('주변 검색 실패: '+e.message,4500); }
  finally{ btn.disabled=false; btn.textContent='이 구간 주변 다시 찾기'; }
}
function renderFood(){
  const items=cache.food[S.route?key():''];
  if(!items){ $('foodList').innerHTML='<p class="note">오늘 구간 경로 400m 안의 식당·편의점, 1.5km 안의 숙소를 찾습니다.</p>'; return; }
  const f=items.filter(i=>foodCat==='all'||i.cat===foodCat);
  const [a]=dayRange(S.day);
  $('foodList').innerHTML = f.length ? f.map((i,n)=>`<div class="poi"><i style="background:${CAT[i.cat][1]}"></i><div><b>${esc(i.name)}</b><small>${CAT[i.cat][0]} · 출발 후 ${km(i.at-a)}km · 경로에서 ${Math.round(i.off)}m</small></div><a href="https://map.kakao.com/link/map/${encodeURIComponent(i.name)},${i.p[0].toFixed(6)},${i.p[1].toFixed(6)}" target="_blank" rel="noopener">지도</a></div>`).join('') : '<p class="note">이 종류는 찾지 못했습니다.</p>';
  $('foodList').querySelectorAll('.poi').forEach((el,n)=>el.querySelector('div').addEventListener('click',()=>{ map.setView(f[n].p,17); toggleSheet(false); }));
}
function drawFood(){
  lyr.poi.clearLayers();
  for(const i of cache.food[key()]||[]){ if(foodCat!=='all'&&i.cat!==foodCat) continue; L.circleMarker(i.p,{radius:6,color:'#fff',weight:2,fillColor:CAT[i.cat][1],fillOpacity:1}).bindPopup(`<b>${esc(i.name)}</b><br>${CAT[i.cat][0]}`).addTo(lyr.poi); }
}

/* ---------- 위험도 ---------- */
function classify(t){
  const hw=t.highway, sac=t.sac_scale||'', sw=(t.sidewalk||t['sidewalk:both']||'').toLowerCase();
  const hasSide = sw && !['no','none','separate'].includes(sw) || t.foot==='designated';
  if(hw==='path'||hw==='track'||hw==='bridleway'){
    if(/demanding|alpine/.test(sac)) return [2,'험한 산길(등산로)'];
    if(sac==='mountain_hiking') return [2,'산길(등산로)'];
    if(hw==='track') return [1,'임도·비포장 길'];
    return [1,'오솔길·산책로'];
  }
  if(hw==='steps') return [1,'계단'];
  if(hw==='trunk'||hw==='trunk_link') return hasSide?[1,'국도(인도 있음)']:[2,'국도 갓길(인도 없음)'];
  if(hw==='primary'||hw==='primary_link') return hasSide?[0,'큰길(인도 있음)']:[2,'큰 차도(인도 정보 없음)'];
  if(hw==='secondary'||hw==='secondary_link') return hasSide?[0,'차도(인도 있음)']:[1,'지방도(인도 정보 없음)'];
  if(t.tunnel==='yes') return [2,'터널'];
  return [0,''];
}
async function loadRisk(){
  if(!S.route){ toast('먼저 경로를 만들어주세요'); return; }
  const k=key(), [a,b]=dayRange(S.day), btn=$('loadRisk');
  btn.disabled=true;
  try{
    btn.innerHTML='<span class="spin"></span>고도 받는 중';
    const n=Math.min(100,Math.max(10,Math.ceil((b-a)/200)));
    const es=samples(a,b,(b-a)/(n-1)).slice(0,100);
    const ej=await getJSON(`https://api.open-meteo.com/v1/elevation?latitude=${es.map(s=>s.p[0].toFixed(5)).join(',')}&longitude=${es.map(s=>s.p[1].toFixed(5)).join(',')}`);
    const ev=ej.elevation||[];
    btn.innerHTML='<span class="spin"></span>길 종류 확인 중';
    const sm=samples(a,b,300);
    const j=await overpass(`[out:json][timeout:50];way(${around(sm,25)})[highway~"^(trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|unclassified|residential|service|path|track|footway|pedestrian|cycleway|steps|bridleway|living_street)$"];out tags geom;`);
    const lat0=(pointAt(a)[0]+pointAt(b)[0])/2;
    const ways=j.elements.filter(w=>w.geometry).map(w=>{ const g=w.geometry.map(q=>xy([q.lat,q.lon],lat0)); let x0=1e12,y0=1e12,x1=-1e12,y1=-1e12; for(const [x,y] of g){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);} return {g,bb:[x0-30,y0-30,x1+30,y1+30],c:classify(w.tags||{}),t:w.tags||{}}; });
    const fine=samples(a,b,50);
    let ascent=0; for(let i=1;i<ev.length;i++) if(ev[i]>ev[i-1]) ascent+=ev[i]-ev[i-1];
    const seg=[];
    for(const s of fine){
      const p=xy(s.p,lat0);
      let bd=22, bc=[0,'']; // 22m 안의 가장 가까운 길
      for(const w of ways){ if(p[0]<w.bb[0]||p[0]>w.bb[2]||p[1]<w.bb[1]||p[1]>w.bb[3]) continue; for(let i=1;i<w.g.length;i++){ const d=segD(p,w.g[i-1],w.g[i]); if(d<bd){bd=d;bc=w.c;} } }
      let sev=bc[0], lab=bc[1];
      // 경사
      const ei=Math.min(es.length-2,Math.max(0,es.findIndex(e=>e.d>s.d)-1));
      if(ev.length>ei+1){ const g=Math.abs(ev[ei+1]-ev[ei])/((es[ei+1].d-es[ei].d)||1)*100; const gs=g>=15?2:g>=8?1:0; if(gs>sev){sev=gs; lab=g>=15?`급경사(약 ${Math.round(g)}%)`:`경사(약 ${Math.round(g)}%)`;} else if(gs&&lab) lab+=` · 경사 ${Math.round(g)}%`; }
      seg.push({d:s.d,p:s.p,sev,lab});
    }
    // 위험 구간 묶기
    const hots=[], sevKm=[0,0,0];
    for(let i=0;i<seg.length-1;i++) sevKm[seg[i].sev]+=(seg[i+1].d-seg[i].d)/1000;
    let cur=null;
    for(let i=0;i<seg.length;i++){ const s=seg[i];
      if(cur&&s.sev===cur.sev&&s.lab.split(' · ')[0]===cur.lab.split(' · ')[0]){ cur.b=s.d; continue; }
      if(cur&&cur.sev>0&&cur.b-cur.a>=150) hots.push(cur);
      cur={a:s.d,b:s.d,sev:s.sev,lab:s.lab};
    }
    if(cur&&cur.sev>0&&cur.b-cur.a>=150) hots.push(cur);
    const mid=pointAt((a+b)/2), sn=sun(mid[0],mid[1]), arr=startMin()+walkMin(b-a);
    cache.risk[k]={seg,hots,sevKm,ascent,minE:Math.min(...ev),maxE:Math.max(...ev),night:arr>sn.set-30,set:sn.set,arr,ways:ways.length};
    drawRisk(cache.risk[k]); renderRisk(); renderDay();
  }catch(e){ toast('위험도 분석 실패: '+e.message,4500); }
  finally{ btn.disabled=false; btn.textContent='이 구간 다시 분석'; }
}
function drawRisk(r){
  lyr.risk.clearLayers();
  let run=[r.seg[0].p], sev=r.seg[0].sev;
  const flush=()=>{ if(run.length>1) L.polyline(run,{color:SEV_COL[sev],weight:7,opacity:.95}).addTo(lyr.risk); };
  for(let i=1;i<r.seg.length;i++){ run.push(r.seg[i].p); if(r.seg[i].sev!==sev){ flush(); run=[r.seg[i].p]; sev=r.seg[i].sev; } }
  flush();
}
function renderRisk(){
  const r=S.route&&cache.risk[key()];
  if(!r){ $('riskOut').innerHTML='<p class="note">경로를 50m 단위로 나눠 산길(등산로·임도), 인도 없는 차도, 급경사, 계단, 일몰 후 걷기를 표시합니다.</p>'; return; }
  const t=r.sevKm[0]+r.sevKm[1]+r.sevKm[2]||1, [a]=dayRange(S.day);
  $('riskOut').innerHTML=`
    <div class="bar">${r.sevKm.map((v,i)=>`<div style="width:${(v/t*100).toFixed(1)}%;background:${SEV_COL[i]}"></div>`).join('')}</div>
    <div class="kv">
      <div><small>위험</small><b>${r.sevKm[2].toFixed(1)}km</b></div>
      <div><small>주의</small><b>${r.sevKm[1].toFixed(1)}km</b></div>
      <div><small>오르막 합계</small><b>${Math.round(r.ascent)}m</b></div>
      <div><small>고도</small><b>${Math.round(r.minE)}–${Math.round(r.maxE)}m</b></div>
    </div>
    ${r.night?`<div class="warn bad">일몰 ${hm(r.set)}, 도착 예상 ${hm(r.arr)}. 어두워진 뒤 걷는 구간이 생깁니다.</div>`:''}
    ${r.hots.length?r.hots.map((h,n)=>`<button class="hot" data-n="${n}"><i style="background:${SEV_COL[h.sev]}"></i><span>${esc(h.lab||'주의')}</span><small>${km(h.a-a)}–${km(h.b-a)}km</small></button>`).join(''):'<p class="note">150m 넘게 이어지는 주의·위험 구간은 없습니다.</p>'}
    <p class="note">근거: OpenStreetMap 길 정보 ${r.ways}개와 Open-Meteo 고도. 한국은 인도(sidewalk) 정보가 거의 없어 큰 차도는 보수적으로 위험 처리합니다. 실제 현장과 다를 수 있습니다.</p>`;
  $('riskOut').querySelectorAll('.hot').forEach(el=>el.addEventListener('click',()=>{ const h=r.hots[+el.dataset.n]; map.fitBounds(L.polyline(slice(h.a,Math.max(h.b,h.a+50))).getBounds(),{maxZoom:17,paddingBottomRight:[0,sheetH()]}); }));
}

/* ---------- 위치 ---------- */
function locate(){
  if(!navigator.geolocation){ toast('이 브라우저는 위치를 지원하지 않습니다'); return; }
  if(watchId!==null){ if(pos) map.setView(pos,16); return; }
  $('locBtn').classList.add('on'); toast('위치 확인 중…');
  let first=true;
  watchId=navigator.geolocation.watchPosition(g=>{
    pos=[g.coords.latitude,g.coords.longitude];
    lyr.me.clearLayers();
    L.circle(pos,{radius:g.coords.accuracy,weight:0,fillColor:'#1c7ed6',fillOpacity:.12}).addTo(lyr.me);
    L.marker(pos,{icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(lyr.me);
    if(first){ map.setView(pos,15); first=false; }
    if(S.route&&S.followDay){ const nr=nearestOnRoute(pos); if(nr.off<300){ const d=Math.min(nDays(),Math.floor(nr.d/(S.perDay*1000))+1); if(d!==S.day){ S.day=d; save(); drawDay(false); } } }
    if(pickMode==='meA'){ S.custom.a=pos; pickMode=null; save(); showCustom(); }
    render();
  },e=>{ $('locBtn').classList.remove('on'); watchId=null; toast(e.code===1?'위치 권한이 꺼져 있습니다. 설정 > 개인정보 보호 > 위치 서비스 > Safari 웹사이트를 켜주세요':'위치를 못 잡았습니다',5000); },{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
}

/* ---------- 직접 지정 ---------- */
function showCustom(){
  const c=S.preset==='custom';
  $('customBox').classList.toggle('hide',!c); $('customTxt').classList.toggle('hide',!c);
  lyr.pick.clearLayers();
  if(!c) return;
  if(S.custom.a) L.marker(S.custom.a,{icon:pin('a')}).addTo(lyr.pick);
  if(S.custom.b) L.marker(S.custom.b,{icon:pin('b')}).addTo(lyr.pick);
  const f=p=>p?`${p[0].toFixed(4)}, ${p[1].toFixed(4)}`:'미지정';
  $('customTxt').textContent=`출발 ${f(S.custom.a)} · 도착 ${f(S.custom.b)}${pickMode?' — 지도를 누르세요':''}`;
}
map.on('click',e=>{
  if(pickMode!=='a'&&pickMode!=='b') return;
  S.custom[pickMode]=[e.latlng.lat,e.latlng.lng]; pickMode=null; save(); showCustom(); toggleSheet(true);
});
map.on('moveend',()=>{ const c=map.getCenter(); $('kakaoNear').href=`kakaomap://search?q=${encodeURIComponent('식당')}&p=${c.lat.toFixed(5)},${c.lng.toFixed(5)}`; });

/* ---------- 시트 / 탭 ---------- */
function toggleSheet(open){ const s=$('sheet'); s.classList.toggle('closed', open===undefined?!s.classList.contains('closed'):!open); setTimeout(()=>{ document.documentElement.style.setProperty('--sheetH',sheetH()+'px'); map.invalidateSize(); },260); }
$('grab').addEventListener('click',()=>toggleSheet());
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));
  document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('on',p.id==='p-'+b.dataset.t));
  toggleSheet(true);
  if(b.dataset.t==='food') renderFood();
  if(b.dataset.t==='risk') renderRisk();
}));
$('foodFilter').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; foodCat=b.dataset.c; $('foodFilter').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); renderFood(); if(S.route) drawFood(); });
$('days').addEventListener('click',e=>{ const b=e.target.closest('.dayrow'); if(b){ S.followDay=false; setDay(+b.dataset.d); } });
$('prevDay').addEventListener('click',()=>{ S.followDay=false; setDay(S.day-1); renderFood(); renderRisk(); });
$('nextDay').addEventListener('click',()=>{ S.followDay=false; setDay(S.day+1); renderFood(); renderRisk(); });
$('build').addEventListener('click',build);
$('loadFood').addEventListener('click',loadFood);
$('loadRisk').addEventListener('click',loadRisk);
$('locBtn').addEventListener('click',()=>{ S.followDay=true; locate(); });
$('pickA').addEventListener('click',()=>{ pickMode='a'; showCustom(); toggleSheet(false); toast('지도에서 출발 지점을 누르세요'); });
$('pickB').addEventListener('click',()=>{ pickMode='b'; showCustom(); toggleSheet(false); toast('지도에서 도착 지점을 누르세요'); });
$('meA').addEventListener('click',()=>{ if(pos){ S.custom.a=pos; save(); showCustom(); } else { pickMode='meA'; locate(); } });
$('preset').innerHTML=PRESETS.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
$('preset').value=S.preset;
$('preset').addEventListener('change',e=>{ S.preset=e.target.value; save(); showCustom(); });
for(const [id,k,min,max] of [['perDay','perDay',5,60],['pace','pace',2,7]]){ $(id).value=S[k]; $(id).addEventListener('change',e=>{ const v=Math.max(min,Math.min(max,+e.target.value||S[k])); e.target.value=v; S[k]=v; save(); if(S.route){ S.day=Math.min(S.day,nDays()); drawRoute(); drawDay(false); render(); } }); }
$('startT').value=S.startT; $('startT').addEventListener('change',e=>{ S.startT=e.target.value||'08:00'; save(); render(); });

/* ---------- 시작 ---------- */
showCustom();
if(S.route){ drawRoute(); drawDay(true); }
render();
document.documentElement.style.setProperty('--sheetH',sheetH()+'px');
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
}
