// node test/test.mjs: runs the checker against fixtures in a sandbox. Exit 1 on failure.
import { readFileSync } from 'node:fs'; import vm from 'node:vm'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const A = p => join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', p);
const el = () => ({ addEventListener() {}, classList: { add() {} }, value: '', innerHTML: '', children: [], querySelectorAll: () => [], content: { firstElementChild: null } });
function load(file, ids) {
  const els = Object.fromEntries(ids.map(i => [i, el()]));
  const ctx = { document: { getElementById: id => els[id] || null }, window: {}, fetch: () => new Promise(() => {}), navigator: {}, console, URL, setTimeout };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(readFileSync(A(file), 'utf8'), ctx); return ctx;
}
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const ab = JSON.parse(readFileSync(A('usps-abbreviations.json'), 'utf8'));
const nap = load('nap-checker.js', ['nap', 'nap-listings', 'nap-tpl', 'nap-out', 'nap-add', 'nap-run', 'nap-example', 'nap-clear']).__napTest(ab);
const C = (f, a, b) => nap.compare(f, a, b).s;
ok(C('addr1', '100 Main Street', '100 Main St.') === 'format', 'Street vs St. = format only');
ok(C('addr1', '100 Main Street', '200 Main Street') === 'mismatch', 'different street number = mismatch');
ok(C('addr2', 'Suite 4', '') === 'mismatch', 'suite missing on a listing = mismatch');
ok(C('addr2', 'Suite 4', '#4') === 'format', 'Suite 4 vs #4 = format only');
ok(C('phone', '(352) 555-0199', '1-352-555-0199') === 'format', 'phone format only');
ok(C('phone', '(352) 555-0199', '(352) 555-0100') === 'mismatch', 'different phone = mismatch');
ok(C('name', 'Example Plumbing Co.', 'Example Plumbing LLC') === 'format', 'legal suffixes ignored');
ok(C('name', 'Smith & Sons', 'Smith and Sons') === 'format', '& vs and = format only');
ok(C('zip', '34748', '34748-1234') === 'format', 'ZIP+4 = format only');
ok(C('state', 'FL', 'Florida') === 'format', 'Florida vs FL = format only');
ok(C('city', 'The Villages', 'Lady Lake') === 'mismatch', 'city aliases not guessed');
ok(C('web', 'https://x.com', 'http://www.x.com/') === 'format', 'www/http/trailing slash = format only');
const p = nap.parseFree('Example Plumbing Co\n100 Main St, Suite 4\nLeesburg, FL 34748\n(352) 555-0199\nexampleplumbing.com');
ok(p.name === 'Example Plumbing Co' && p.addr1 === '100 Main St' && /Suite 4/.test(p.addr2) && p.city === 'Leesburg' && p.state === 'FL' && p.zip === '34748' && p.phone === '(352) 555-0199' && p.web === 'exampleplumbing.com', 'free-text listing parsed into fields');
const kb = f => Math.round(readFileSync(A(f)).length / 1024);
ok(kb('nap-checker.js') < 30, 'nap-checker.js under 30 KB (' + kb('nap-checker.js') + ' KB)');
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
