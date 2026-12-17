/* Podium website: the tour (real screenshots of every page, taken with sample data), the live demos, ⌘K and scroll reveals.
   Static, no tracking, no network calls beyond the images. */
(()=>{
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const HS={"home": [{"x": 3.9, "y": 9.5, "t": "Home says hello, with a tip before every speech."}, {"x": 4.6, "y": 22.9, "t": "Your week in one strip: debate hours, tasks done, streak and speaking speed."}, {"x": 1.5, "y": 35, "t": "Countdown to your next tournament."}, {"x": 4.6, "y": 41, "t": "Today’s tasks, added with Enter."}, {"x": 61.9, "y": 41, "t": "Pick up where you left off: your latest flows, docs and notes."}], "tasks": [{"x": 2.8, "y": 23.1, "t": "Type a task and press Enter."}, {"x": 4.9, "y": 27.4, "t": "Each task gets a tag, a date and a time."}], "calendar": [{"x": 2.8, "y": 9.1, "t": "Month or week view."}, {"x": 5.2, "y": 16.7, "t": "Tournaments show up on their dates."}], "tracker": [{"x": 5.1, "y": 19.5, "t": "A timer that runs on any task."}, {"x": 27, "y": 40.8, "t": "Hours this week and your debate goal."}, {"x": 2.8, "y": 53.1, "t": "Fourteen days of hours by category."}], "notes": [{"x": 1.3, "y": 23.2, "t": "Every note, newest first, with a preview. Search them all."}, {"x": 37.5, "y": 38.5, "t": "Headings, lists, highlights and quotes."}, {"x": 1.3, "y": 97.3, "t": "Import a Google Doc or Word file."}], "tourn": [{"x": 2.8, "y": 33, "t": "Paste pairings from Tabroom, or let them come in on their own."}, {"x": 3.7, "y": 38.1, "t": "Every round, judge, decision and ballot count."}, {"x": 2.8, "y": 5.7, "t": "Standings, bracket, matchups and trends."}], "tourn-bracket": [{"x": 15.8, "y": 36.7, "t": "Click who won each match to fill in the bracket."}], "tourn-trends": [{"x": 3.8, "y": 33.8, "t": "How often aff and neg win, round by round."}], "prefs": [{"x": 32.8, "y": 28.5, "t": "Tier limits are checked as you go."}, {"x": 7.2, "y": 71.3, "t": "Click a judge to open their profile."}, {"x": 65.8, "y": 22.5, "t": "Reuse last tournament’s prefs."}], "judge": [{"x": 2.8, "y": 9.1, "t": "Everything you know about one judge."}, {"x": 34.9, "y": 27.4, "t": "The words they use when you win and lose."}, {"x": 3.8, "y": 54, "t": "Every round they judged you."}], "rfds": [{"x": 88, "y": 9.4, "t": "Write down what the judge said."}, {"x": 32.2, "y": 28.1, "t": "Words that keep coming up when you win."}, {"x": 35.7, "y": 28.1, "t": "And when you lose."}], "rfds-stats": [{"x": 3.8, "y": 34.4, "t": "Your record on aff and neg."}, {"x": 34.9, "y": 34.4, "t": "Which arguments win you rounds."}, {"x": 65.9, "y": 34.4, "t": "How you do with each kind of judge."}], "roundprep": [{"x": 2.8, "y": 9.1, "t": "One printable page for your next round."}, {"x": 3.8, "y": 30.4, "t": "Your history with this team."}, {"x": 3.8, "y": 75.3, "t": "Blocks from your files for what they run."}], "cards": [{"x": 3.2, "y": 17.5, "t": "Pick a source, or All sources to search them all at once."}, {"x": 3.2, "y": 28.5, "t": "Results say where they came from, and skip any source that doesn’t answer."}, {"x": 95, "y": 31, "t": "Send a card to your doc, copy it, or put it on your flow."}], "files": [{"x": 2.8, "y": 9.1, "t": "Search your own Dropbox and backfiles."}, {"x": 2.8, "y": 49.3, "t": "Pick the folders Podium reads."}], "engine": [{"x": 20.2, "y": 15.7, "t": "Uses your own Claude plan. Optional."}, {"x": 39.3, "y": 78, "t": "Ask it to cut cards, build blocks and write theory."}], "flow": [{"x": 56.9, "y": 9, "t": "Speech and prep timers."}, {"x": 28.4, "y": 31.1, "t": "Mark arguments answered, extended or dropped."}, {"x": 80.9, "y": 35.2, "t": "Drops are flagged for you."}, {"x": 66.7, "y": 3.9, "t": "Save to Dropbox or download a spreadsheet."}], "drills": [{"x": 38.8, "y": 37.6, "t": "Words flash at your target speed."}, {"x": 10, "y": 58.6, "t": "Ramp up 10 words a minute at a time."}], "drills-test": [{"x": 11, "y": 31.5, "t": "Read a passage and get your words per minute."}], "drills-timer": [{"x": 43.7, "y": 40.8, "t": "A drill timer that beeps when time is up."}], "palette": [], "cut": [{"x": 1.5, "y": 24, "t": "Find a card in your folder while you write, then Insert it or send it to your flow."}, {"x": 30, "y": 3, "t": "F4–F7 make Pockets, Hats, Blocks and tags, F8–F10 cut, F12 clears. Hold ⌘ for every key."}, {"x": 19, "y": 14.3, "t": "A breadcrumb shows where you are in the doc."}, {"x": 1.5, "y": 68, "t": "Headings: click to jump, drag to move, copy and paste whole blocks."}, {"x": 20, "y": 94.5, "t": "Card stats for the card you’re in: words read, how much is highlighted."}, {"x": 79, "y": 3, "t": "Read mode, for reading in a round."}], "workspaces": [{"x": 15.5, "y": 7.3, "t": "Switch between your own Podium and your teams."}, {"x": 15.5, "y": 27.9, "t": "A team workspace: one shared Podium for the whole team."}, {"x": 15.5, "y": 43.5, "t": "Make one, or join with an invite code."}], "squad": [{"x": 3.5, "y": 17, "t": "How the team is doing this week."}, {"x": 3.5, "y": 31, "t": "Each debater’s drill streak, tasks, next round and record."}, {"x": 3.5, "y": 50, "t": "What’s coming up for the team."}], "phone": [{"x": 61, "y": 8, "t": "Tournament day: your round and record on top."}, {"x": 61, "y": 28, "t": "A speech timer on your phone."}], "cut-live": [{"x": 20.3, "y": 90.2, "t": "Live with your team: who’s in this doc right now."}, {"x": 48.7, "y": 18.6, "t": "A teammate’s cursor, with their name, moving as they type."}, {"x": 96.6, "y": 39.1, "t": "Comments on a card for your team. They stay out of Word files."}], "cut-history": [{"x": 40.4, "y": 14.7, "t": "Every saved version of the doc, with who changed it."}, {"x": 56.8, "y": 20.1, "t": "What changed, marked in green and red."}, {"x": 77.1, "y": 13.5, "t": "Restore any earlier version, or copy it into a new doc."}]};
const PAGES=[
 {k:'H',v:'home',g:'',name:'Home',blurb:'Your day on one page: your week in one strip, tournament countdowns, tasks due, prep steps coming due, the flows, docs and notes you were last in, speaking practice and a tip before every speech.',shots:[['home','Home']]},
 {k:'1',v:'tasks',g:'Plan',name:'Tasks',blurb:'Type and press Enter. Tag tasks Debate, School, Work or Personal, give them dates and times, and start a timer on any of them.',shots:[['tasks','Tasks']]},
 {k:'2',v:'calendar',g:'Plan',name:'Calendar',blurb:'Tasks, tournaments and your Google Calendar by month or week. Dated tasks sync both ways once you connect Google.',shots:[['calendar','Month']]},
 {k:'3',v:'tracker',g:'Plan',name:'Tracker',blurb:'A timer for whatever you’re working on, hours per day and week, a 14-day chart by category and a weekly debate goal.',shots:[['tracker','Tracker']]},
 {k:'4',v:'notes',g:'Plan',name:'Notes',blurb:'Write anything: tournament takeaways, answers to an argument, meeting notes. Headings, lists, highlights and quotes, search across every note, and import a Google Doc or Word file.',shots:[['notes','Notes']]},
 {k:'5',v:'tourn',g:'Tournaments',name:'Tournaments',blurb:'Tabroom’s upcoming list, a prep checklist for each tournament, pairings that come in on their own, standings, a bracket you click to fill in, and trends.',shots:[['tourn','Rounds'],['tourn-bracket','Bracket'],['tourn-trends','Trends']]},
 {k:'6',v:'prefs',g:'Tournaments',name:'Judge prefs',blurb:'One pref sheet per tournament, in tiers with the limits checked or as ordinals. Import from Google Sheets, PDF or CSV. Every judge gets a profile, and any round gets a printable prep sheet.',shots:[['prefs','Pref sheet'],['judge','Judge profile'],['roundprep','Round prep sheet']]},
 {k:'7',v:'rfds',g:'Tournaments',name:'RFDs',blurb:'Log every reason for decision. Podium counts the words that keep coming up when you win and when you lose, and Season stats breaks your record down by side, argument and judge.',shots:[['rfds','Rounds'],['rfds-stats','Season stats']]},
 {k:'0',v:'cards',g:'Research',name:'Card search',blurb:'Search your own folder of cards, the openCaselist archive offline, openCaselist live, or Logos and Haku, one at a time or all at once with All sources. Open a card with its highlighting, copy it into your doc or send it to Docs. The cards in this picture are made up for the demo.',shots:[['cards','All sources']]},
 {k:'-',v:'files',g:'Research',name:'Files',blurb:'Search your own Dropbox and backfile folders by tag, cite or text, and copy a card straight into your speech doc. Nothing is uploaded.',shots:[['files','Files']]},
 {k:'=',v:'engine',g:'Research',name:'Engine',blurb:'Optional: chat with Claude and the debate-engine skill to cut cards, build blocks and write theory, on your own Claude plan. Everything else in Podium works without it.',shots:[['engine','Engine']]},
 {k:'[',v:'flow',g:'Round',name:'Flow',blurb:'Flows like a spreadsheet, times every speech and both sides’ prep, flags drops as each speech ends, and lets your partner flow live with you.',shots:[['flow','Flow']]},
 {k:'8',v:'cut',g:'Round',name:'Docs',blurb:'Speech docs with Pockets, Hats, Blocks and tags on the F-keys debaters already know. Find cards from your folder in the side pane while you write, see card stats as you cut, read in Read mode, and open or save Word files. Paste a link and the article comes in with its cite written. In a team workspace, teammates edit the same doc with you live, with their cursors and card comments, and Version history shows who changed what and restores any earlier version. No AI. The cards in this picture are made up for the demo.',shots:[['cut','Docs'],['cut-live','Live with your team'],['cut-history','Version history']]},
 {k:']',v:'drills',g:'Practice',name:'Drills',blurb:'Speed words, card drills, tongue twisters, a WPM test, a drill timer, and a recorder for practice speeches that tracks your words a minute.',shots:[['drills','Speed words'],['drills-test','WPM test'],['drills-timer','Timer']]},
 {k:'',v:'squad',g:'Team',name:'Team workspaces',blurb:'A whole shared Podium for your team: tournaments, docs, flows and notes everyone has, kept the same through Podium Cloud and encrypted before it leaves your computer. Coaches get a squad dashboard with each debater’s drill streak, tasks, next round and record. New workspaces start with a sample set, or a copy of your own Podium.',shots:[['workspaces','Workspace menu'],['squad','Squad dashboard']]},
 {k:'',v:'phone',g:'Team',name:'On your phone',blurb:'Open Podium on your phone at a tournament: your next round, judge, opponent and a speech timer on top, with partner chat. Add it to your home screen from the browser.',shots:[['phone','Tournament day']]},
 {k:'⌘K',v:'palette',g:'',name:'Find anything',blurb:'Press ⌘K (Ctrl+K on Windows) anywhere to jump to a page, a tournament or a flow, or to do something, including every button on the page you’re on. Press ? for every shortcut. Try ⌘K on this site too.',shots:[['palette','⌘K']]},
];
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const src=(n,w)=>`shots/${n}${w?'-960':''}.webp`;

/* ---------------- tour ---------------- */
const root=$('#tour');
if(root){
  const side=$('.tside',root),stage=$('.stage',root),cap=$('.tcap',root),prog=$('.prog',root),ttl=$('.ttl',root),cnt=$('.cnt',root),play=$('.play',root);
  let pi=0,si=0,timer=null,playing=!reduce,t0=0,DUR=7000,raf=0,visible=false;
  let g=null;side.innerHTML=PAGES.map((p,i)=>{let h='';if(p.g!==g){g=p.g;if(g)h+=`<span class="grp">${g}</span>`}
    return h+`<button type="button" data-i="${i}" aria-label="${esc(p.name)}"><span>${esc(p.name)}</span>${p.k?`<kbd>${p.k}</kbd>`:''}</button>`}).join('');
  const img=()=>$('img',stage);
  function show(i,s=0,user){
    pi=(i+PAGES.length)%PAGES.length;si=s;const p=PAGES[pi],[n,lab]=p.shots[si];
    $$('button',side).forEach(b=>{const on=+b.dataset.i===pi;b.classList.toggle('on',on);b.setAttribute('aria-current',on?'true':'false');if(on&&user&&matchMedia('(max-width:820px)').matches)b.scrollIntoView({block:'nearest',inline:'center',behavior:reduce?'auto':'smooth'})});
    const im=new Image();im.alt=`Podium’s ${p.name} page${p.shots.length>1?' ('+lab+')':''}, with sample data`;
    im.srcset=`${src(n,1)} 960w, ${src(n)} 1440w`;im.sizes='(max-width:820px) 100vw, 920px';im.src=src(n);im.decoding='async';
    const put=()=>{const old=img();if(old){im.classList.add('in');old.after(im);setTimeout(()=>old.remove(),720)}else stage.prepend(im);
      if(!reduce){const sw=$('.sweep',stage);sw.classList.remove('go');void sw.offsetWidth;sw.classList.add('go')}
      spots(n);lensSrc(im.currentSrc||im.src)};
    im.decode?im.decode().then(put,put):(im.onload=put);
    ttl.textContent=`Podium — ${p.name}${p.shots.length>1?' · '+lab:''}`;cnt.textContent=`${pi+1} / ${PAGES.length}`;
    const hs=HS[n]||[];
    cap.innerHTML=`<div><h3>${p.k?`<span class="k">${p.k}</span>`:''}${esc(p.name)}</h3><p>${esc(p.blurb)}</p></div>
      ${p.shots.length>1?`<div class="shtabs" role="tablist" aria-label="Views of ${esc(p.name)}">${p.shots.map(([x,l],j)=>`<button type="button" role="tab" aria-selected="${j===si}" class="${j===si?'on':''}" data-s="${j}">${esc(l)}</button>`).join('')}</div>`:'<div></div>'}
      ${hs.length?`<ol>${hs.map((h,j)=>`<li data-h="${j}"><b>${j+1}</b>${esc(h.t)}</li>`).join('')}</ol>`:''}`;
    // the next picture loads ahead
    const nx=nextOf(pi,si);const pre=new Image();pre.src=src(PAGES[nx[0]].shots[nx[1]][0],matchMedia('(max-width:820px)').matches);
    t0=performance.now();
  }
  function spots(n){$$('.hs',stage).forEach(x=>x.remove());(HS[n]||[]).forEach((h,j)=>{const b=document.createElement('button');b.type='button';b.className='hs';b.style.left=h.x+'%';b.style.top=h.y+'%';b.style.animationDelay=(.5+j*.12)+'s';
    b.innerHTML=`${j+1}<span class="tip ${h.y<22?'below':''}" role="tooltip">${esc(h.t)}</span>`;b.setAttribute('aria-label',`${j+1}: ${h.t}`);
    if(h.x>80)b.querySelector('.tip').style.transform='translateX(-85%)';if(h.x<14)b.querySelector('.tip').style.transform='translateX(-15%)';
    b.addEventListener('mouseenter',pause);stage.appendChild(b)})}
  const nextOf=(i,s)=>s+1<PAGES[i].shots.length?[i,s+1]:[(i+1)%PAGES.length,0];
  const prevOf=(i,s)=>s>0?[i,s-1]:[(i-1+PAGES.length)%PAGES.length,PAGES[(i-1+PAGES.length)%PAGES.length].shots.length-1];
  function setPlay(on){playing=on;play.textContent=on?'❚❚ Pause':'▶ Play';play.setAttribute('aria-pressed',on);t0=performance.now();prog.style.width='0'}
  function pause(){if(playing)setPlay(false)}
  function tick(now){raf=requestAnimationFrame(tick);if(!playing||!visible||document.hidden){t0=now-(parseFloat(prog.style.width)||0)/100*DUR;return}
    const f=Math.min(1,(now-t0)/DUR);prog.style.width=(f*100)+'%';if(f>=1){const [a,b]=nextOf(pi,si);show(a,b)}}
  side.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;pause();show(+b.dataset.i,0,true)});
  cap.addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(b){pause();show(pi,+b.dataset.s)}});
  cap.addEventListener('mouseover',e=>{const li=e.target.closest('[data-h]');$$('.hs',stage).forEach((x,j)=>x.classList.toggle('lit',!!li&&j===+li.dataset.h))});
  cap.addEventListener('mouseleave',()=>$$('.hs',stage).forEach(x=>x.classList.remove('lit')));
  $('.prev',root).onclick=()=>{pause();const [a,b]=prevOf(pi,si);show(a,b,true)};
  $('.next',root).onclick=()=>{pause();const [a,b]=nextOf(pi,si);show(a,b,true)};
  play.onclick=()=>setPlay(!playing);
  // swipe on phones
  let sx=null;stage.addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});
  stage.addEventListener('touchend',e=>{if(sx==null)return;const dx=e.changedTouches[0].clientX-sx;sx=null;if(Math.abs(dx)<40)return;pause();const [a,b]=dx<0?nextOf(pi,si):prevOf(pi,si);show(a,b,true)});
  // a magnifier follows the cursor over the picture
  const lens=document.createElement('div');lens.className='lens';lens.setAttribute('aria-hidden','true');stage.appendChild(lens);
  const sw=document.createElement('div');sw.className='sweep';sw.setAttribute('aria-hidden','true');stage.prepend(sw);
  let lensURL='';function lensSrc(u){lensURL=u.replace('-960.webp','.webp');lens.style.backgroundImage=`url("${lensURL}")`}
  if(matchMedia('(pointer:fine)').matches){
    stage.addEventListener('pointermove',e=>{if(e.target.closest('.hs')){stage.classList.remove('zoom');return}
      const r=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,k=1440/r.width*1.05;stage.classList.add('zoom');
      lens.style.left=Math.min(r.width-220,Math.max(0,x-110))+'px';lens.style.top=Math.min(r.height-150,Math.max(0,y-75))+'px';
      lens.style.backgroundSize=`${r.width*k}px ${r.height*k}px`;lens.style.backgroundPosition=`${-(x*k-110)}px ${-(y*k-75)}px`});
    stage.addEventListener('pointerenter',pause);
    stage.addEventListener('pointerleave',()=>stage.classList.remove('zoom'));
  }
  new IntersectionObserver(es=>es.forEach(e=>{visible=e.isIntersecting}),{threshold:.35}).observe(root);
  window.podiumTour={go(k){const i=PAGES.findIndex(p=>p.k===k||p.v===k);if(i<0)return false;pause();show(i,0,true);return true}};
  setPlay(playing);show(0);raf=requestAnimationFrame(tick);
  // the app's page keys open that page in the tour (this runs before the older handler, which highlights the grid)
  addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
    const k=e.key.length===1?e.key.toUpperCase():'';
    if(k&&PAGES.some(p=>p.k===k)){e.stopImmediatePropagation();window.podiumTour.go(k);$$('.f').forEach(f=>f.classList.toggle('on',f.dataset.k===k));root.scrollIntoView({block:'start',behavior:reduce?'auto':'smooth'});return}
    if(visible&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){e.preventDefault();$(e.key==='ArrowRight'?'.next':'.prev',root).click()}},true);
  // the page cards below open the tour too
  $$('.f[data-k]').forEach(f=>{f.tabIndex=0;f.setAttribute('role','button');const go=()=>{window.podiumTour.go(f.dataset.k);root.scrollIntoView({block:'start',behavior:reduce?'auto':'smooth'})};
    f.addEventListener('click',go);f.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}})});
}

