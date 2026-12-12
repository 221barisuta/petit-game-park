/* テンパイ17手勝負: ロジック(UI非依存の純関数)
   2人がそれぞれ34枚から13枚の聴牌(満貫以上の待ちが1つ以上)を作り、残りから交互に17枚ずつ切り合う。
   - 待ちは (牌種, 赤かどうか) ごとに翻を出す。リーチ1翻＋役＋表ドラ＋赤。裏ドラは条件に入れない
   - フリテン: 自分の待ち牌を切る / 相手の待ち牌を見逃す で、その局はロン不可
   - 候補づくり(手づくりアシストとCPUで共通): 完成形を列挙→見込み翻の高い順に1枚抜いて聴牌形→待ちを全評価 */
const M17_SEAT=[27,28];      // 親=東 / 子=南
const M17_ROUND_WIND=27;
const M17_ASSIST_YAKU=[      // 手づくりアシストの役一覧 [表示名, 判定に使う役名...]
  ['タンヤオ',['断幺九']],['平和',['平和']],['役牌',['役牌(白)','役牌(發)','役牌(中)','場風牌','自風牌']],
  ['三色同順',['三色同順']],['一気通貫',['一気通貫']],['チャンタ',['混全帯么九']],['純チャン',['純全帯么九']],
  ['三暗刻',['三暗刻','四暗刻']],['対々和',['対々和']],['七対子',['七対子']],['混一色',['混一色']],['清一色',['清一色']],
  ['小三元',['小三元','大三元']],['混老頭',['混老頭']],['二盃口',['二盃口']],['三色同刻',['三色同刻']],['国士無双',['国士無双']],
];
const m17Now=()=>(typeof performance!=='undefined'?performance.now():Date.now());

function m17Ctx(R,p){return {seatWind:M17_SEAT[p===R.dealer?0:1],roundWind:M17_ROUND_WIND,doraTiles:[mj4DoraOf(R.doraIndicator>>2)]};}

