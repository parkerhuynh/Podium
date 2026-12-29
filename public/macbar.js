// The Mac app's menu bar item and Dock extras: what they show, and what their buttons do.
// Does nothing in a browser, on Windows, or in a Mac app installed before this.
const macPrefs = () => ({ bar: ['logo', 'off'].includes(S.settings.macBar) ? S.settings.macBar : 'count', dock: S.settings.macDock !== false, inDock: S.settings.macInDock !== false });

function macBarSettingsHTML() {
  const p = macPrefs(), onoff = (n, v) => seg(n, [['on', 'On'], ['off', 'Off']], v ? 'on' : 'off');
  return `<div data-st="look"><div class="lbl h">Mac menu bar and Dock</div>
      <label><span class="lbl">Menu bar</span><small class="sethint">Click it for your next round, the timer and shortcuts.</small>${seg('macbar', [['count', 'Countdown'], ['logo', 'Logo only'], ['off', 'Off']], p.bar)}</label>
      <label><span class="lbl">Dock badge and timer bar</span><small class="sethint">Minutes to your next round, and your timer, on the Dock icon.</small>${onoff('macdock', p.dock)}</label>
      <label><span class="lbl">Show Podium in the Dock</span><small class="sethint">Off keeps Podium in the menu bar only, and out of ⌘Tab.</small>${onoff('macindock', p.inDock)}</label>
    </div>`;
}
function macBarSettingsWire(segSet) {
  segSet('macbar', v => { S.settings.macBar = v; macSend(); });
  segSet('macdock', v => { S.settings.macDock = v === 'on'; macSend(); });
  segSet('macindock', v => { S.settings.macInDock = v === 'on'; macSend(); });
}

// Today's tournament and your next round in it, if there is one.
function macNext() {
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    const nx = tLive(t) && tNext4Me(t); if (!nx) continue;
    const sn = sideNames({ format: S.settings.flowFormat || 'hs' }), jn = nx.p.judge ? jdSplit(nx.p.judge) : [];
    const je = jn.length ? jdFind(jdIndex(), jn[0]) : null, pref = je && je.pref && je.pref.hist[0];
    const fl = tFlowFor(t, nx.r, nx.p);
    return { tid: t.id, tourn: t.name, name: nx.r.name, at: nx.r.at || '', done: nx.done, side: nx.side, sideName: sn[nx.side === 'A' ? 0 : 1],
      opp: nx.opp || 'TBA', room: nx.p.room || '', judge: nx.p.judge || '', pref: pref ? String(pref.place) : '', flow: fl ? fl.id : '' };
  }
  return null;
}
function macTimer() {
  const t = ui.ft, f = t && flows().find(x => x.id === t.flowId); if (!f) return null;
  const prep = t.kind !== 'speech', sn = sideNames(f), sp = fmt(f).speeches[f.cur || 0], P = fmt(f).prep * 60, pr = f.prep || {};
  return { kind: t.kind, running: !!t.running, left: Math.ceil(t.left), total: prep ? P : speechLen(f),
    label: prep ? sn[t.kind === 'A' ? 0 : 1] + ' prep' : sp ? sp[0] : 'Round over',
    prep: P ? [['A', sn[0], pr.A ?? P], ['N', sn[1], pr.N ?? P]] : [] };
}
let macLast = '';
function macSend() {
  const A = window.podiumApp && window.podiumApp.mac; if (!A) return;
  const state = { prefs: macPrefs(), next: macNext(), timer: macTimer(), hasFlow: !!curFlow(), logo: logoKey(), dark: isDark() };
  const s = JSON.stringify(state); if (s !== macLast) { macLast = s; A.update(state); }
}
// A click on a throwaway button, so these go through the same handlers as the buttons in Podium.
function macClick(attr, val) { const b = document.createElement('button'); b.setAttribute(attr, val); document.body.append(b); b.click(); b.remove(); }
function macCommand(c) {
  const n = macNext();
  if (c === 'go' || c === 'reset' || c === 'prepA' || c === 'prepN') { if (ui.ft && flows().some(f => f.id === ui.ft.flowId)) ui.flowId = ui.ft.flowId; timerAction(c); }
  else if (c === 'day') openDay(n ? tourns().find(t => t.id === n.tid) : null);
  else if (c === 'prep' && n) macClick('data-rpgo', JSON.stringify({ tourn: n.tourn, round: n.name, side: n.side === 'A' ? 'aff' : 'neg', opp: n.opp, judge: n.judge }));
  else if (c === 'flow' && n) { if (n.flow) macClick('data-tnflow', n.flow); else tDayFlow(tourns().find(t => t.id === n.tid)); }
  else if (c === 'drill') go('drills');
  else if (c === 'newflow') { closeDrawer(); go('flow'); addFlow(); save(); renderFlow(); }
  else if (c === 'cards') go('cards');
  else if (c === 'settings') openAppSettings();
  else if (c === 'hidebar') S.settings.macBar = 'logo', save();
  macSend();
}
if (window.podiumApp && window.podiumApp.mac) {
  window.podiumApp.mac.onCommand(macCommand);
  setInterval(() => { try { macSend(); } catch { } }, 1000);
}