/* ---------------- try it: flow ---------------- */
const fl=$('#demo-flow');
if(fl){
  const args=$$('.a1',fl),ins=$$('input',fl),clk=$('.clock',fl),go=$('[data-f=go]',fl),end=$('[data-f=end]',fl),rs=$('[data-f=reset]',fl);
  let left=480,iv=null;const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const stop=()=>{clearInterval(iv);iv=null;go.textContent='Start 2AC';go.classList.remove('on')};
  go.onclick=()=>{if(iv)return stop();go.textContent='Pause';go.classList.add('on');ins[ins.findIndex(i=>!i.value)]?.focus();
    iv=setInterval(()=>{left=Math.max(0,left-1);clk.textContent=fmt(left);clk.classList.toggle('low',left<=30);if(!left){stop();end.click()}},reduce?1000:125)};
  end.onclick=()=>{stop();args.forEach((a,i)=>{a.classList.remove('drop','ok');void a.offsetWidth;a.classList.add(ins[i].value.trim()?'ok':'drop')});
    const d=args.filter(a=>a.classList.contains('drop')).length;$('.df',fl).textContent=d?`${d} argument${d>1?'s':''} dropped. In the app they go to the “Dropped by the aff” list so the block can extend them.`:'Nothing dropped. Clean 2AC.'};
  rs.onclick=()=>{stop();left=480;clk.textContent=fmt(left);clk.classList.remove('low');args.forEach(a=>a.classList.remove('drop','ok'));ins.forEach((x,i)=>x.value=i?'':x.defaultValue);$('.df',fl).textContent='The timer runs at 4× speed here.'};
}

