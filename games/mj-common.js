/* 麻雀の共通部品 (2人聴牌勝負などで使う)
   - 追加役・最大翻の判定 judgeFull (既存の MJ.YAKU / MJ.judgeOne はそのまま使い、なぜきり道場の採点は変えない)
   - ドラ・赤5・点数表・牌インスタンス(0..135)
   - 卓テーマ(色をここに集めて差し替えやすくする)とボタン描画
   index.html の MJ エンジンの後、boot() の前に読み込む (ふつうの script。トップレベルの const を共有) */
const MJX=(()=>{
  const HON=MJ.HONOR,YAO=MJ.YAOCHU;
  const isTerm=t=>t<HON&&(t%9===0||t%9===8);
  const isDragon=t=>t>=31;
  const runHasEnd=s=>s.tile%9===0||s.tile%9===6;          // 123 / 789
  const setYao=s=>s.type==='run'?runHasEnd(s):YAO[s.tile];   // 么九牌を含む面子
  const setTerm=s=>s.type==='run'?runHasEnd(s):isTerm(s.tile);
  const runs=d=>d.sets.filter(s=>s.type==='run').map(s=>s.tile).sort((a,b)=>a-b);
  const tris=d=>d.sets.filter(s=>s.type==='tri').map(s=>s.tile);
  const inRun=(d,t)=>d.sets.some(s=>s.type==='run'&&t>=s.tile&&t<=s.tile+2);
  function ankou(d,ctx){ // 暗刻の数。ロンで刻子が完成した時は明刻(順子・雀頭にも取れるなら暗刻のまま)
    let n=tris(d).length;
    if(!ctx.tsumo&&tris(d).includes(ctx.winTile)&&d.pair!==ctx.winTile&&!inRun(d,ctx.winTile))n--;
    return n;
  }
  function tilesOf(ctx){const a=[];for(let t=0;t<34;t++)if(ctx.hand[t]>0)a.push(t);return a;}
  /* 追加役 (門前前提。翻は門前の値)。test(ctx,d) で成立判定 */
  const EXTRA_YAKU=[
    {name:'三色同順',han:2,test:(c,d)=>{const r=runs(d);for(let n=0;n<7;n++)
      if(r.includes(n)&&r.includes(n+9)&&r.includes(n+18))return true;return false;}},
    {name:'一気通貫',han:2,test:(c,d)=>{const r=runs(d);for(const b of[0,9,18])
      if(r.includes(b)&&r.includes(b+3)&&r.includes(b+6))return true;return false;}},
    {name:'混全帯么九',han:2,test:(c,d)=>!d.chiitoi&&d.sets.every(setYao)&&YAO[d.pair]&&
      runs(d).length>0&&tilesOf(c).some(t=>t>=HON)},
    {name:'純全帯么九',han:3,test:(c,d)=>!d.chiitoi&&d.sets.every(setTerm)&&isTerm(d.pair)&&runs(d).length>0},
    {name:'三暗刻',han:2,test:(c,d)=>!d.chiitoi&&ankou(d,c)===3},
    {name:'小三元',han:2,test:(c,d)=>!d.chiitoi&&tris(d).filter(isDragon).length===2&&isDragon(d.pair)},
    {name:'混老頭',han:2,test:c=>{const a=tilesOf(c);return a.every(t=>YAO[t])&&a.some(t=>t>=HON)&&a.some(t=>t<HON);}},
    {name:'二盃口',han:3,test:(c,d)=>{if(d.chiitoi)return false;const r=runs(d);
      return r.length===4&&r[0]===r[1]&&r[2]===r[3];}},
    {name:'三色同刻',han:2,test:(c,d)=>{const t=tris(d);for(let n=0;n<9;n++)
      if(t.includes(n)&&t.includes(n+9)&&t.includes(n+18))return true;return false;}},
  ];
  const YAKUMAN=[ // 役満 (国士は分解を使わず別判定)
    {name:'四暗刻',test:(c,d)=>!d.chiitoi&&ankou(d,c)===4},
    {name:'大三元',test:(c,d)=>!d.chiitoi&&tris(d).filter(isDragon).length===3},
    {name:'字一色',test:c=>tilesOf(c).every(t=>t>=HON)},
  ];
  function isKokushi(h){
    let pair=0,sum=0;
    for(let t=0;t<34;t++){sum+=h[t];if(h[t]&&!YAO[t])return false;if(h[t]>=2)pair++;}
    for(let t=0;t<34;t++)if(YAO[t]&&!h[t])return false;
    return sum===14&&pair===1;
  }
  /* 和了形(14枚 ctx.hand)の最大翻。ctx: {hand,winTile,riichi,seatWind,roundWind,doraTiles[],red}
     戻り値 {han,yaku:[{name,han}],yakuman,doraHan,redHan} (リーチ・ドラ・赤を含む。裏ドラは含めない) */
  function judgeFull(ctx){
    const c=Object.assign({menzen:true,tsumo:false,melds:[]},ctx);
    const doraHan=doraCount(c.hand,c.doraTiles||[]),redHan=c.red||0;
    const dora=(arr,han)=>{if(doraHan)arr.push({name:'ドラ',han:doraHan});if(redHan)arr.push({name:'赤ドラ',han:redHan});
      return han+doraHan+redHan;};
    if(isKokushi(c.hand))return {han:13,yaku:[{name:'国士無双',han:13}],yakuman:true,doraHan:0,redHan:0};
    let best=null;
    for(const d of MJ.decompose(c.hand,0)){
      const ym=YAKUMAN.filter(y=>y.test(c,d));
      if(ym.length){
        const r={han:13*ym.length,yaku:ym.map(y=>({name:y.name,han:13})),yakuman:true,doraHan:0,redHan:0,decomp:d};
        if(!best||!best.yakuman||r.han>best.han)best=r;
        continue;
      }
      if(best&&best.yakuman)continue;
      const extra=EXTRA_YAKU.filter(y=>y.test(c,d));
      const names=new Set(extra.map(y=>y.name));
      const yaku=[];let han=0;
      for(const y of MJ.YAKU){
        if(y.name==='一盃口'&&names.has('二盃口'))continue;
        if(MJ.judgeOne(y,c,d)){yaku.push({name:y.name,han:y.han});han+=y.han;}
      }
      for(const y of extra){
        if(y.name==='混全帯么九'&&(names.has('純全帯么九')||names.has('混老頭')))continue;
        yaku.push({name:y.name,han:y.han});han+=y.han;
      }
      han=dora(yaku,han);
      if(!best||han>best.han)best={han,yaku,yakuman:false,doraHan,redHan,decomp:d};
    }
    return best||{han:0,yaku:[],yakuman:false,doraHan:0,redHan:0};
  }
  function doraCount(h,doraTiles){let n=0;for(const t of doraTiles)n+=h[t]||0;return n;}
  const isMangan=r=>!!r&&(r.yakuman||r.han>=4); // 4翻以上を満貫とする(符は数えない)
  function limitName(han,yakuman){
    if(yakuman||han>=13)return '役満';if(han>=11)return '三倍満';if(han>=8)return '倍満';
    if(han>=6)return '跳満';if(han>=4)return '満貫';return '';
  }
  function scoreValue(han,dealer,yakuman){ // 満貫未満は 1000×2^(翻-1) の目安(17手勝負では使わない)
    const base=(yakuman||han>=13)?32000:han>=11?24000:han>=8?16000:han>=6?12000:han>=4?8000:1000*(1<<Math.max(0,han-1));
    return dealer?Math.ceil(base*1.5/100)*100:base;
  }
  /* 牌インスタンス: id 0..135, 牌種 t=id>>2。赤5は 5萬・5筒・5索 の k=0 */
  const tileOf=id=>id>>2;
  const isRed=id=>(id&3)===0&&(id>>2)<HON&&(id>>2)%9===4;
  function counts(ids){const h=new Array(34).fill(0);for(const id of ids)if(id!=null)h[id>>2]++;return h;}
  const redCount=ids=>ids.reduce((n,id)=>n+(id!=null&&isRed(id)?1:0),0);
  const sortIds=ids=>ids.slice().sort((a,b)=>a-b||0);
  /* 卓テーマ: 色はここに集める。サイト全体の背景が決まったら THEMES を変えるだけで追従 */
  const THEMES={
    night:{bg:['#1b2745','#0c1322'],rim:'#33467a',panel:'rgba(255,255,255,.07)',line:'rgba(255,255,255,.12)',
      text:'#eef2ff',sub:'#a9b6db',accent:'#ffd23f',danger:'#ff6b81',good:'#7cf2a4',btn:'#3d5fa8',btnOff:'#3a4258'},
  };
  const tableCache=new Map();
  function drawTable(g,W,H,id){
    const th=THEMES[id]||THEMES.night,key=id+':'+W+'x'+H;
    let cv=tableCache.get(key);
    if(!cv&&typeof document!=='undefined'){
      cv=document.createElement('canvas');cv.width=W;cv.height=H;
      const c=cv.getContext('2d'),grd=c.createRadialGradient(W/2,H*.45,40,W/2,H*.45,H*.75);
      grd.addColorStop(0,th.bg[0]);grd.addColorStop(1,th.bg[1]);
      c.fillStyle=grd;c.fillRect(0,0,W,H);
      c.strokeStyle=th.rim;c.lineWidth=2;rr(c,6,6,W-12,H-12,18);c.stroke();
      tableCache.set(key,cv);
    }
    if(cv)g.drawImage(cv,0,0,W,H);else{g.fillStyle=th.bg[1];g.fillRect(0,0,W,H);}
    return th;
  }
  const hit=(b,x,y)=>!!b&&x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
  function drawBtn(g,b,label,th,o){
    o=o||{};
    g.save();if(o.off)g.globalAlpha*=.55;
    rr(g,b.x,b.y,b.w,b.h,Math.min(12,b.h/2));
    g.fillStyle=o.col||(o.off?th.btnOff:th.btn);g.fill();
    if(o.sel){g.strokeStyle=th.accent;g.lineWidth=2.5;g.stroke();}
    g.fillStyle=o.textCol||'#fff';g.font=`800 ${o.size||14}px ${FONT}`;
    g.textAlign='center';g.textBaseline='middle';g.fillText(label,b.x+b.w/2,b.y+b.h/2+1);
    g.restore();
  }
  function text(g,s,x,y,size,col,align,weight,maxW){ // maxW: はみ出す時は横に縮める
    g.fillStyle=col;g.font=`${weight||700} ${size}px ${FONT}`;
    g.textAlign=align||'left';g.textBaseline='middle';if(maxW)g.fillText(s,x,y,maxW);else g.fillText(s,x,y);
  }
  /* 打牌音(麻雀ゲーム共通): 短い「カチッ」。A は ctx.audio */
  function dahai(A){A.noise({type:'bandpass',f:2400,dur:.05,vol:.28,q:2.5});A.tone({f:210,f2:110,type:'triangle',dur:.07,vol:.14});}
  return {EXTRA_YAKU,YAKUMAN,isKokushi,judgeFull,doraCount,isMangan,limitName,scoreValue,
    tileOf,isRed,counts,redCount,sortIds,THEMES,drawTable,hit,drawBtn,text,dahai};
})();

