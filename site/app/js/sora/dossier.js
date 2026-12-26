/* SoraDossier — the documents the SORA wizard produces.

   The dossier is the object the authority reads. It has to exist in
   three forms: as data (JSON, for the file of the application), as a
   text that can be pasted into the applicant's own templates
   (Markdown), and as a printable document (HTML) with the structure a
   safety portfolio needs — a cover page, numbered sections, tables and
   the sources at the end.

   Pure module: it takes the dossier object and returns strings. */

import { t, lang } from '../shared/i18n.js';

function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isEmpty(v) {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
}

function dash(v) {
  return isEmpty(v) ? '—' : v;
}

function fmt(v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'number') return String(v);
  return String(v);
}

function dateOf(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!isFinite(d.getTime())) return String(iso);
  return d.toLocaleDateString(lang + '-CH') + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

/* ── Markdown ────────────────────────────────────────────────────── */

function mdTable(headers, rows) {
  const h = '| ' + headers.join(' | ') + ' |';
  const sep =
    '| ' +
    headers
      .map(() => {
        return '---';
      })
      .join(' | ') +
    ' |';
  const body = rows.map((r) => {
    return (
      '| ' +
      r
        .map((c) => {
          return String(c === null || c === undefined ? '' : c)
            .replace(/\|/g, '\\|')
            .replace(/\n/g, ' ');
        })
        .join(' | ') +
      ' |'
    );
  });
  return [h, sep].concat(body).join('\n');
}