/* ---------------- try it: cut a card ---------------- */
const cc=$('#demo-cut');
if(cc){
  const box=$('.ctext',cc),stat=$('.stat',cc);
  box.innerHTML=box.textContent.trim().split(/\s+/).map(w=>`<span class="w">${esc(w)}</span>`).join(' ');
  const ws=$$('.w',box);
  const upd=()=>{const n=ws.filter(w=>w.classList.contains('h')).length;stat.textContent=`${n} words highlighted · about ${Math.max(n?1:0,Math.round(n/4.5))} sec at 270 wpm`};
  const sel=()=>{const s=getSelection();if(!s.rangeCount||s.isCollapsed)return [];return ws.filter(w=>s.containsNode(w,true))};
  let last=[];box.addEventListener('mouseup',()=>{last=sel()});box.addEventListener('keyup',()=>{last=sel()});
  cc.addEventListener('mousedown',e=>{if(e.target.closest('[data-c]'))e.preventDefault()});
  cc.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;const c=b.dataset.c;
    if(c==='read'){cc.classList.toggle('read');b.classList.toggle('on');b.textContent=cc.classList.contains('read')?'Whole card':'Read mode';return}
    if(c==='reset'){ws.forEach(w=>w.className='w');cc.classList.remove('read');$('[data-c=read]',cc).textContent='Read mode';upd();return}
    let t=sel();if(!t.length)t=last;if(!t.length){stat.textContent='Select some words first';return}
    const on=!t.every(w=>w.classList.contains(c));t.forEach(w=>{w.classList.toggle(c,on);if(c==='h'&&on)w.classList.add('u');if(c==='u'&&!on)w.classList.remove('h','e')});
    getSelection().removeAllRanges();last=[];upd()});
  upd();
}