/* ---- 追加役・点数の selftest ---- */
function runMjxTests(){
  const {ck,done}=makeTest('mj-common');
  const P=MJ.parse;
  const J=(s,w,o)=>MJX.judgeFull(Object.assign({hand:P(s),winTile:w,riichi:true,seatWind:27,roundWind:27},o||{}));
  const has=(r,n)=>r.yaku.some(y=>y.name===n);
  {const r=J('123m123p123s45699m',8);ck('sanshoku',has(r,'三色同順'));}
  {const r=J('123456789m11p789s',9);ck('ittsu',has(r,'一気通貫'));}
  {const r=J('123m789p123999s11z',27);ck('chanta',has(r,'混全帯么九')&&!has(r,'純全帯么九'));}
  {const r=J('123789m11p789789s',9);ck('junchan-excludes-chanta',has(r,'純全帯么九')&&!has(r,'混全帯么九'));}
  {const r=J('112233m445566p55s',13);ck('ryanpeiko-excludes-iipeiko',has(r,'二盃口')&&!has(r,'一盃口'));}
  {const r=J('111m555p999s23455s',22);ck('sananko-ron-on-run',has(r,'三暗刻'));}
  {const r=J('111m555p999s23488s',26);ck('sananko-ron-shanpon-is-not',!has(r,'三暗刻'));}
  {const r=J('555m555p555s23488s',20);ck('sanshoku-doko',has(r,'三色同刻'));}
  {const r=J('555666z77z123m456p',0);ck('shosangen',has(r,'小三元')&&has(r,'役牌(白)')&&has(r,'役牌(發)'));}
  {const r=J('111999m11p999s111z',27);ck('honroto',has(r,'混老頭')&&!has(r,'混全帯么九'));}
  {const r=J('19m19p19s1234567z1m',0);ck('kokushi',r.yakuman&&r.han===13);}
  {const r=J('111222m333p444s55z',27+4);ck('suanko-tanki',r.yakuman&&has(r,'四暗刻'));}
  {const r=J('234m345p45667888s',23,{doraTiles:[23,23]});ck('dora-double-counted',r.doraHan===4);}
  {const r=J('234m345p45667888s',23,{red:2});ck('red-count',r.redHan===2&&has(r,'赤ドラ'));}
  {const r=J('234m345p45667888s',23);ck('riichi-tanyao-pinfu',has(r,'リーチ')&&has(r,'断幺九')&&has(r,'平和')&&r.han===3);}
  ck('mangan-4han',MJX.isMangan({han:4})&&!MJX.isMangan({han:3}));
  ck('score-table',MJX.scoreValue(4,false)===8000&&MJX.scoreValue(6,false)===12000&&MJX.scoreValue(8,false)===16000&&
    MJX.scoreValue(11,false)===24000&&MJX.scoreValue(13,false)===32000&&MJX.scoreValue(4,true)===12000&&MJX.scoreValue(1,false,true)===32000);
  ck('red-ids',MJX.isRed(4*4)&&MJX.isRed((13)*4)&&MJX.isRed(22*4)&&!MJX.isRed(4*4+1)&&!MJX.isRed(31*4));
  ck('red-count-ids',MJX.redCount([16,17,52,88])===3);
  return done();
}
SELFTESTS.push(runMjxTests);