/* 配牌: 136枚(赤5×3)を混ぜて34枚ずつ。残りからドラ表示牌と裏ドラ表示牌 */
function m17Deal(rng){
  const ids=[];for(let i=0;i<136;i++)ids.push(i);
  for(let i=135;i>0;i--){const j=Math.floor(rng()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
  return {pools:[MJX.sortIds(ids.slice(0,34)),MJX.sortIds(ids.slice(34,68))],doraIndicator:ids[68],uraIndicator:ids[69]};
}

/* 13枚(牌インスタンス)の待ちを評価: {tenpai, waits:[{tile,red,han,yaku,yakuman,mangan}], mangan} */
function m17EvaluateCounts(h13,red,redTypesHeld,ctx){
  const waits=[];
  for(const t of MJ.winTiles(h13,0)){
    h13[t]++;
    const five=t<27&&t%9===4;
    const variants=five&&!redTypesHeld.includes(t)?[false,true]:[false];
    for(const v of variants){
      const r=MJX.judgeFull({hand:h13,winTile:t,riichi:true,seatWind:ctx.seatWind,roundWind:ctx.roundWind,
        doraTiles:ctx.doraTiles,red:red+(v?1:0)});
      waits.push({tile:t,red:v,han:r.han,yaku:r.yaku,yakuman:r.yakuman,mangan:MJX.isMangan(r)});
    }
    h13[t]--;
  }
  return {tenpai:waits.length>0,waits,mangan:waits.some(w=>w.mangan)};
}
function m17Evaluate(ids13,ctx){
  const h=MJX.counts(ids13),reds=ids13.filter(id=>id!=null&&MJX.isRed(id)).map(id=>id>>2);
  return m17EvaluateCounts(h,reds.length,reds,ctx);
}
/* 待ち(牌種,赤)の「相手が持ちうる残り枚数」: 自分の34枚と見えている牌(ドラ表示・河)を除く */
function m17Left(w,pool,seen){
  const mine=new Set(pool.concat(seen||[]));let n=0;
  for(let k=0;k<4;k++){const id=w.tile*4+k;if(!mine.has(id)&&MJX.isRed(id)===w.red)n++;}
  return n;
}
/* 残り21枚に自分の待ち牌が5枚以上 → 17枚切ると必ずどれかを切る(必ずフリテン) */
function m17ForcedFuriten(rest,waits){
  const ts=new Set(waits.map(w=>w.tile));return rest.filter(id=>id!=null&&ts.has(id>>2)).length>=5;
}
/* 13枚の牌種カウント→実際の牌インスタンス(赤5は手牌に優先して入れる) */
function m17PickIds(pool,h13){
  const need=h13.slice(),hand=[],rest=[];
  const order=pool.slice().sort((a,b)=>(MJX.isRed(b)-MJX.isRed(a))||(a-b));
  for(const id of order){const t=id>>2;if(need[t]>0){need[t]--;hand.push(id);}else rest.push(id);}
  return {hand:MJX.sortIds(hand),rest:MJX.sortIds(rest)};
}

/* ---- 候補づくり ---- */
const M17_SETS=(()=>{const s=[];for(let t=0;t<34;t++)s.push([t,t,t]);
  for(let t=0;t<27;t++)if(t%9<=6)s.push([t,t+1,t+2]);return s;})();
/* 34枚(枚数P)から「13枚の聴牌形+和了牌w」の組を列挙。14枚の完成形のうち自分の牌にない牌は高々1枚(=和了牌)
   戻り値 Map(13枚キー → {h13, ws:Set(和了牌)}) */
function m17Shapes(P){
  const out=new Map(),c=new Array(34).fill(0);let def=0; // def=自分の牌を超えて使った枚数
  const put=(ts,d)=>{for(const t of ts){if(d>0){if(c[t]>=P[t])def++;c[t]++;}else{c[t]--;if(c[t]>=P[t])def--;}}};
  const emit=()=>{
    const ws=[];
    if(def===1){let w=-1;for(let t=0;t<34;t++)if(c[t]>P[t])w=t;ws.push(w);}
    else for(let t=0;t<34;t++)if(c[t])ws.push(t);
    for(const w of ws){
      if(c[w]>4)continue;
      c[w]--;const k=c.join(',');
      let e=out.get(k);if(!e){e={h13:c.slice(),ws:new Set()};out.set(k,e);}
      e.ws.add(w);c[w]++;
    }
  };
  const fits=ts=>{let d=def;const tmp={};for(const t of ts){tmp[t]=(tmp[t]||0)+1;if(c[t]+tmp[t]>4)return false;if(c[t]+tmp[t]>P[t])d++;}return d<=1;};
  (function rec(i,k){
    if(k===4){
      for(let t=0;t<34;t++){if(!fits([t,t]))continue;put([t,t],1);emit();put([t,t],-1);}
      return;
    }
    for(let j=i;j<M17_SETS.length;j++){const s=M17_SETS[j];if(!fits(s))continue;put(s,1);rec(j,k+1);put(s,-1);}
  })(0,0);
  // 七対子: 6組以上の対子+(7組目 or 単騎)
  const prs=[],singles=[];for(let t=0;t<34;t++){if(P[t]>=2)prs.push(t);else if(P[t]===1)singles.push(t);}
  const chi=(pairs,w)=>{const h=new Array(34).fill(0);pairs.forEach(t=>h[t]=2);h[w]--;const k=h.join(',');
    let e=out.get(k);if(!e){e={h13:h,ws:new Set()};out.set(k,e);}e.ws.add(w);};
  if(prs.length>=6)(function rec(i,ch){
    if(ch.length===6){for(const t of prs)if(!ch.includes(t))chi(ch.concat(t),t);for(const t of singles)chi(ch.concat(t),t);
      for(let t=0;t<34;t++)if(!P[t])chi(ch.concat(t),t);return;}
    for(let j=i;j<prs.length;j++){ch.push(prs[j]);rec(j+1,ch);ch.pop();}
  })(0,[]);
  // 国士: 么九13種のうち欠けが1種まで
  const yao=[];for(let t=0;t<34;t++)if(MJ.YAOCHU[t])yao.push(t);
  const miss=yao.filter(t=>!P[t]);
  if(miss.length<=1)for(const pr of yao){
    const h=new Array(34).fill(0);yao.forEach(t=>h[t]=1);h[pr]++;
    const lack=yao.filter(t=>h[t]>P[t]);
    if(lack.length>1)continue;
    for(const w of(lack.length?lack:yao.filter(t=>h[t]>0))){h[w]--;const k=h.join(',');
      let e=out.get(k);if(!e){e={h13:h.slice(),ws:new Set()};out.set(k,e);}e.ws.add(w);h[w]++;}
  }
  return out;
}
/* 配牌1回ぶんの候補エンジン。役ごとの候補は必要になった時に作ってキャッシュする */
function m17Engine(pool,ctx,seen){
  const P=MJX.counts(pool);
  const redIn=new Set(pool.filter(MJX.isRed).map(id=>id>>2)); // 自分が持っている赤5の牌種
  const shapes=[];
  for(const e of m17Shapes(P).values()){ // 見込み: 列挙で分かっている和了牌での最大翻(赤で上がれる余地は+1)
    const red=[...redIn].filter(t=>e.h13[t]>0).length;
    let est=0;const names=new Set();
    for(const w of e.ws){
      e.h13[w]++;
      const bonus=w<27&&w%9===4&&!redIn.has(w)?1:0;
      const r=MJX.judgeFull({hand:e.h13,winTile:w,riichi:true,seatWind:ctx.seatWind,roundWind:ctx.roundWind,doraTiles:ctx.doraTiles,red:red+bonus});
      e.h13[w]--;
      const han=r.yakuman?13:r.han;if(han>est)est=han;
      if(MJX.isMangan(r))r.yaku.forEach(y=>names.add(y.name));
    }
    if(est>=4)shapes.push({h13:e.h13,est,names,full:null});
  }
  shapes.sort((a,b)=>b.est-a.est);
  function full(s){ // 待ちをすべて評価(赤5は手牌に優先)
    if(s.full)return s.full;
    const {hand,rest}=m17PickIds(pool,s.h13);
    const ev=m17Evaluate(hand,ctx),mw=ev.waits.filter(w=>w.mangan);
    return s.full={hand,rest,ev,
      left:mw.reduce((n,w)=>n+m17Left(w,pool,seen),0),
      maxHan:ev.waits.reduce((m,w)=>Math.max(m,w.yakuman?13:w.han),0),
      forced:m17ForcedFuriten(rest,ev.waits),
      yaku:new Set(mw.flatMap(w=>w.yaku.map(y=>y.name)))};
  }
  const better=(a,b)=>(b.left>0)-(a.left>0)||(a.forced-b.forced)||b.left-a.left||b.maxHan-a.maxHan;
  const cache=new Map();
  function find(yakuIdx,want,budget){ // yakuIdx=-1 は役指定なし。見込みの高い順に評価して良い順に返す
    const names=yakuIdx>=0?M17_ASSIST_YAKU[yakuIdx][1]:null;
    let st=cache.get(yakuIdx);
    if(!st){st={i:0,list:[],done:false};cache.set(yakuIdx,st);}
    const until=m17Now()+(budget==null?150:budget);
    while(!st.done&&st.list.filter(s=>!s.forced&&s.left>0).length<want){
      if(st.i>=shapes.length){st.done=true;break;}
      if(st.list.length&&m17Now()>until)break;
      const s=shapes[st.i++];
      if(names&&!names.some(n=>s.names.has(n)))continue;
      const f=full(s);
      if(f.ev.mangan&&(!names||names.some(n=>f.yaku.has(n))))st.list.push(f);
    }
    st.list.sort(better);
    return st.list;
  }
  function nearest(){ // 満貫が作れない配牌: 翻が一番高い聴牌(なければ先頭13枚)
    let best=null;
    for(const e of [...m17Shapes(P).values()].slice(0,400)){
      const {hand,rest}=m17PickIds(pool,e.h13),ev=m17Evaluate(hand,ctx);
      const mh=ev.waits.reduce((m,w)=>Math.max(m,w.han),0);
      if(ev.tenpai&&(!best||mh>best.maxHan))best={hand,rest,ev,left:0,maxHan:mh,forced:m17ForcedFuriten(rest,ev.waits),yaku:new Set()};
    }
    return best||{hand:pool.slice(0,13),rest:pool.slice(13),ev:{tenpai:false,waits:[],mangan:false},left:0,maxHan:0,forced:false,yaku:new Set()};
  }
  return {count:shapes.length,find,nearest,
    // 作れる/作れない: 見込み(和了牌ごとの正確な翻)に役が入っている形があれば作れる
    available(yakuIdx){const names=M17_ASSIST_YAKU[yakuIdx][1];return shapes.some(s=>names.some(n=>s.names.has(n)));}};
}
/* 指定役(または指定なし)の候補を良い順に最大n個 */
function m17Candidates(pool,ctx,yakuIdx,n,seen){return m17Engine(pool,ctx,seen).find(yakuIdx==null?-1:yakuIdx,n||10,300).slice(0,n||10);}
function m17Swap(hand,rest,hi,ri){const h=hand.slice(),r=rest.slice();[h[hi],r[ri]]=[r[ri],h[hi]];
  return {hand:MJX.sortIds(h),rest:MJX.sortIds(r)};}

/* CPU の組み立て: 一番良い候補(満貫が無ければ一番近い聴牌) */
function m17CpuBuild(pool,ctx,seen,rng){
  const E=m17Engine(pool,ctx,seen),list=E.find(-1,3,300).filter(s=>!s.forced);
  if(list.length){const s=list[rng&&list.length>1&&rng()<.25?1:0];return {hand:s.hand,rest:s.rest,valid:true};}
  const s=E.nearest();return {hand:s.hand,rest:s.rest,valid:false};
}

/* ---- 切り合い ---- */
function m17NewRound(deal,dealer){
  return {pool:deal.pools,doraIndicator:deal.doraIndicator,uraIndicator:deal.uraIndicator,dealer,
    hand:[null,null],rest:[null,null],river:[[],[]],waits:[[],[]],valid:[false,false],furiten:[false,false],
    turn:dealer,turnNo:[0,0],end:null};
}
function m17Fix(R,p,hand,rest){ // 組み立て確定
  R.hand[p]=MJX.sortIds(hand);R.rest[p]=MJX.sortIds(rest);
  const ev=m17Evaluate(R.hand[p],m17Ctx(R,p));
  R.waits[p]=ev.waits;R.valid[p]=ev.mangan;
}
const m17IsWait=(R,p,t)=>R.waits[p].some(w=>w.tile===t);
function m17Discard(R,p,id){ // 自分の待ち牌を切るとフリテン。戻り値: 切った牌でフリテンになったか
  const i=R.rest[p].indexOf(id);if(i<0||R.turn!==p||R.end)return false;
  R.rest[p].splice(i,1);R.river[p].push(id);R.turnNo[p]++;
  const fu=!R.furiten[p]&&m17IsWait(R,p,id>>2);
  if(fu)R.furiten[p]=true;
  return fu;
}
/* 相手の捨て牌でロンできるか: 満貫以上の待ちに一致・フリテンでない・手が条件を満たしている */
function m17CheckRon(R,p,id){
  if(!R.valid[p]||R.furiten[p])return null;
  const t=id>>2,red=MJX.isRed(id);
  return R.waits[p].find(w=>w.tile===t&&w.red===red&&w.mangan)||null;
}
function m17Pass(R,p,id){ // ロンしなかった(できなかった)相手の捨て牌が自分の待ち牌なら見逃しフリテン
  if(m17IsWait(R,p,id>>2))R.furiten[p]=true;
  R.turn=1-R.turn;
  if(R.turnNo[0]>=17&&R.turnNo[1]>=17)R.end={type:'draw'};
}
function m17Ron(R,p,id,w){
  const h=MJX.counts(R.hand[p]);h[id>>2]++;
  const ura=w.yakuman?0:MJX.doraCount(h,[mj4DoraOf(R.uraIndicator>>2)]);
  const han=w.han+ura,pts=MJX.scoreValue(han,p===R.dealer,w.yakuman);
  R.end={type:'ron',winner:p,tile:id,wait:w,ura,han,pts,name:MJX.limitName(han,w.yakuman)};
  return R.end;
}
/* CPU の切り: 自分の待ち牌は残す→相手の現物→安全度(MJ_DANGER)→多く持っている牌 */
function m17CpuDiscard(R,p,rng){
  const q=1-p,rest=R.rest[p];
  const S={visible:new Array(34).fill(0),genbutsu:new Array(34).fill(false)};
  for(const id of R.river[q]){S.visible[id>>2]++;S.genbutsu[id>>2]=true;}
  for(const id of R.river[p])S.visible[id>>2]++;
  S.visible[R.doraIndicator>>2]++;
  const h=MJX.counts(R.hand[p].concat(rest)),river=R.river[q].map(id=>({t:id>>2,ted:false}));
  let best=null,bs=1e9;
  for(const id of rest){
    const t=id>>2;
    const s=(m17IsWait(R,p,t)?1000:0)+(S.genbutsu[t]?0:mjDanger(S,h,t,river).tier*10+10)-h[t]+(rng?rng()*.5:0);
    if(s<bs){bs=s;best=id;}
  }
  return best;
}

/* ---- selftest ---- */
function runM17Tests(){
  const {ck,done}=makeTest('mj-17');
  const ids=(s,red)=>{ // "234m46p" → 牌インスタンス(赤5は red に牌種を入れた時だけ)
    const h=MJ.parse(s),out=[];
    for(let t=0;t<34;t++)for(let k=0;k<h[t];k++)out.push(t*4+(red&&red.includes(t)&&k===0?0:k+1));
    return out;
  };
  const base={seatWind:27,roundWind:27};
  { // 赤5の時だけ満貫: 4p6p嵌張、ドラ2m1枚 → ふつうの5p=3翻 / 赤5p=4翻
    const ev=m17Evaluate(ids('234678m345s88s46p'),Object.assign({doraTiles:[1]},base));
    const n=ev.waits.find(w=>w.tile===13&&!w.red),r=ev.waits.find(w=>w.tile===13&&w.red);
    ck('red-only-mangan',n&&r&&n.han===3&&!n.mangan&&r.han===4&&r.mangan&&ev.mangan);
  }
  { // ドラの時だけ満貫: 45p両面、ドラ6p → 3p=3翻(リーチ・タンヤオ・平和) / 6p=4翻
    const ev=m17Evaluate(ids('234678m345s88s45p'),Object.assign({doraTiles:[14]},base));
    const w3=ev.waits.find(w=>w.tile===11),w6=ev.waits.find(w=>w.tile===14);
    ck('dora-only-mangan',w3&&w6&&w3.han===3&&!w3.mangan&&w6.han===4&&w6.mangan);
  }
  { // 赤5を手に持っていると赤での和了はない
    const ev=m17Evaluate(ids('234678m345s88s56p',[13]),Object.assign({doraTiles:[1]},base));
    ck('held-red-no-red-wait',!ev.waits.some(w=>w.red));
  }
  // 局: 0=あなた(親) 1=CPU
  const mk=()=>{ // ドラ表示1m(→2m)・裏表示7s(→8s)。あなたの待ちは5p(赤なら満貫)
    const R=m17NewRound({pools:[[],[]],doraIndicator:0,uraIndicator:24*4+1},0);
    m17Fix(R,0,ids('234678m345s88s46p'),ids('11z22z'));
    m17Fix(R,1,ids('123456789m11p78s'),ids('33z44z'));
    return R;
  };
  { // 待ち(5p)を自分で切るとフリテン
    const R=mk();R.rest[0].push(13*4+2);
    const fu=m17Discard(R,0,13*4+2);
    ck('own-discard-furiten',fu&&R.furiten[0]&&m17CheckRon(R,0,13*4)===null);
  }
  { // 満貫に届かない待ち(ふつうの5p)を見逃すとフリテン→赤5pでもロン不可
    const R=mk();
    ck('red-ron-ok-before',!!m17CheckRon(R,0,13*4)&&!m17CheckRon(R,0,13*4+1));
    R.turn=1;m17Pass(R,0,13*4+1);
    ck('pass-furiten',R.furiten[0]&&m17CheckRon(R,0,13*4)===null);
  }
  { // 裏ドラは点数にだけ足す: 裏表示7s→ドラ8s(手に2枚+和了牌なし)=+2翻
    const R=mk();const w=m17CheckRon(R,0,13*4);
    const e=m17Ron(R,0,13*4,w);
    ck('ura-score-only',w.han===4&&e.ura===2&&e.han===6&&e.pts===18000);
  }
  { // 候補: 役指定はその役を含む / 作れない役は空 / CPUは時間内
    let bad=0,emptyOk=0,deals=0,cpuMs=0,cpuValid=0;
    for(let s=1;s<=8;s++){
      const rng=mulberry32(1000+s),d=m17Deal(rng),ctx={seatWind:27,roundWind:27,doraTiles:[mj4DoraOf(d.doraIndicator>>2)]};
      const E=m17Engine(d.pools[0],ctx,[d.doraIndicator]);
      M17_ASSIST_YAKU.forEach((y,i)=>{
        const l=E.find(i,2,200);
        if(!E.available(i)){if(!l.length)emptyOk++;else bad++;}
        else for(const c of l)if(!y[1].some(n=>c.yaku.has(n))||!c.ev.mangan||c.hand.length!==13||c.rest.length!==21)bad++;
      });
      deals++;
      const t0=m17Now(),b=m17CpuBuild(d.pools[1],ctx,[d.doraIndicator],rng);cpuMs=Math.max(cpuMs,m17Now()-t0);
      if(b.valid)cpuValid++;
      if(b.hand.length!==13||b.rest.length!==21)bad++;
    }
    ck('candidates-match-yaku',bad===0);
    ck('unavailable-yaku-empty',emptyOk>0);
    ck('cpu-build-time',cpuMs<1500);
    ck('cpu-build-mostly-valid',cpuValid>=6);
  }
  { // 入れ替えで再判定
    const h=ids('234678m345s88s46p'),r=ids('11z22z5p');
    const sw=m17Swap(h,r,h.indexOf(12*4+1),r.indexOf(13*4+1)); // 4pと5pを交換
    const ev=m17Evaluate(sw.hand,{seatWind:27,roundWind:27,doraTiles:[1]});
    ck('swap-reevaluate',sw.hand.length===13&&ev.tenpai&&ev.waits.some(w=>w.tile===12)&&ev.waits.some(w=>w.tile===15));
  }
  return done();
}
SELFTESTS.push(runM17Tests);