/* ---------------- try it: speed words ---------------- */
const sp=$('#demo-speed');
if(sp){
  const words='Single payer ends job lock because coverage follows the person. Workers switch to better jobs, small firms hire without paying for a group plan, and the whole economy matches people to work more efficiently. That outweighs the disadvantage on probability and timeframe.'.split(' ');
  const out=$('.word',sp),rng=$('input',sp),val=$('.wpm',sp),pos=$('.pos',sp),go=$('[data-s=go]',sp);let i=0,t=null;
  const orp=w=>{const k=Math.min(Math.floor((w.length-1)/3)+ (w.length>1?1:0),w.length-1);return esc(w.slice(0,k))+'<span class="o">'+esc(w[k])+'</span>'+esc(w.slice(k+1))};
  const step=()=>{out.innerHTML=orp(words[i]);pos.textContent=`${i+1} of ${words.length}`;const extra=/[.,]$/.test(words[i])?1.6:1;i++;
    if(i>=words.length){i=0;t=null;go.textContent='Start';go.classList.remove('on');return}t=setTimeout(step,60000/+rng.value*extra)};
  go.onclick=()=>{if(t){clearTimeout(t);t=null;go.textContent='Start';go.classList.remove('on');return}go.textContent='Stop';go.classList.add('on');step()};
  rng.oninput=()=>{val.textContent=rng.value+' wpm'};pos.textContent=`0 of ${words.length}`;
}

