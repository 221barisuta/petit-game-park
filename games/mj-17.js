/* テンパイ17手勝負 (2人・vs CPU): 画面と進行。ロジックは mj-17-assist.js */
registerGame({
  id:'mj17',emoji:'🀇',title:'テンパイ17手勝負',
  iconHtml:`<svg viewBox="0 0 100 100" width="80%" height="80%" style="display:block"><rect x="30" y="14" width="56" height="74" rx="9" fill="#1b2745" opacity=".35"/><rect x="24" y="10" width="56" height="74" rx="9" fill="#fdfcf4" stroke="#b0a48e" stroke-width="3"/><text x="52" y="58" font-size="34" font-weight="800" text-anchor="middle" fill="#c0392b" font-family="sans-serif">17</text><rect x="10" y="64" width="44" height="26" rx="8" fill="#3d5fa8"/><text x="32" y="83" font-size="16" font-weight="800" text-anchor="middle" fill="#fff" font-family="sans-serif">聴牌</text></svg>`,
  desc:'34枚から満貫の聴牌をつくって17巡の切り合い！CPUと4局勝負',
  color:'#b8c6f0',duration:null,noDaily:true,noCountdown:true,
  howto:[
    ['🀄','34枚から13枚を選んで、満貫以上で上がれる聴牌をつくろう（リーチは自動で1翻）'],
    ['🛠','「役をえらぶ」「ランダム」で手を自動で作れる。入れ替え・一つ戻す・リセットもOK'],
    ['✂','残りの牌から交互に17枚ずつ切る。1打目はリーチ宣言。相手の捨て牌が満貫の待ちならロン！'],
    ['⚠','自分の待ち牌を切る・見逃すとフリテンになり、その局はロンできない'],
    ['🀫','赤5は各1枚。裏ドラは上がった時の点数にだけ足す（満貫の条件には入らない）'],
    ['🏆','4局の持ち点で勝負（25000点から）'],
  ],
  create(ctx){
    const A=ctx.audio,RNG=ctx.rng,ROUNDS=4,BUILD_SEC=180;
    let th=MJX.THEMES.night;
    const G={round:0,scores:[25000,25000],log:[]};
    let R=null,E=null,myCtx=null,cpu=null,phase='build',msg='',msgT=0;
    let hist=[],waitSel=-1,wRef=null,wOff=0; // 手牌づくりの「一つ戻す」用の履歴 / 役を見る待ち(-1=いちばん高い待ち)
    let hand=[],rest=[],sel=-1,ev=null,timeLeft=BUILD_SEC,avail=[],anyMangan=true,pick={yaku:-1,k:0,list:[]};
    let pend=-1,cpuT=0,ask=null,lastCpu=-1,result=null,resultT=0,reachFx=[0,0];
    /* 打牌音(自分・CPU共通)とリーチ宣言音 */
    const SND={dahai(){MJX.dahai(A);},
      reach(){SND.dahai();A.tone({f:880,when:.08,dur:.12,vol:.15});A.tone({f:1320,when:.16,dur:.2,vol:.16});}};
    function sndDiscard(p,first){if(first){SND.reach();reachFx[p]=1.4;banner(p===0?'リーチ！':'CPU リーチ',{small:true});}else SND.dahai();}
    const say=(s,t)=>{msg=s;msgT=t||3;};
    const RT=(id,x,y,w,h,o)=>mjRenderTile(g0,id>>2,x,y,w,h,Object.assign({red:MJX.isRed(id)},o||{}));
    let g0=null; // draw 中の描画先
    /* ---- レイアウト ---- */
    const BL={hand:{x0:15,y:108,w:28,h:40,gap:2},rest:{x0:6,y:274,w:32,h:44,gap:2,cols:12,rowH:50},
      yaku:{x0:6,y:432,w:64,h:28,gap:4,cols:6},alt:{x:12,y:566,w:190,h:46},ok:{x:218,y:566,w:190,h:46},
      undo:{x:12,y:622,w:190,h:40},reset:{x:218,y:622,w:190,h:40}};
    const PL={cpuHand:{y:104,w:22,h:30},cpuRiver:{x0:84,y:142,w:26,h:34,gap:2,cols:9,rowH:38},
      myRiver:{x0:84,y:290,w:26,h:34,gap:2,cols:9,rowH:38},hand:{x0:15,y:390,w:28,h:40,gap:2},
      rest:{x0:7,y:512,w:34,h:46,gap:3,cols:11,rowH:62},ron:{x:24,y:648,w:180,h:50},pass:{x:216,y:648,w:180,h:50}};
    const cellAt=(L,i)=>({x:L.x0+(i%(L.cols||99))*(L.w+L.gap),y:L.y+Math.floor(i/(L.cols||99))*(L.rowH||0)});
    const hitCell=(L,n,x,y)=>{for(let i=0;i<n;i++){const c=cellAt(L,i);if(x>=c.x&&x<=c.x+L.w&&y>=c.y-10&&y<=c.y+L.h+4)return i;}return -1;};
    /* ---- 局の開始 ---- */
    function startRound(){
      const deal=m17Deal(RNG),dealer=G.round%2; // 第1局はあなたが親
      R=m17NewRound(deal,dealer);myCtx=m17Ctx(R,0);
      E=m17Engine(R.pool[0],myCtx,[R.doraIndicator]);
      cpu=m17CpuBuild(R.pool[1],m17Ctx(R,1),[R.doraIndicator],RNG);
      avail=M17_ASSIST_YAKU.map((_,i)=>E.available(i));
      anyMangan=E.find(-1,1,250).length>0;
      hand=[];rest=R.pool[0].slice();sel=-1;ev=null;timeLeft=BUILD_SEC;pick={yaku:-1,k:0,list:[]};
      pend=-1;ask=null;lastCpu=-1;result=null;reachFx=[0,0];phase='build';
      if(!anyMangan){place(E.nearest());say('この配牌では満貫以上の聴牌が作れません。一番近い聴牌で進みます（この局はロンできません）',6);}
      else say('役をえらぶか、牌をタップして13枚えらんでね',4);
      hist=[];
    }
    function place(s,noSnap){if(phase==='build'&&!noSnap)snap();hand=s.hand.slice();rest=s.rest.slice();sel=-1;reeval();}
    function reeval(){ev=hand.length===13?m17Evaluate(hand,myCtx):null;waitSel=-1;}
    function snap(){hist.push({hand:hand.slice(),rest:rest.slice(),pick:{yaku:pick.yaku,k:pick.k,list:pick.list}});if(hist.length>60)hist.shift();}
    function undo(){const h=hist.pop();if(!h){say('もどせる手がありません');A.bad();return;}
      hand=h.hand;rest=h.rest;pick=h.pick;sel=-1;reeval();A.tick();}
    function resetHand(){if(!hand.length){A.bad();return;}snap();rest=MJX.sortIds(rest.concat(hand));hand=[];sel=-1;pick={yaku:-1,k:0,list:[]};reeval();A.pop();say('手牌を空にしました（一つ戻すで元にもどせます）');}
    /* 役を見る待ち: タップで選んだ待ち、なければ満貫の待ちで翻がいちばん高いもの */
    function shownWait(waits){if(!waits.length)return null;if(waitSel>=0&&waitSel<waits.length)return waits[waitSel];
      return waits.slice().sort((a,b)=>(b.mangan-a.mangan)||(b.han-a.han))[0];}
    const tName=w=>(w.red?'赤':'')+MJ.NAMES[w.tile];
    function yakuLine(waits,x,y,maxW){const w=shownWait(waits);if(!w)return;
      const ys=w.yaku.map(v=>v.name+(w.yakuman?'':v.han)).join('・');
      MJX.text(g0,tName(w)+'で: '+ys+'  '+(w.yakuman?'役満':w.han+'翻'),x,y,10.5,w.mangan?th.text:th.sub,'left',700,maxW);}
    /* 待ちが7件をこえたら6件ずつ表示し、7つ目の枠を「次へ」にする */
    function wPage(waits){if(waits!==wRef){wRef=waits;wOff=0;}const many=waits.length>7;
      return {many,from:many?wOff:0,to:many?Math.min(wOff+6,waits.length):waits.length};}
    function hitWait(waits,x0,y,x,yy){const P=wPage(waits);if(yy<y-4||yy>y+44)return -1;
      for(let i=P.from;i<P.to;i++){const wx=x0+(i-P.from)*50;if(x>=wx-4&&x<=wx+28)return i;}
      if(P.many){const wx=x0+6*50;if(x>=wx-4&&x<=wx+40){wOff=wOff+6>=waits.length?0:wOff+6;return -2;}}
      return -1;}
    const canDecide=()=>hand.length===13&&(ev&&ev.mangan||!anyMangan);
    function choose(yi){
      if(yi>=0&&!avail[yi]){say('この34枚では'+M17_ASSIST_YAKU[yi][0]+'で満貫の聴牌は作れません');A.bad();return;}
      if(!anyMangan){say('この配牌では満貫以上の聴牌が作れません');A.bad();return;}
      const list=E.find(yi,10,250).slice(0,10);
      if(!list.length){say('満貫の聴牌が見つかりませんでした');A.bad();return;}
      snap();pick={yaku:yi,k:yi<0?Math.floor(RNG()*Math.min(list.length,5)):0,list};
      place(list[pick.k],true);A.pop();
      say((yi<0?'ランダム':M17_ASSIST_YAKU[yi][0])+'の形 '+(pick.k+1)+'/'+list.length);
    }
    function nextAlt(){
      if(!pick.list.length){say('先に役かランダムをえらんでね');A.bad();return;}
      snap();pick={yaku:pick.yaku,k:(pick.k+1)%pick.list.length,list:pick.list};place(pick.list[pick.k],true);A.tick();
      say('べつの形 '+(pick.k+1)+'/'+pick.list.length);
    }
    function decide(auto){
      if(!canDecide()){
        const l=anyMangan?E.find(-1,5,250):[];
        place(l.length?l[0]:E.nearest());
      }
      m17Fix(R,0,hand,rest);m17Fix(R,1,cpu.hand,cpu.rest);
      phase='play';pend=-1;A.pop();
      say(auto?'時間切れ！自動で手を決めました':(R.turn===0?'あなたから切ります':'CPUから切ります'));
      cpuT=.8;
    }
    /* ---- 切り合い ---- */
    function myDiscard(id){
      const first=R.turnNo[0]===0,fu=m17Discard(R,0,id);pend=-1;sndDiscard(0,first);
      if(fu)say('自分の待ち牌を切ったのでフリテンです',4);
      const w=m17CheckRon(R,1,id);
      if(w){endRon(1,id,w);return;}
      m17Pass(R,1,id);
      if(R.end)endDraw();else cpuT=.7;
    }
    function cpuDiscard(){
      const id=m17CpuDiscard(R,1,RNG),first=R.turnNo[1]===0;m17Discard(R,1,id);lastCpu=id;sndDiscard(1,first);
      const w=m17CheckRon(R,0,id);
      if(w){ask={id,w};A.ok();return;}
      if(R.waits[0].some(x=>x.tile===id>>2)&&!R.furiten[0])
        say(R.valid[0]?'待ち牌だけど満貫に届かない…見逃しでフリテンです':'待ち牌が出ました（この局はロンなし）',4);
      m17Pass(R,0,id);
      if(R.end)endDraw();
    }
    function answer(ron){
      const a=ask;ask=null;
      if(ron){endRon(0,a.id,a.w);return;}
      m17Pass(R,0,a.id);say('見逃したのでフリテンです',4);
      if(R.end)endDraw();
    }
    function endRon(p,id,w){
      const e=m17Ron(R,p,id,w);
      G.scores[p]+=e.pts;G.scores[1-p]-=e.pts;
      G.log.push({win:p,pts:e.pts,name:e.name});
      result=e;phase='result';
      banner(p===0?'ロン！':'CPUのロン…',{small:true});
      A[p===0?'record':'miss']();resultT=.9;
    }
    function endDraw(){result={type:'draw'};phase='result';G.log.push({win:-1});banner('流局',{small:true});A.tick();resultT=.9;}
    function nextRound(){
      G.round++;
      if(G.round<ROUNDS&&G.scores[0]>0&&G.scores[1]>0){startRound();return;}
      phase='final';ctx.setScore(Math.max(0,G.scores[0]));
      const d=G.scores[0]-G.scores[1];
      ctx.finishGame({banner:d>0?'あなたの勝ち！':d<0?'CPUの勝ち…':'引き分け'});
    }
    startRound();
    /* ---- 描画 ---- */
    function header(){
      const lab='第'+(G.round+1)+'局/'+ROUNDS+'  親:'+(R.dealer===0?'あなた':'CPU');
      MJX.text(g0,lab,14,66,14,th.text,'left',800);
      MJX.text(g0,'ドラ表示',W-62,66,11,th.sub,'right');
      RT(R.doraIndicator,W-54,52,22,30);
      MJX.text(g0,'あなた '+G.scores[0]+'   CPU '+G.scores[1],14,90,12,th.sub,'left');
    }
    function waitsRow(waits,x0,y){
      const P=wPage(waits);let x=x0;
      for(const w of waits.slice(P.from,P.to)){
        mjRenderTile(g0,w.tile,x,y,20,28,{red:w.red,gray:!w.mangan});
        MJX.text(g0,(w.yakuman?'役満':w.han+'翻'),x+10,y+38,10,w.mangan?th.accent:th.sub,'center',800);
        x+=50;
      }
      if(P.many){x=x0+6*50;rr(g0,x-2,y-2,42,32,6);g0.fillStyle=th.panel;g0.fill();g0.strokeStyle=th.line;g0.lineWidth=1;g0.stroke();
        MJX.text(g0,'次へ',x+19,y+12,11,th.accent,'center',800);
        MJX.text(g0,(Math.floor(P.from/6)+1)+'/'+Math.ceil(waits.length/6),x+19,y+38,10,th.sub,'center');}
    }
    function drawBuild(){
      header();
      const r=timeLeft/BUILD_SEC;
      rr(g0,150,82,W-164,10,5);g0.fillStyle='rgba(0,0,0,.35)';g0.fill();
      rr(g0,150,82,(W-164)*r,10,5);g0.fillStyle=timeLeft<=20?th.danger:th.good;g0.fill();
      MJX.text(g0,'手牌 '+hand.length+'/13  (手牌タップ→のこりタップで入れ替え)',14,100,11,th.sub);
      for(let i=0;i<13;i++){const c=cellAt(BL.hand,i);
        if(hand[i]!=null)RT(hand[i],c.x,c.y+(sel===i?-8:0),BL.hand.w,BL.hand.h,{sel:sel===i});
        else{rr(g0,c.x,c.y,BL.hand.w,BL.hand.h,4);g0.strokeStyle=th.line;g0.lineWidth=1;g0.stroke();}}
      // 判定パネル
      rr(g0,8,156,W-16,104,10);g0.fillStyle=th.panel;g0.fill();
      if(!ev)MJX.text(g0,'13枚そろうと待ちと翻がここに出ます',18,176,12,th.sub);
      else if(!ev.tenpai){const sh=MJ.shanten(MJX.counts(hand),0);
        MJX.text(g0,'聴牌していません'+(sh>0?'（'+sh+'向聴）':''),18,176,13,th.danger,'left',800);}
      else{
        const mw=ev.waits.filter(w=>w.mangan),left=mw.reduce((n,w)=>n+m17Left(w,R.pool[0],[R.doraIndicator]),0);
        MJX.text(g0,mw.length?'満貫OK！ 満貫の待ち'+mw.length+'種・相手側に残り'+left+'枚':'聴牌（満貫に届く待ちがない）',18,174,13,mw.length?th.good:th.accent,'left',800);
        waitsRow(ev.waits,18,186);
        yakuLine(ev.waits,18,248,W-40);
        if(m17ForcedFuriten(rest,ev.waits))MJX.text(g0,'⚠ このままだと必ずフリテン（のこりに待ち牌5枚以上）',W-18,174,10,th.danger,'right',800);
      }
      MJX.text(g0,'のこり '+rest.length+'枚',14,266,11,th.sub);
      rest.forEach((id,i)=>{const c=cellAt(BL.rest,i);RT(id,c.x,c.y,BL.rest.w,BL.rest.h);});
      // 役ボタン
      MJX.text(g0,'役をえらんで作る',14,424,11,th.sub);
      for(let i=0;i<=M17_ASSIST_YAKU.length;i++){
        const b=yakuBtn(i),isRand=i===M17_ASSIST_YAKU.length,yi=isRand?-1:i;
        MJX.drawBtn(g0,b,isRand?'ランダム':M17_ASSIST_YAKU[i][0],th,{off:!isRand&&!avail[i],sel:pick.list.length&&pick.yaku===yi,size:12,col:isRand?'#8a5bd6':null});
      }
      if(msgT>0)MJX.text(g0,msg,W/2,546,12,th.accent,'center',800);
      MJX.drawBtn(g0,BL.alt,'べつの形',th,{off:!pick.list.length});
      MJX.drawBtn(g0,BL.undo,'一つ戻す',th,{off:!hist.length,size:14});
      MJX.drawBtn(g0,BL.reset,'リセット',th,{off:!hand.length,size:14});
      MJX.drawBtn(g0,BL.ok,'けってい '+Math.ceil(timeLeft)+'s',th,{off:!canDecide(),col:canDecide()?'#e0567a':null,size:16});
    }
    const yakuBtn=i=>{const L=BL.yaku;return {x:L.x0+(i%L.cols)*(L.w+L.gap),y:L.y+Math.floor(i/L.cols)*(L.h+L.gap),w:L.w,h:L.h};};
    function river(L,ids,hl){ // 1枚目はリーチ宣言牌なので横向き。同じ段の後ろは横幅の差だけずらす
      const dx=L.h-L.w;
      ids.forEach((id,i)=>{const c=cellAt(L,i);
        if(i===0){g0.save();g0.translate(c.x+L.h/2,c.y+L.h-L.w/2);g0.rotate(-Math.PI/2);RT(id,-L.w/2,-L.h/2,L.w,L.h,{sel:id===hl});g0.restore();return;}
        RT(id,c.x+(i<(L.cols||99)?dx:0),c.y,L.w,L.h,{sel:id===hl});});}
    function reachBadge(p,x,y){ // リーチ宣言済みの印(宣言直後は少し点滅)
      if(!R.turnNo[p])return;
      const on=reachFx[p]<=0||Math.floor(reachFx[p]*6)%2===0;
      rr(g0,x,y,46,16,8);g0.fillStyle=on?'#e0567a':'rgba(224,86,122,.45)';g0.fill();
      MJX.text(g0,'リーチ',x+23,y+8,10,'#fff','center',800);}
    function drawPlay(){
      header();
      MJX.text(g0,'のこり '+(17-R.turnNo[0])+'/17巡',W-14,90,12,th.sub,'right');
      const showCpu=phase==='result';
      for(let i=0;i<13;i++){const x=(W-13*24)/2+i*24;
        if(showCpu)RT(R.hand[1][i],x,PL.cpuHand.y,PL.cpuHand.w,PL.cpuHand.h);
        else mjRenderTile(g0,0,x,PL.cpuHand.y,PL.cpuHand.w,PL.cpuHand.h,{back:true});}
      MJX.text(g0,'CPU',14,160,11,th.sub);reachBadge(1,14,188);river(PL.cpuRiver,R.river[1],lastCpu);
      if(R.furiten[1])MJX.text(g0,'フリテン',14,178,10,th.good,'left',800);
      MJX.text(g0,'あなた',14,308,11,th.sub);reachBadge(0,14,336);river(PL.myRiver,R.river[0],-1);
      if(phase==='play'&&!ask)MJX.text(g0,R.turn===0?(R.turnNo[0]===0?'1打目はリーチ宣言：1枚えらんで、もう一度タップでリーチ':'あなたの番：のこりから1枚えらんで、もう一度タップで切る'):'CPUが考え中…',W/2,262,12,R.turn===0?th.text:th.sub,'center',800);
      if(msgT>0)MJX.text(g0,msg,W/2,242,12,th.accent,'center',800);
      for(let i=0;i<13;i++){const c=cellAt(PL.hand,i);RT(R.hand[0][i],c.x,c.y,PL.hand.w,PL.hand.h);}
      MJX.text(g0,R.valid[0]?'待ち':'待ち（この局はロンなし）',14,444,11,th.sub);
      waitsRow(R.waits[0],70,438);
      if(R.furiten[0])MJX.text(g0,'⚠ フリテン中（この局はロンできません）',W/2,492,13,th.danger,'center',800);
      else yakuLine(R.waits[0],14,492,W-28);
      const S={visible:new Array(34).fill(0),genbutsu:new Array(34).fill(false)};
      for(const id of R.river[1]){S.visible[id>>2]++;S.genbutsu[id>>2]=true;}
      for(const id of R.river[0])S.visible[id>>2]++;
      S.visible[R.doraIndicator>>2]++;
      const h=MJX.counts(R.hand[0].concat(R.rest[0])),rv=R.river[1].map(id=>({t:id>>2,ted:false}));
      R.rest[0].forEach((id,i)=>{const c=cellAt(PL.rest,i),up=pend===id?-10:0,t=id>>2;
        const isW=R.waits[0].some(w=>w.tile===t);
        RT(id,c.x,c.y+up,PL.rest.w,PL.rest.h,{sel:pend===id});
        const mark=S.genbutsu[t]?'現物':MJ_TIER_MARK[mjDanger(S,h,t,rv).tier];
        MJX.text(g0,isW?'待ち':mark,c.x+PL.rest.w/2,c.y+PL.rest.h+8,9,isW?th.danger:th.sub,'center',800);});
      if(pend>=0&&R.waits[0].some(w=>w.tile===pend>>2)&&!R.furiten[0])
        MJX.text(g0,'⚠ 待ち牌です。切るとフリテンになります（もう一度タップで切る）',W/2,632,11,th.danger,'center',800);
      if(ask){
        MJX.text(g0,'CPUの捨て牌があなたの満貫の待ちです！ 見逃すとフリテン',W/2,632,12,th.accent,'center',800);
        MJX.drawBtn(g0,PL.ron,'ロン！',th,{col:'#e0567a',size:20});MJX.drawBtn(g0,PL.pass,'見逃す',th,{size:16});
      }
      if(phase==='result')drawResult();
    }
    function drawResult(){
      const x=18,y=200,w=W-36,hh=300;
      rr(g0,x,y,w,hh,16);g0.fillStyle='rgba(12,18,34,.94)';g0.fill();g0.strokeStyle=th.accent;g0.lineWidth=2;g0.stroke();
      if(result.type==='draw'){
        MJX.text(g0,'流局',W/2,y+50,24,th.text,'center',800);
        MJX.text(g0,'17巡ずつ切り終わりました。点数の移動はありません',W/2,y+90,12,th.sub,'center');
      }else{
        const me=result.winner===0;
        MJX.text(g0,(me?'あなた':'CPU')+'のロン！  '+(result.name||'')+' '+result.pts+'点',W/2,y+36,18,me?th.good:th.danger,'center',800);
        const hs=R.hand[result.winner];
        hs.forEach((id,i)=>RT(id,x+12+i*24,y+60,22,30));
        RT(result.tile,x+12+13*24+6,y+60,22,30,{sel:true});
        const lines=result.wait.yaku.map(yy=>yy.name+' '+yy.han+(result.wait.yakuman?'':'翻'));
        if(result.ura)lines.push('裏ドラ '+result.ura+'翻');
        lines.forEach((s,i)=>MJX.text(g0,s,x+24+(i%2)*170,y+112+Math.floor(i/2)*20,12,th.text));
        MJX.text(g0,'裏ドラ表示',x+24,y+hh-70,11,th.sub);RT(R.uraIndicator,x+92,y+hh-86,22,30);
        MJX.text(g0,'合計 '+(result.wait.yakuman?'役満':result.han+'翻'),W-40,y+hh-70,14,th.accent,'right',800);
      }
      MJX.text(g0,'あなた '+G.scores[0]+' / CPU '+G.scores[1],W/2,y+hh-36,13,th.text,'center',800);
      MJX.text(g0,'タップでつぎへ',W/2,y+hh-14,11,th.sub,'center');
    }
    return {
      hudInfo:()=>'第'+Math.min(G.round+1,ROUNDS)+'局',
      update(dt){
        if(msgT>0)msgT-=dt;
        if(resultT>0)resultT-=dt;
        for(let p=0;p<2;p++)if(reachFx[p]>0)reachFx[p]-=dt;
        if(phase==='build'){timeLeft-=dt;if(timeLeft<=0){timeLeft=0;decide(true);}}
        else if(phase==='play'&&!ask&&R.turn===1&&!R.end){cpuT-=dt;if(cpuT<=0)cpuDiscard();}
      },
      draw(g){
        g0=g;th=MJX.drawTable(g,W,H,'night');
        if(phase==='build')drawBuild();else if(phase!=='final')drawPlay();
      },
      onDown(x,y){
        if(phase==='result'){if(resultT<=0)nextRound();return;}
        if(phase==='build'){
          let i=hitCell(BL.hand,13,x,y);
          if(i>=0&&hand[i]!=null){
            if(sel===i){snap();rest=MJX.sortIds(rest.concat(hand[i]));hand.splice(i,1);sel=-1;reeval();}else sel=i;
            A.tick();return;
          }
          i=hitCell(BL.rest,rest.length,x,y);
          if(i>=0){
            if(sel>=0){snap();const s=m17Swap(hand,rest,sel,i);hand=s.hand;rest=s.rest;sel=-1;}
            else if(hand.length<13){snap();hand=MJX.sortIds(hand.concat(rest[i]));rest.splice(i,1);}
            else{say('入れ替える手牌を先にタップしてね');A.bad();return;}
            reeval();A.tick();return;
          }
          for(let k=0;k<=M17_ASSIST_YAKU.length;k++)if(MJX.hit(yakuBtn(k),x,y)){choose(k===M17_ASSIST_YAKU.length?-1:k);return;}
          if(MJX.hit(BL.alt,x,y)){nextAlt();return;}
          if(MJX.hit(BL.undo,x,y)){undo();return;}
          if(MJX.hit(BL.reset,x,y)){resetHand();return;}
          if(ev&&ev.tenpai){const k=hitWait(ev.waits,18,186,x,y);if(k>=0)waitSel=k;if(k!==-1){A.tick();return;}}
          if(MJX.hit(BL.ok,x,y)){
            if(canDecide())decide(false);
            else{say(hand.length<13?'13枚えらんでね':ev&&!ev.tenpai?'聴牌していません':'満貫以上の待ちがまだありません');A.bad();}
          }
          return;
        }
        if(phase!=='play')return;
        if(ask){if(MJX.hit(PL.ron,x,y))answer(true);else if(MJX.hit(PL.pass,x,y))answer(false);return;}
        {const k=hitWait(R.waits[0],70,438,x,y);if(k>=0)waitSel=k;if(k!==-1){A.tick();return;}}
        if(R.turn!==0||R.end)return;
        const i=hitCell(PL.rest,R.rest[0].length,x,y);
        if(i<0){pend=-1;return;}
        const id=R.rest[0][i];
        if(pend===id)myDiscard(id);else{pend=id;A.tick();}
      },
      finish(){
        const wins=G.log.filter(l=>l.win===0).length,loses=G.log.filter(l=>l.win===1).length;
        return {banner:G.scores[0]+'点',stats:[
          ['🀄 最終持ち点',G.scores[0]+'点'],['🆚 CPU',G.scores[1]+'点'],
          ['🎯 あなたのロン',wins+'回'],['💥 放銃',loses+'回'],
        ]};
      },
      destroy(){},
    };
  },
});