function markdown(d) {
  const out = [];
  const m = d.meta || {};
  const adm = d.admissibility || {};
  const op = adm.insurance || {};

  out.push('# ' + (m.title || t('SORA 2.5 file')));
  out.push('');
  out.push('| | |');
  out.push('|---|---|');
  out.push('| ' + t('Operator') + ' | ' + fmt(adm.operator_name) + ' |');
  out.push('| ' + t('UAS operator number') + ' | ' + fmt(adm.operator_registration_number) + ' |');
  out.push('| ' + t('Generated on') + ' | ' + dateOf(m.generated) + ' |');
  out.push('| ' + t('Tool') + ' | ' + fmt(m.tool) + ' |');
  if (m.slot) out.push('| ' + t('Slot') + ' | ' + fmt(m.slot.reference) + ' |');
  out.push('');
  out.push('> ' + (d.notice || ''));
  out.push('');

  out.push('## 1. ' + t('Eligibility'));
  out.push('');
  out.push(
    t('**Applicable procedural route.**') + ' ' + fmt(adm.procedure_screening && adm.procedure_screening.detail)
  );
  out.push('');
  out.push(
    mdTable(
      [t('Check'), t('Status'), t('Detail')],
      (adm.checks || []).map((c) => {
        return [c.id + ' — ' + c.label, c.status, dash(c.detail)];
      })
    )
  );
  out.push('');
  out.push(
    t('**Insurance.**') +
      ' ' +
      fmt(op.insurer) +
      ', police ' +
      fmt(op.policy) +
      ', ' +
      t('sum insured CHF') +
      ' ' +
      fmt(op.sum_chf) +
      ', ' +
      t('valid until') +
      ' ' +
      fmt(op.valid_until) +
      '.'
  );
  out.push('');

  out.push('## 2. ' + t('Operator and aircraft'));
  out.push('');
  const u = d.operator_and_uas || {};
  out.push(
    mdTable(
      [t('Heading'), t('Value')],
      [
        [t('Design organisation'), fmt(u.design_organization)],
        [t('Model'), fmt(u.model)],
        [t('Maximum characteristic dimension (m)'), fmt(u.maximum_characteristic_dimension_m)],
        [t('Maximum speed (m/s)'), fmt(u.maximum_speed_m_s)],
        [t('MTOM (kg)'), fmt(u.mtom_kg)],
        [t('DVR or type certificate'), fmt(u.design_verification_report_or_type_certificate)],
        [t('Dangerous goods'), fmt(u.dangerous_goods)],
        [t('Mode of operation'), fmt(u.mode_of_operation)]
      ]
    )
  );
  out.push('');

  out.push('## 3. ' + t('Concept of operations'));
  out.push('');
  const c = d.conops || {};
  out.push(t('**Type of authorisation.**') + ' ' + fmt(c.requested_authorisation));
  out.push('');
  out.push(fmt(c.description));
  out.push('');
  out.push(t('**Operations manual structure.**') + ' ' + fmt(c.operations_manual_structure));
  out.push('');
  out.push(t('**Controlled ground area.**') + ' ' + fmt(c.controlled_ground_area));
  out.push('');

  out.push('## 4. ' + t('Volumes and figures'));
  out.push('');
  const v = d.volumes || {};
  const fg = v.flight_geography || {};
  const cv = v.contingency_volume || {};
  const ov = v.operational_volume || {};
  const ig = v.igrc_footprint || {};
  const aa = v.adjacent_area || {};
  out.push(
    mdTable(
      [t('Volume'), t('Value')],
      [
        [t('Flight geography — area (km²)'), fmt(fg.area_km2)],
        [t('Flight geography — maximum height (m AGL)'), fmt(fg.max_height_agl_m)],
        [t('Contingency volume — horizontal / vertical (m)'), fmt(cv.horizontal_m) + ' / ' + fmt(cv.vertical_m)],
        [t('Operational volume — ceiling (m)'), fmt(ov.ceiling_m)],
        [t('iGRC footprint — buffer (m)'), fmt(ig.extent_m)],
        [t('Adjacent area — lateral extension (km)'), fmt(aa.lateral_extent_km)]
      ]
    )
  );
  out.push('');
  out.push(t('**Figures to be attached.**'));
  out.push('');
  out.push(
    mdTable(
      [t('Ref.'), t('Figure'), t('Status'), t('Reference')],
      (v.figures || []).map((f) => {
        return [f.id, f.label, f.status, dash(f.reference)];
      })
    )
  );
  out.push('');

  out.push('## 5. ' + t('Ground risk'));
  out.push('');
  const gr = d.ground_risk || {};
  const g2 = gr.step2_intrinsic_ground_risk || {};
  const g3 = gr.step3_final_ground_risk || {};
  out.push(
    t('**Step #2 — iGRC.** Density band') +
      ' ' +
      fmt(g2.population_density_band) +
      ', ' +
      t('Table 2 column') +
      ' « ' +
      fmt(g2.table2_column) +
      ' », ' +
      t('iGRC =') +
      ' ' +
      fmt(g2.igrc) +
      '.'
  );
  out.push('');
  out.push(
    t('**Step #3 — GRC.**') +
      ' ' +
      mdTable(
        [t('Mitigation'), t('Robustness'), t('Credit')],
        (g3.mitigations || []).map((m) => {
          return [m.label, m.level_of_robustness, m.credit];
        })
      )
  );
  out.push('');
  out.push(t('**Final GRC') + ' : ' + fmt(g3.fgrc) + '.**');
  out.push('');

  out.push('## 6. ' + t('Air risk'));
  out.push('');
  const ar = d.air_risk || {};
  const a4 = ar.step4_initial_air_risk || {};
  const a6 = ar.step6_tactical_mitigation || {};
  out.push(
    t('**Step #4 — Initial ARC.**') +
      ' ' +
      fmt(a4.initial_arc) +
      ', ' +
      t('encounter category') +
      ' ' +
      fmt(a4.airspace_encounter_class) +
      '.'
  );
  out.push('');
  out.push(
    mdTable(
      [t('Strategic mitigation'), t('Effect')],
      (a4.strategic_mitigations || []).map((m) => {
        return [m.label, m.credit];
      })
    )
  );
  out.push('');
  out.push(t('**Residual ARC') + ' : ' + fmt(a4.residual_arc) + '.**');
  out.push('');
  out.push(
    t('**Step #6 — TMPR.**') +
      ' ' +
      fmt(a6.tmpr) +
      ' (robustesse ' +
      fmt(a6.tmpr_level_of_robustness) +
      '). ' +
      fmt(a6.note)
  );
  out.push('');

  out.push('## 7. ' + t('SAIL'));
  out.push('');
  out.push(
    t('**SAIL') +
      ' : ' +
      fmt((d.sail || {}).sail) +
      t('** — determined by') +
      ' ' +
      fmt((d.sail || {}).determined_from) +
      '.'
  );
  out.push('');

  out.push('## 8. ' + t('Containment'));
  out.push('');
  const ct = d.containment || {};
  const lim = ct.operational_limits || {};
  out.push(
    t('Operational limits: density') +
      ' ' +
      fmt(lim.density) +
      ', ' +
      t('assemblies') +
      ' ' +
      fmt(lim.assembly) +
      '. ' +
      t('Adjacent area') +
      ' : ' +
      fmt(ct.adjacent_area_lateral_extent_km) +
      ' km.'
  );
  out.push('');
  out.push(
    t('**Required containment robustness') + ' : ' + fmt(ct.required_robustness) + '** (' + fmt(ct.table) + ').'
  );
  out.push('');

  out.push('## 9. ' + t('Operational safety objectives'));
  out.push('');
  out.push(
    mdTable(
      [t('Objective'), t('Robustness'), t('Dependencies'), t('Evidence')],
      (d.safety_objectives || []).map((o) => {
        return [
          o.id + ' — ' + o.objective,
          o.robustness,
          (o.dependencies || []).join(', ') || '—',
          o.evidence || (o.declared ? t('self-declaration') : '—')
        ];
      })
    )
  );
  out.push('');

  const sp = d.safety_portfolio || {};
  out.push('## 10. ' + t('Safety portfolio'));
  out.push('');
  (sp.safety_claims || []).forEach((claim) => {
    out.push('### ' + claim.id + ' — ' + claim.title);
    out.push('');
    out.push(t('**Claim.**') + ' ' + claim.claim);
    out.push('');
    out.push(t('**Argument.**') + ' ' + claim.argument);
    out.push('');
    out.push(
      mdTable(
        [t('Source'), t('Element')],
        (claim.evidence || []).map((e) => {
          return [e.source, e.statement];
        })
      )
    );
    out.push('');
  });

  const erp = sp.emergency_response_plan || {};
  out.push('### 10.1 ' + t('Emergency response plan'));
  out.push('');
  out.push(
    mdTable(
      [t('Item'), t('Value'), t('Status')],
      (erp.items || []).map((i) => {
        return [i.label, dash(i.value), i.status];
      })
    )
  );
  out.push('');

  out.push('### 10.2 ' + t('HAZID — airspace hazards'));
  out.push('');
  out.push(
    mdTable(
      [t('Hazard'), t('Effect'), t('Mitigation'), t('Severity'), t('Status')],
      (sp.airspace_hazards || []).map((h) => {
        return [h.label, h.effect, dash(h.mitigation), dash(h.severity), h.status];
      })
    )
  );
  out.push('');

  out.push('### 10.3 ' + t('Compliance matrix'));
  out.push('');
  out.push(
    mdTable(
      [t('Ref.'), t('Requirement'), t('Source'), t('Robustness'), t('Evidence'), t('Owner'), t('Status')],
      (sp.compliance_matrix || []).map((r) => {
        return [r.id, r.claim, r.source, dash(r.robustness), dash(r.evidence), dash(r.owner), r.status];
      })
    )
  );
  out.push('');

  out.push('### 10.4 ' + t('List of master documents'));
  out.push('');
  out.push(
    mdTable(
      [t('Ref.'), t('Document'), t('Version'), t('Status'), t('Owner')],
      (sp.master_data_list || []).map((r) => {
        return [r.id, r.document, dash(r.version), r.status, dash(r.owner)];
      })
    )
  );
  out.push('');

  out.push('## 11. ' + t('Blocking points and points of attention'));
  out.push('');
  if ((d.blockers || []).length) {
    out.push(
      mdTable(
        [t('Point'), t('Detail')],
        d.blockers.map((b) => {
          return [b.label, b.detail];
        })
      )
    );
  } else {
    out.push(t('No blocking point on the data entered.'));
  }
  out.push('');
  if ((d.warnings || []).length) {
    out.push(t('**Points of attention.**'));
    out.push('');
    d.warnings.forEach((w) => {
      out.push('- ' + w);
    });
    out.push('');
  }

  out.push('## ' + t('Annex — Sources'));
  out.push('');
  (m.references || []).forEach((r) => {
    out.push('- ' + r);
  });
  out.push('');
  out.push('---');
  out.push('');
  out.push(d.notice || '');
  return out.join('\n');
}