/* ---------------- try it: pref a judge ---------------- */
const pj=$('#demo-prefs');
if(pj){
  const rows=$$('.jr',pj),lim=$('.lim',pj);
  const upd=()=>{const t1=rows.filter(r=>r.dataset.t==='1').length,st=rows.filter(r=>r.dataset.t==='S').length;
    lim.innerHTML=`Tier 1: <b>${t1} / 2</b> · Strikes: <b>${st} / 1</b>`;lim.classList.toggle('bad',t1>2||st>1);
    // sort by tier like the app does, with a small move
    const order=[...rows].sort((a,b)=>(a.dataset.t==='S'?9:+a.dataset.t||8)-(b.dataset.t==='S'?9:+b.dataset.t||8));
    const first=rows.map(r=>r.getBoundingClientRect().top);order.forEach(r=>pj.querySelector('.pj').appendChild(r));
    if(!reduce)rows.forEach((r,i)=>{const d=first[i]-r.getBoundingClientRect().top;if(d){r.style.transition='none';r.style.transform=`translateY(${d}px)`;requestAnimationFrame(()=>{r.style.transition='';r.style.transform=''})}})};
  pj.addEventListener('click',e=>{const b=e.target.closest('.tiers button');if(!b)return;const r=b.closest('.jr');r.dataset.t=b.dataset.t;$$('button',r).forEach(x=>x.classList.toggle('on',x===b));upd()});
  upd();
}

