/* Open-category assessment shared by the planner and the tests.
   Pure function: it returns message keys (see i18n.js), never text.
   The sub-category itself comes from OperationsRules, so both screens
   always agree. */

import * as OperationsRules from '../operations/rules.js';

function assess(m) {
  const cls = m.droneClass || 'C2';
  const sub = OperationsRules.openSubcategory(cls).sub;
  const alt = Number(m.maxAltitude) || 0;
  const grb = Number(m.groundRiskBuffer) || 0;
  const items = [];
  function add(s, key, params) {
    items.push({ s, key, params: params || {} });
  }

  add(alt <= 120 ? 'ok' : 'fail', alt <= 120 ? 'chk.alt.ok' : 'chk.alt.fail', { alt });
  add(m.bvlos ? 'fail' : 'warn', m.bvlos ? 'chk.bvlos' : 'chk.vlos');

  if (m.assembly === 'yes') add('fail', 'chk.assembly.yes');
  else if (m.assembly === 'no') add('ok', 'chk.assembly.no');
  else add('warn', 'chk.assembly.unknown');

  if (sub === 'A3') {
    if (m.builtUp === 'yes') add('fail', 'chk.built.a3yes');
    else if (m.builtUp === 'no') add('ok', 'chk.built.a3no');
    else add('warn', 'chk.built.a3unknown');
  } else if (sub === 'A2') {
    add('warn', 'chk.a2');
  } else {
    add('warn', cls === 'C0' ? 'chk.a1c0' : 'chk.a1c1');
  }

  /* 1:1 rule: a planning convention, not an open-category obligation. */
  add(grb >= alt ? 'ok' : 'warn', grb >= alt ? 'chk.grb.ok' : 'chk.grb.small', { grb, alt });
  add('warn', 'chk.registration');
  if (cls !== 'C0') add('warn', sub === 'A2' ? 'chk.pilotA2' : 'chk.pilotA1A3');

  return {
    sub,
    items,
    forbidden: items.some((i) => {
      return i.s === 'fail';
    })
  };
}

/* One verdict from the category checks and the last airspace scan.
   scan: { done, noFly, needsAuth, failed, covered } */
function verdict(assessment, scan) {
  if (assessment.forbidden || scan.noFly) return 'forbidden';
  if (!scan.done || scan.failed || !scan.covered || scan.needsAuth) return 'verify';
  const open = assessment.items.some((i) => {
    return i.s === 'warn' && /unknown/.test(i.key);
  });
  return open ? 'verify' : 'ok';
}

export { assess, verdict };