/* ── Compliance matrix as CSV ────────────────────────────────────── */

/* Semicolon separator: the spreadsheet a Swiss applicant opens by
   default expects it. */
function csv(dossier) {
  const rows = (dossier.safety_portfolio && dossier.safety_portfolio.compliance_matrix) || [];
  const head = [t('Reference'), t('Requirement'), t('Source'), t('Robustness'), t('Evidence'), t('Owner'), t('Status')];
  function cell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  }
  const lines = [head.map(cell).join(';')];
  rows.forEach((r) => {
    lines.push([r.id, r.claim, r.source, r.robustness, r.evidence, r.owner, r.status].map(cell).join(';'));
  });
  return lines.join('\r\n');
}

/* ── Printable document ──────────────────────────────────────────── */

function htmlTable(headers, rows) {
  const h =
    '<thead><tr>' +
    headers
      .map((x) => {
        return '<th>' + esc(x) + '</th>';
      })
      .join('') +
    '</tr></thead>';
  const b =
    '<tbody>' +
    rows
      .map((r) => {
        return (
          '<tr>' +
          r
            .map((c) => {
              return '<td>' + (c === null || c === undefined ? '' : String(c)) + '</td>';
            })
            .join('') +
          '</tr>'
        );
      })
      .join('') +
    '</tbody>';
  return '<table>' + h + b + '</table>';
}