/* ---------------- reveal sections as you scroll ---------------- */
if(!reduce&&'IntersectionObserver' in window){
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target)}}),{threshold:.12});
  $$('.band .wrap>*:not(.grid), .demo, .f').forEach((el,i)=>{el.classList.add('rvl');if(el.classList.contains('f')||el.classList.contains('demo'))el.style.transitionDelay=(i%4)*70+'ms';io.observe(el)});
}

/* ---------------- ⌘K: find anything on this site ---------------- */
const ITEMS=[...PAGES.map(p=>({kind:'Page',name:p.name,key:p.k,run:()=>{window.podiumTour&&window.podiumTour.go(p.k);$('#tour')?.scrollIntoView({behavior:reduce?'auto':'smooth'})}})),
  {kind:'Try',name:'Flow a speech and catch the drops',run:()=>$('#demo-flow')?.scrollIntoView({behavior:'smooth',block:'center'})},
  {kind:'Try',name:'Cut a card',run:()=>$('#demo-cut')?.scrollIntoView({behavior:'smooth',block:'center'})},
  {kind:'Try',name:'Speed words',run:()=>$('#demo-speed')?.scrollIntoView({behavior:'smooth',block:'center'})},
  {kind:'Try',name:'Pref a judge',run:()=>$('#demo-prefs')?.scrollIntoView({behavior:'smooth',block:'center'})},
  {kind:'Get',name:'Download for Mac (Apple silicon)',href:'https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-mac-arm64.dmg'},
  {kind:'Get',name:'Download for Mac (Intel)',href:'https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-mac-x64.dmg'},
  {kind:'Get',name:'Download for Windows',href:'https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-Setup.exe'},
  {kind:'Site',name:'Get it running (setup help)',href:'setup.html'},
  {kind:'Site',name:'Terms of Service',href:'terms.html'},{kind:'Site',name:'Privacy Policy',href:'privacy.html'},
  {kind:'Site',name:'Disclaimers and credits',href:'disclaimer.html'},
  {kind:'Site',name:'Report a bug or idea on GitHub',href:'https://github.com/parkerhuynh/Podium/issues'}];
