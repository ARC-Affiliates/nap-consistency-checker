/* ARC Affiliates NAP consistency checker. Runs entirely in the browser: the only request is this site's own
   abbreviation file (/assets/tools/usps-abbreviations.json). Nothing typed here is sent or stored. ES2019, no dependencies. */
(function () {
  'use strict';
  var d = document, root = d.getElementById('nap');
  if (!root) return;
  var AB = null, list = d.getElementById('nap-listings'), tpl = d.getElementById('nap-tpl'), out = d.getElementById('nap-out');
  var FIELDS = [['name', 'Name'], ['addr1', 'Address'], ['addr2', 'Suite / unit'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'], ['phone', 'Phone'], ['web', 'Website']];
  var WEIGHT = { name: 2, phone: 2 };
  var SOURCES = ['Google Business Profile', 'Apple Maps', 'Bing Places', 'Yelp', 'Facebook', 'BBB', 'Nextdoor', 'Angi', 'Yellow Pages', 'Own website', 'Other'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function light(s) { return String(s || '').toLowerCase().replace(/[.,]+$/g, '').replace(/\s+/g, ' ').trim(); }

  /* ---------- normalisers: return {v: comparable value, notes: [what was normalised]} ---------- */
  function nName(s) {
    var notes = [], v = light(s).replace(/&/g, ' and ').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    AB.legal_suffixes.forEach(function (x) { var re = new RegExp('\\s' + x + '$'); if (re.test(v)) { v = v.replace(re, ''); notes.push('legal suffix "' + x.toUpperCase() + '" ignored'); } });
    v = v.replace(/^the\s/, '');
    return { v: v.trim(), notes: notes };
  }
  function nStreet(s) {
    var t = ' ' + light(s).replace(/[.,]/g, ' ').replace(/\s+/g, ' ') + ' ';
    [AB.street, AB.direction].forEach(function (map) {
      Object.keys(map).sort(function (a, b) { return b.length - a.length; }).forEach(function (k) { t = t.split(' ' + k + ' ').join(' ' + map[k] + ' '); });
    });
    return { v: t.trim(), notes: [] };
  }
  function nUnit(s) {
    var t = light(s).replace(/[.,]/g, ' ').replace(/#\s*/g, 'ste ').replace(/\s+/g, ' ').trim();
    Object.keys(AB.unit).forEach(function (k) { if (k !== '#') t = t.replace(new RegExp('^' + k + '\\b'), AB.unit[k]); });
    return { v: t, notes: [] };
  }
  function nState(s) { var t = light(s); if (AB.state_names[t]) return { v: AB.state_names[t].toLowerCase(), notes: [] }; return { v: t.replace(/[^a-z]/g, ''), notes: [] }; }
  function nZip(s) { var m = /(\d{5})(?:-?(\d{4}))?/.exec(s || ''); return { v: m ? m[1] : light(s), notes: m && m[2] ? ['ZIP+4 compared as 5 digits'] : [] }; }
  function nPhone(s) {
    var dg = String(s || '').replace(/\D/g, ''), notes = [];
    if (dg.length === 11 && dg[0] === '1') dg = dg.slice(1);
    if (dg && dg.length !== 10) notes.push('not a 10-digit US number');
    if (AB.toll_free.indexOf(dg.slice(0, 3)) >= 0) notes.push('toll-free number');
    return { v: dg, notes: notes };
  }
  function nWeb(s) {
    var t = String(s || '').trim().toLowerCase(), notes = [];
    if (!t) return { v: '', notes: notes };
    if (/^http:\/\//.test(t)) notes.push('http, not https');
    t = t.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
    return { v: t, notes: notes };
  }
  var NORM = { name: nName, addr1: nStreet, addr2: nUnit, city: function (s) { return { v: light(s), notes: [] }; }, state: nState, zip: nZip, phone: nPhone, web: nWeb };

  function compare(field, ref, val) {
    var r = String(ref || '').trim(), v = String(val || '').trim();
    if (!r && !v) return { s: 'match', why: '' };
    if (field === 'addr2' && (!r || !v)) return { s: 'mismatch', why: r ? 'suite or unit missing on this listing' : 'this listing adds a suite or unit your reference does not have' };
    if (!v) return { s: 'missing', why: 'not shown on this listing' };
    if (!r) return { s: 'missing', why: 'no reference value to compare' };
    var nr = NORM[field](r), nv = NORM[field](v);
    if (field === 'phone' && nv.notes.indexOf('not a 10-digit US number') >= 0) return { s: 'mismatch', why: 'not a 10-digit US number' };
    if (light(r) === light(v)) return { s: 'match', why: nv.notes.join('; ') };
    if (nr.v === nv.v) {
      var why = nv.notes.concat(nr.notes).filter(function (x, i, a) { return a.indexOf(x) === i; });
      if (field === 'web' && /^http:/i.test(v) !== /^http:/i.test(r)) why.push('http vs https');
      return { s: 'format', why: why.length ? why.join('; ') : 'same after normalising abbreviations, case and punctuation' };
    }
    if (field === 'phone') return { s: 'mismatch', why: 'a different number' + (nv.notes.length ? ' (' + nv.notes.join(', ') + ')' : '') + '; if it is a call-tracking number, put it in an additional phone field and keep your main number as primary' };
    if (field === 'web') return { s: 'mismatch', why: 'a different website' };
    if (field === 'city') return { s: 'mismatch', why: 'a different city name (aliases such as The Villages, Lady Lake and Oxford are real inconsistencies)' };
    return { s: 'mismatch', why: 'different content' };
  }

  /* ---------- free-text parsing: best effort; the user corrects the fields ---------- */
  function parseFree(text) {
    var f = {}, lines = String(text || '').split(/\n|\s{2,}|\s\|\s/).map(function (l) { return l.trim(); }).filter(Boolean), rest = [];
    var whole = lines.join('\n');
    var ph = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.exec(whole); if (ph) f.phone = ph[0].trim();
    var web = /(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|biz|us|co|info|io|pro|business)(\/[^\s]*)?/i.exec(whole.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '')); if (web) f.web = web[0];
    lines.forEach(function (l) {
      var csz = /^(.*?),?\s+([A-Za-z]{2})\.?,?\s+(\d{5}(?:-\d{4})?)\b/.exec(l);
      if (csz && AB.states.indexOf(csz[2].toUpperCase()) >= 0) {
        var before = csz[1], parts = before.split(',');
        f.zip = csz[3]; f.state = csz[2].toUpperCase();
        if (parts.length > 1) { f.city = parts.pop().trim(); var st = parts.join(',').trim(); if (st) assignStreet(st); } else f.city = before.trim();
        return;
      }
      if (ph && l.indexOf(ph[0].trim()) >= 0 && l.replace(ph[0], '').trim().length < 4) return;
      if (web && l.indexOf(web[0]) >= 0 && l.replace(web[0], '').trim().length < 4) return;
      rest.push(l);
    });
    function assignStreet(s) {
      var u = /(,?\s*(suite|ste\.?|unit|#|apt\.?|bldg\.?)\s*[\w-]+)$/i.exec(s);
      if (u) { f.addr2 = u[0].replace(/^,?\s*/, ''); s = s.slice(0, u.index).trim(); }
      f.addr1 = s;
    }
    rest.forEach(function (l) {
      if (!f.addr1 && /^\d+\s+\S/.test(l)) assignStreet(l);
      else if (!f.addr2 && /^(suite|ste\.?|unit|#|apt\.?|bldg\.?)\s*[\w-]+$/i.test(l)) f.addr2 = l;
      else if (!f.name) f.name = l;
    });
    return f;
  }

  /* ---------- UI ---------- */
  function addListing(data) {
    var n = list.children.length; if (n >= 10) return;
    var node = tpl.content.firstElementChild.cloneNode(true), id = 'l' + Date.now().toString(36) + n;
    node.querySelectorAll('[data-f]').forEach(function (inp) { var f = inp.getAttribute('data-f'); inp.id = id + '-' + f; var lb = node.querySelector('label[data-for="' + f + '"]'); if (lb) lb.setAttribute('for', inp.id); });
    var sel = node.querySelector('select'); SOURCES.forEach(function (s) { var o = d.createElement('option'); o.textContent = s; sel.appendChild(o); });
    sel.selectedIndex = Math.min(n, SOURCES.length - 1);
    if (data) { if (data.source) sel.value = data.source; FIELDS.forEach(function (f) { if (data[f[0]] !== undefined) node.querySelector('[data-f="' + f[0] + '"]').value = data[f[0]]; }); }
    node.querySelector('.nap-parse').addEventListener('click', function () {
      var p = parseFree(node.querySelector('.nap-free').value);
      FIELDS.forEach(function (f) { if (p[f[0]] !== undefined) node.querySelector('[data-f="' + f[0] + '"]').value = p[f[0]]; });
    });
    node.querySelector('.nap-remove').addEventListener('click', function () { if (list.children.length > 2) node.remove(); renumber(); });
    list.appendChild(node); renumber();
  }
  function renumber() { Array.prototype.forEach.call(list.children, function (c, i) { c.querySelector('.nap-no').textContent = 'Listing ' + (i + 1); }); }
  function readRef() { var r = {}; FIELDS.forEach(function (f) { r[f[0]] = d.getElementById('ref-' + f[0]).value; }); return r; }
  function readListings() {
    return Array.prototype.map.call(list.children, function (c) { var r = { source: c.querySelector('select').value }; FIELDS.forEach(function (f) { r[f[0]] = c.querySelector('[data-f="' + f[0] + '"]').value; }); return r; })
      .filter(function (r) { return FIELDS.some(function (f) { return String(r[f[0]]).trim(); }); });
  }
  var ICON = { match: '✓', format: '~', mismatch: '✕', missing: '–' }, WORD = { match: 'Match', format: 'Format only', mismatch: 'Mismatch', missing: 'Not shown' };
  var lastCsv = '';
  function runCompare() {
    if (!AB) { out.innerHTML = '<p>Loading…</p>'; return; }
    var ref = readRef(), ls = readListings();
    if (!FIELDS.some(function (f) { return String(ref[f[0]]).trim(); })) { out.innerHTML = '<p class="nap-msg"><strong>Fill in the reference first:</strong> the name, address and phone you consider correct.</p>'; return; }
    if (!ls.length) { out.innerHTML = '<p class="nap-msg"><strong>Add at least one listing</strong> to compare against the reference.</p>'; return; }
    var got = 0, max = 0, sentences = [], rows = [];
    var grid = FIELDS.map(function (f) {
      return ls.map(function (l) {
        var c = compare(f[0], ref[f[0]], l[f[0]]);
        if (c.s !== 'missing') { var w = WEIGHT[f[0]] || 1; max += w; got += c.s === 'match' ? w : (c.s === 'format' ? w * 0.5 : 0); }
        if (c.s === 'mismatch') sentences.push(l.source + ' shows ' + (String(l[f[0]]).trim() ? '"' + l[f[0]] + '"' : 'no ' + f[1].toLowerCase()) + ' for ' + f[1].toLowerCase() + '; your reference is ' + (String(ref[f[0]]).trim() ? '"' + ref[f[0]] + '"' : 'empty') + '. ' + c.why.charAt(0).toUpperCase() + c.why.slice(1) + '.');
        if (c.s === 'format') sentences.push(l.source + ': ' + f[1].toLowerCase() + ' "' + l[f[0]] + '" is the same as your reference but formatted differently (' + c.why + '). Fix it when convenient.');
        rows.push([l.source, f[1], l[f[0]], ref[f[0]], WORD[c.s], c.why]);
        return c;
      });
    });
    var score = max ? Math.round(100 * got / max) : 0;
    var bandTxt = score >= 95 ? 'Consistent.' : (score >= 80 ? 'Fix the format-only items when convenient.' : 'Real mismatches to correct.');
    var bandKey = score >= 95 ? 'consistent' : (score >= 80 ? 'format' : 'mismatch');
    var th = '<tr><th scope="col">Field</th><th scope="col">Your reference</th>' + ls.map(function (l) { return '<th scope="col">' + esc(l.source) + '</th>'; }).join('') + '</tr>';
    var body = FIELDS.map(function (f, i) {
      return '<tr><th scope="row">' + f[1] + '</th><td>' + esc(ref[f[0]]) + '</td>' + grid[i].map(function (c, j) {
        return '<td class="nap-' + c.s + '"' + (c.why ? ' title="' + esc(c.why) + '"' : '') + '><span class="nap-raw">' + esc(ls[j][f[0]]) + '</span><span class="nap-st"><b aria-hidden="true">' + ICON[c.s] + '</b> ' + WORD[c.s] + '</span></td>';
      }).join('') + '</tr>';
    }).join('');
    lastCsv = [['Source', 'Field', 'Listing value', 'Reference value', 'Status', 'Why']].concat(rows).map(function (r) { return r.map(function (x) { x = String(x == null ? '' : x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); }).join('\r\n');
    out.innerHTML = '<div class="nap-score nap-b-' + bandKey + '"><b>' + score + '</b><span>out of 100 · ' + bandTxt + '</span></div>' +
      '<div class="table-wrap"><table class="cmp nap-table"><thead>' + th + '</thead><tbody>' + body + '</tbody></table></div>' +
      (sentences.length ? '<h3>What to fix</h3><ul class="nap-list">' + sentences.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' : '<p class="nap-msg"><b aria-hidden="true">✓</b> <strong>Every listing matches your reference.</strong></p>') +
      '<div class="nap-actions"><button type="button" class="btn btn-ghost btn-sm" id="nap-copy">Copy the correct NAP</button><button type="button" class="btn btn-ghost btn-sm" id="nap-csv">Download CSV</button></div>';
    d.getElementById('nap-copy').addEventListener('click', function () { copy(napText(ref), this); });
    d.getElementById('nap-csv').addEventListener('click', function () {
      var a = d.createElement('a'); a.href = URL.createObjectURL(new Blob([lastCsv], { type: 'text/csv' })); a.download = 'nap-check.csv'; d.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
    if (typeof window.gtag === 'function') { try { window.gtag('event', 'tool_run', { tool: 'nap-checker', result_band: bandKey }); } catch (e) {} }
  }
  function napText(r) {
    var ph = nPhone(r.phone).v, pretty = ph.length === 10 ? '(' + ph.slice(0, 3) + ') ' + ph.slice(3, 6) + '-' + ph.slice(6) : r.phone;
    var addr = r.addr1 + (r.addr2 ? ', ' + r.addr2 : '');
    return ['Name: ' + r.name, 'Address: ' + addr, 'City, state, ZIP: ' + r.city + ', ' + r.state + ' ' + r.zip, 'Phone: ' + pretty, 'Phone (international, for schema): ' + (ph.length === 10 ? '+1' + ph : r.phone), 'Website: ' + r.web, '',
      'One line (Google, Yelp, BBB): ' + r.name + ', ' + addr + ', ' + r.city + ', ' + r.state + ' ' + r.zip + ', ' + pretty].join('\n');
  }
  function copy(t, b) {
    var done = function () { var o = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = o; }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, fb); else fb();
    function fb() { var ta = d.createElement('textarea'); ta.value = t; d.body.appendChild(ta); ta.select(); try { d.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
  }
  function example() {
    var ref = { name: 'Example Plumbing Co.', addr1: '100 Main Street', addr2: 'Suite 4', city: 'Leesburg', state: 'FL', zip: '34748', phone: '(352) 555-0199', web: 'https://exampleplumbing.com' };
    FIELDS.forEach(function (f) { d.getElementById('ref-' + f[0]).value = ref[f[0]]; });
    list.innerHTML = '';
    addListing({ source: 'Google Business Profile', name: 'Example Plumbing', addr1: '100 Main St.', addr2: 'Ste 4', city: 'Leesburg', state: 'FL', zip: '34748-1234', phone: '352-555-0199', web: 'https://www.exampleplumbing.com/' });
    addListing({ source: 'Yelp', name: 'Example Plumbing Co', addr1: '100 Main St', addr2: '', city: 'Leesburg', state: 'Florida', zip: '34748', phone: '(352) 555-0100', web: 'http://exampleplumbing.com' });
    addListing({ source: 'Facebook', name: 'Example Plumbing & Drain', addr1: '100 Main St', addr2: 'Suite 4', city: 'Fruitland Park', state: 'FL', zip: '34748', phone: '(800) 555-0123', web: 'exampleplumbing.com' });
    runCompare();
  }
  d.getElementById('nap-add').addEventListener('click', function () { addListing(); });
  d.getElementById('nap-run').addEventListener('click', runCompare);
  d.getElementById('nap-example').addEventListener('click', example);
  d.getElementById('nap-clear').addEventListener('click', function () { FIELDS.forEach(function (f) { d.getElementById('ref-' + f[0]).value = ''; }); list.innerHTML = ''; addListing(); addListing(); out.innerHTML = ''; });
  root.classList.add('js-on');
  fetch('usps-abbreviations.json').then(function (r) { return r.json(); }).then(function (j) { AB = j; addListing(); addListing(); }).catch(function () { out.innerHTML = '<p class="nap-msg"><strong>Error</strong> The abbreviation file did not load. Reload the page.</p>'; });
  window.__napTest = function (ab) { AB = ab || AB; return { compare: compare, parseFree: parseFree }; };
})();