function html(d) {
  const m = d.meta || {};
  const adm = d.admissibility || {};
  const sp = d.safety_portfolio || {};
  const sections = [];

  function section(n, title, body) {
    sections.push('<section><h2>' + n + '. ' + esc(title) + '</h2>' + body + '</section>');
  }

  section(
    1,
    t('Eligibility'),
    '<p class="lead">' +
      esc((adm.procedure_screening || {}).detail || '') +
      '</p>' +
      htmlTable(
        [t('Check'), t('Status'), t('Detail')],
        (adm.checks || []).map((c) => {
          return [c.id + ' — ' + c.label, c.status, c.detail || '—'];
        })
      ) +
      '<p class="small">' +
      t('Insurance') +
      ' : ' +
      esc((adm.insurance || {}).insurer || '—') +
      ', police ' +
      esc((adm.insurance || {}).policy || '—') +
      ', ' +
      t('sum insured CHF') +
      ' ' +
      esc((adm.insurance || {}).sum_chf || '—') +
      ', ' +
      t('valid until') +
      ' ' +
      esc((adm.insurance || {}).valid_until || '—') +
      '.</p>'
  );

  const u = d.operator_and_uas || {};
  section(
    2,
    t('Operator and aircraft'),
    '<p class="lead">' +
      esc(adm.operator_name || '') +
      ' — ' +
      esc(adm.operator_registration_number || '') +
      '</p>' +
      htmlTable(
        [t('Heading'), t('Value')],
        [
          [t('Design organisation'), u.design_organization || '—'],
          [t('Model'), u.model || '—'],
          [t('Maximum characteristic dimension (m)'), fmt(u.maximum_characteristic_dimension_m)],
          [t('Maximum speed (m/s)'), fmt(u.maximum_speed_m_s)],
          [t('MTOM (kg)'), fmt(u.mtom_kg)],
          [t('DVR or type certificate'), u.design_verification_report_or_type_certificate || '—'],
          [t('Dangerous goods'), u.dangerous_goods || '—'],
          [t('Mode of operation'), u.mode_of_operation || '—']
        ]
      )
  );

  const c = d.conops || {};
  section(
    3,
    t('Concept of operations'),
    '<p class="lead">' +
      esc(c.description || '') +
      '</p>' +
      htmlTable(
        [t('Heading'), t('Value')],
        [
          [t('Type of authorisation'), c.requested_authorisation || '—'],
          [t('Operations manual structure'), c.operations_manual_structure || '—'],
          [t('Controlled ground area'), fmt(c.controlled_ground_area)],
          [t('Density map grid'), c.population_density_map_grid || '—']
        ]
      )
  );

  const v = d.volumes || {};
  const fg = v.flight_geography || {};
  const cv = v.contingency_volume || {};
  section(
    4,
    t('Volumes and figures'),
    htmlTable(
      [t('Volume'), t('Value')],
      [
        [t('Flight geography — area (km²)'), fmt(fg.area_km2)],
        [t('Flight geography — maximum height (m AGL)'), fmt(fg.max_height_agl_m)],
        [t('Contingency — horizontal / vertical (m)'), fmt(cv.horizontal_m) + ' / ' + fmt(cv.vertical_m)],
        [t('Operational volume — ceiling (m)'), fmt((v.operational_volume || {}).ceiling_m)],
        [t('iGRC footprint — buffer (m)'), fmt((v.igrc_footprint || {}).extent_m)],
        [t('Adjacent area — lateral extension (km)'), fmt((v.adjacent_area || {}).lateral_extent_km)]
      ]
    ) +
      htmlTable(
        [t('Ref.'), t('Figure'), t('Status'), t('Reference')],
        (v.figures || []).map((f) => {
          return [f.id, f.label, f.status, f.reference || '—'];
        })
      )
  );

  const gr = d.ground_risk || {};
  section(
    5,
    t('Ground risk'),
    '<p class="lead">iGRC : ' +
      fmt((gr.step2_intrinsic_ground_risk || {}).igrc) +
      ' — bande ' +
      fmt((gr.step2_intrinsic_ground_risk || {}).population_density_band) +
      ', colonne « ' +
      fmt((gr.step2_intrinsic_ground_risk || {}).table2_column) +
      ' » (' +
      t('Table 2).') +
      '</p>' +
      htmlTable(
        [t('Mitigation'), t('Robustness'), t('Credit')],
        ((gr.step3_final_ground_risk || {}).mitigations || []).map((x) => {
          return [x.label, x.level_of_robustness, x.credit];
        })
      ) +
      '<p class="lead">' +
      t('Final GRC') +
      ' : <b>' +
      fmt((gr.step3_final_ground_risk || {}).fgrc) +
      '</b></p>'
  );

  const ar = d.air_risk || {};
  section(
    6,
    t('Air risk'),
    '<p class="lead">' +
      t('Initial ARC') +
      ' ' +
      fmt((ar.step4_initial_air_risk || {}).initial_arc) +
      ' (' +
      t('encounter category') +
      ' ' +
      fmt((ar.step4_initial_air_risk || {}).airspace_encounter_class) +
      ') — ' +
      t('Residual ARC') +
      ' ' +
      fmt((ar.step4_initial_air_risk || {}).residual_arc) +
      ' — TMPR ' +
      fmt((ar.step6_tactical_mitigation || {}).tmpr) +
      '.</p>' +
      htmlTable(
        [t('Strategic mitigation'), t('Effect')],
        ((ar.step4_initial_air_risk || {}).strategic_mitigations || []).map((x) => {
          return [x.label, x.credit];
        })
      )
  );

  section(
    7,
    'SAIL',
    '<p class="lead">SAIL <b>' +
      fmt((d.sail || {}).sail) +
      '</b> — ' +
      fmt((d.sail || {}).determined_from) +
      ' (' +
      t('Table 7).') +
      '</p>'
  );

  const ct = d.containment || {};
  section(
    8,
    t('Containment'),
    '<p class="lead">' +
      t('Adjacent area') +
      ' : ' +
      fmt(ct.adjacent_area_lateral_extent_km) +
      ' ' +
      t('km. Operational limits: density') +
      ' ' +
      fmt((ct.operational_limits || {}).density) +
      ', ' +
      t('assemblies') +
      ' ' +
      fmt((ct.operational_limits || {}).assembly) +
      '. ' +
      t('Required robustness') +
      ' : <b>' +
      fmt(ct.required_robustness) +
      '</b> (' +
      fmt(ct.table) +
      ').</p>'
  );

  section(
    9,
    t('Operational safety objectives'),
    htmlTable(
      [t('Objective'), t('Robustness'), t('Dependencies'), t('Evidence')],
      (d.safety_objectives || []).map((o) => {
        return [
          o.id + ' — ' + o.objective,
          o.robustness,
          (o.dependencies || []).join(', ') || '—',
          o.evidence || (o.declared ? t('self-declaration') : '—')
        ];
      })
    )
  );

  const claims = (sp.safety_claims || [])
    .map((claim) => {
      return (
        '<h3>' +
        esc(claim.id + ' — ' + claim.title) +
        '</h3>' +
        '<p><b>' +
        t('Claim.') +
        '</b> ' +
        esc(claim.claim) +
        '</p>' +
        '<p><b>' +
        t('Argument.') +
        '</b> ' +
        esc(claim.argument) +
        '</p>' +
        htmlTable(
          [t('Source'), t('Element')],
          (claim.evidence || []).map((e) => {
            return [e.source, e.statement];
          })
        )
      );
    })
    .join('');

  const erp = sp.emergency_response_plan || {};
  const haz = sp.airspace_hazards || [];
  const matrix = sp.compliance_matrix || [];
  const mdl = sp.master_data_list || [];

  section(
    10,
    t('Safety portfolio'),
    claims +
      '<h3>' +
      t('10.4 Emergency response plan') +
      '</h3>' +
      htmlTable(
        [t('Item'), t('Value'), t('Status')],
        (erp.items || []).map((i) => {
          return [i.label, i.value || '—', i.status];
        })
      ) +
      '<h3>' +
      t('10.5 HAZID — airspace hazards') +
      '</h3>' +
      htmlTable(
        [t('Hazard'), t('Effect'), t('Mitigation'), t('Severity'), t('Status')],
        haz.map((h) => {
          return [h.label, h.effect, h.mitigation || '—', h.severity || '—', h.status];
        })
      ) +
      '<h3>' +
      t('10.6 Compliance matrix') +
      '</h3>' +
      htmlTable(
        [t('Ref.'), t('Requirement'), t('Source'), t('Robustness'), t('Evidence'), t('Owner'), t('Status')],
        matrix.map((r) => {
          return [r.id, r.claim, r.source, r.robustness || '—', r.evidence || '—', r.owner || '—', r.status];
        })
      ) +
      '<h3>' +
      t('10.7 List of master documents') +
      '</h3>' +
      htmlTable(
        [t('Ref.'), t('Document'), t('Version'), t('Status'), t('Owner')],
        mdl.map((r) => {
          return [r.id, r.document, r.version || '—', r.status, r.owner || '—'];
        })
      )
  );

  const blockers = d.blockers || [];
  const warnings = d.warnings || [];
  section(
    11,
    t('Blocking points and points of attention'),
    (blockers.length
      ? htmlTable(
          [t('Point'), t('Detail')],
          blockers.map((b) => {
            return [b.label, b.detail];
          })
        )
      : '<p class="lead">' + t('No blocking point on the data entered.') + '</p>') +
      (warnings.length
        ? '<ul class="warn">' +
          warnings
            .map((w) => {
              return '<li>' + esc(w) + '</li>';
            })
            .join('') +
          '</ul>'
        : '')
  );

  const toc =
    '<nav class="toc"><b>' +
    t('Contents') +
    '</b><ol>' +
    sections
      .map((s, i) => {
        return '<li>' + esc(i + 1) + '. ' + esc(s.match(/<h2>(.*?)<\/h2>/)[1].replace(/^\d+\. /, '')) + '</li>';
      })
      .join('') +
    '</ol></nav>';

  return (
    '<!DOCTYPE html><html lang="' +
    lang +
    '"><head><meta charset="utf-8"><title>' +
    esc(m.title || t('SORA 2.5 file')) +
    '</title><style>' +
    '@page{size:A4;margin:20mm 16mm}' +
    'body{font:11pt/1.55 Inter,"Segoe UI",sans-serif;color:#1d2b3a;margin:0;background:#fff}' +
    '.cover{min-height:235mm;display:flex;flex-direction:column;justify-content:space-between;border-bottom:3px solid #2c4a6e;padding-bottom:18px;page-break-after:always}' +
    '.cover h1{font-size:21pt;margin:0 0 6px;color:#1d334e}' +
    '.cover .sub{color:#5b6b7c;font-size:11pt;margin:0}' +
    '.cover dl{display:grid;grid-template-columns:150px 1fr;gap:4px 14px;margin:0;font-size:10pt}' +
    '.cover dt{color:#5b6b7c}.cover dd{margin:0;font-weight:600}' +
    '.stamp{margin-top:26px;border:1px solid #d7dee6;border-radius:8px;padding:12px 14px;font-size:9.5pt;color:#43536a;background:#f7fafc}' +
    'section{page-break-inside:auto;margin:0 0 18px}h2{font-size:13pt;color:#1d334e;border-bottom:1px solid #d7dee6;padding-bottom:4px;margin:22px 0 10px}' +
    'h3{font-size:11pt;color:#2c4a6e;margin:16px 0 6px}' +
    'table{border-collapse:collapse;width:100%;margin:8px 0 14px;font-size:9.3pt}' +
    'th{background:#eef3f8;text-align:left;padding:5px 7px;border:1px solid #d7dee6;font-size:8.6pt;text-transform:uppercase;letter-spacing:.04em;color:#4a5b6d}' +
    'td{border:1px solid #d7dee6;padding:5px 7px;vertical-align:top}' +
    '.lead{font-size:10pt;margin:0 0 10px}.small{font-size:9pt;color:#5b6b7c}' +
    '.toc{font-size:9.6pt;margin:0 0 20px;columns:2;column-gap:22px}.toc ol{margin:6px 0 0;padding-left:18px}.toc li{margin-bottom:2px}' +
    '.warn li{margin-bottom:4px;font-size:9.4pt}' +
    '.refs{font-size:8.8pt;color:#5b6b7c;margin-top:26px;border-top:1px solid #d7dee6;padding-top:8px}' +
    '</style></head><body>' +
    '<div class="cover"><div>' +
    '<p class="sub">' +
    t('Federal Office of Civil Aviation — operational authorisation file, specific category') +
    '</p>' +
    '<h1>' +
    esc(m.title || t('SORA 2.5 file')) +
    '</h1>' +
    '<p class="sub">' +
    t('Operator') +
    ' : ' +
    esc(adm.operator_name || '—') +
    ' — ' +
    esc(adm.operator_registration_number || '—') +
    '</p>' +
    '<dl>' +
    '<dt>' +
    t('Generated on') +
    '</dt><dd>' +
    esc(dateOf(m.generated)) +
    '</dd>' +
    '<dt>' +
    t('Document') +
    '</dt><dd>' +
    esc(m.tool || '—') +
    '</dd>' +
    (m.slot ? '<dt>' + t('Slot') + '</dt><dd>' + esc(m.slot.reference) + '</dd>' : '') +
    '<dt>SAIL</dt><dd>' +
    esc((d.sail || {}).sail || '—') +
    '</dd>' +
    '<dt>' +
    t('Final GRC') +
    '</dt><dd>' +
    esc(((d.ground_risk || {}).step3_final_ground_risk || {}).fgrc || '—') +
    '</dd>' +
    '<dt>' +
    t('Residual ARC') +
    '</dt><dd>' +
    esc(((d.air_risk || {}).step4_initial_air_risk || {}).residual_arc || '—') +
    '</dd>' +
    '<dt>' +
    t('Containment') +
    '</dt><dd>' +
    esc((d.containment || {}).required_robustness || '—') +
    '</dd>' +
    '</dl>' +
    '<div class="stamp">' +
    esc(d.notice || '') +
    '</div>' +
    '</div><p class="small">' +
    t('Document prepared by the operator. The referenced items (MDL-01 to MDL-09) form an integral part of it.') +
    '</p></div>' +
    toc +
    sections.join('') +
    '<div class="refs"><b>' +
    t('Sources') +
    '</b><ul>' +
    (m.references || [])
      .map((r) => {
        return '<li>' + esc(r) + '</li>';
      })
      .join('') +
    '</ul></div>' +
    '</body></html>'
  );
}

export { markdown, csv, html };