function openPal(){if($('.pal'))return closePal();const w=document.createElement('div');w.className='pal';w.setAttribute('role','dialog');w.setAttribute('aria-modal','true');w.setAttribute('aria-label','Find anything');
  w.innerHTML=`<div class="box"><input type="text" placeholder="Go to a page, try a demo or download" aria-label="Search the site" autocomplete="off"><ul role="listbox"></ul><div class="ft m">↑↓ to move · enter to open · esc to close</div></div>`;
  document.body.appendChild(w);const inp=$('input',w),ul=$('ul',w);let sel=0,list=[];
  const draw=()=>{const q=inp.value.toLowerCase().trim();list=ITEMS.filter(x=>!q||(x.name+' '+x.kind).toLowerCase().includes(q));sel=Math.min(sel,Math.max(0,list.length-1));
    ul.innerHTML=list.map((x,i)=>`<li role="option" aria-selected="${i===sel}" class="${i===sel?'on':''}" data-i="${i}"><span class="m">${x.kind}</span><span>${esc(x.name)}</span>${x.key?`<kbd>${x.key}</kbd>`:'<span></span>'}</li>`).join('')||'<li><span></span><span class="m">nothing found</span></li>';
    $('li.on',ul)?.scrollIntoView({block:'nearest'})};
  const run=i=>{const x=list[i];if(!x)return;closePal();if(x.href)location.href=x.href;else x.run()};
  inp.addEventListener('input',()=>{sel=0;draw()});
  inp.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();sel=Math.min(list.length-1,sel+1);draw()}else if(e.key==='ArrowUp'){e.preventDefault();sel=Math.max(0,sel-1);draw()}else if(e.key==='Enter'){e.preventDefault();run(sel)}else if(e.key==='Escape')closePal()});
  ul.addEventListener('click',e=>{const li=e.target.closest('[data-i]');if(li)run(+li.dataset.i)});
  w.addEventListener('mousedown',e=>{if(e.target===w)closePal()});
  draw();inp.focus()}
function closePal(){$('.pal')?.remove()}
addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&(e.key==='k'||e.key==='K')){e.preventDefault();openPal()}else if(e.key==='Escape')closePal()});
$$('[data-pal]').forEach(b=>b.addEventListener('click',openPal));
const mac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);$$('.kbtn kbd').forEach(k=>k.textContent=mac?'⌘K':'Ctrl+K');
})();
