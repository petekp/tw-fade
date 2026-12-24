import { execSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
const t0 = Date.now(), log = (...a) => console.error('DBG', ((Date.now() - t0) / 1000).toFixed(1), ...a)
const wait = ms => new Promise(r => setTimeout(r, ms))
const limit = (p, ms, what) => Promise.race([p, wait(ms).then(() => { throw new Error('LIMIT ' + what) })])
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' }
const root = path.resolve(import.meta.dirname, '../demo')
const css = { capblur0: '.palette-caption[data-state="open"]{filter:blur(0px)!important}', capnofilter: '.palette-caption{filter:none!important}', capnomask: '.palette-caption{mask:none!important;-webkit-mask:none!important}', notrans: '*,*::before,*::after{transition:none!important}', plain: 'input[type=radio],input[type=checkbox]{appearance:none!important;-webkit-appearance:none!important}', 'scroller-only': "*:not(.fade-option-label-scroller){mask-image:none!important;-webkit-mask-image:none!important}", 'glyphs-only': "*:not(.fade-option-label-scroller *){mask-image:none!important;-webkit-mask-image:none!important}", 'noblur': ".fade-option-label *{filter:none!important}", 'no-scroller': ".fade-option-label-scroller{mask-image:none!important;-webkit-mask-image:none!important}", 'only-stage': "*:not(.anybg-shader,.anybg-pattern,.anybg-rail){mask-image:none!important;-webkit-mask-image:none!important}", 'only-boxes': "*:not(.tw-fade-scroll:not(.anybg-rail)){mask-image:none!important;-webkit-mask-image:none!important}", 'only-line': "*:not(.fade-option-label-scroller,.fade-option-label-scroller *){mask-image:none!important;-webkit-mask-image:none!important}", 'only-small': "*:not(.palette-caption,.color-slider-track){mask-image:none!important;-webkit-mask-image:none!important}", 'only-rest': ":is(.anybg-shader,.anybg-pattern,.anybg-rail,.tw-fade-scroll:not(.anybg-rail),.fade-option-label-scroller,.fade-option-label-scroller *,.palette-caption,.color-slider-track){mask-image:none!important;-webkit-mask-image:none!important}", 'no-line': ".fade-option-label-scroller,.fade-option-label-scroller *{mask-image:none!important;-webkit-mask-image:none!important}", 'no-boxes': ".tw-fade-scroll:not(.anybg-rail){mask-image:none!important;-webkit-mask-image:none!important}", fix: '.anybg-shader{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}.anybg-stage[data-anybg-shader-state=ready] .anybg-pattern{display:none!important}', tm: '.color-slider-track{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', cm: '.palette-caption{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', lm: '.fade-option-label-scroller{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', shadermask: '.anybg-shader{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', shaderpattern: '.anybg-shader,.anybg-pattern{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', stage3: '.anybg-shader,.anybg-pattern,[data-demo="anybg"]{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', smallmasks: '.palette-caption,.color-slider-track,.fade-option-label-scroller{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', trackflat: '.color-slider-track{background:#888!important}', nomasks: '*{mask-image:none!important;-webkit-mask-image:none!important}', stagemasks: '.anybg-pattern,[data-demo="anybg"]{mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}', nocaption: '.palette-caption{display:none!important}', notrack: '.color-slider-track{mask:none!important;transition:none!important}', nostage: '.anybg-frame{display:none!important}', noglass: '[data-floating-surface-palette]{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}', nopattern: '.anybg-pattern,.anybg-shader{display:none!important}' }
const swaps = { nofavicon: ['demo-controls.js', 'colorFaviconTimer = setTimeout(updateThemeFavicon, 120);', ''], nosync: ['demo-controls.js', 'window.demoAnimations?.syncAnybgSurface?.();', ''], noglow: ['demo-controls.js', 'fadeEdgePlugin(), accentGlowPlugin()]', 'fadeEdgePlugin()]'], nocolor: ['demo-controls.js', 'const isPreset = !colorPresets || stop.position === position;', 'const isPreset = true;'], nomorph: ['demo-controls.js', 'plugins: [window.Torph.tokens(), fadeEdgePlugin(), accentGlowPlugin()]', 'plugins: [window.Torph.tokens()]'], nop3: ['demo.css', '(color: color(display-p3 1 1 1))', '(color: nothing)'] }
for (const [f, a] of process.env.DBG_MAIN ? [] : Object.values(swaps)) if (!fs.readFileSync(path.join(root, f), 'utf8').includes(a)) throw new Error('missing swap in ' + f)
let variant = [], stepLog = []
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u)
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end() }
  let body = fs.readFileSync(f)
  for (const v of variant) if (swaps[v] && f.endsWith('/' + swaps[v][0])) body = body.toString().replace(swaps[v][1], () => swaps[v][2])
  if (f.endsWith('index.html')) body = body.toString().replace('</head>', () => `<style>${variant.map(v => css[v] ?? '').join('')}</style></head>`)
  r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); r.end(body)
})
const threads = () => { try { return '\n' + execSync('top -H -b -n1 -w 160 | sed -n 7,17p; for p in $(pgrep -f WPEWebProcess); do for t in /proc/$p/task/*; do echo "$(cat $t/comm) $(cat $t/wchan) $(awk \'{print $3}\' $t/stat)"; done; done | sort | uniq -c | sort -rn | head -14').toString() } catch (e) { return e.message } }
const gpuPids = () => { try { return execSync("ps -axo pid=,comm= | grep 'ms-playwright/webkit.*WebKit.GPU' | awk '{print $1}'").toString().split('\n').filter(Boolean) } catch { return [] } }
const cpuSeconds = p => { const [m, s] = execSync(`ps -o time= -p ${p}`).toString().trim().split(':').slice(-2).map(Number); return m * 60 + s }
export async function run(smokePage, failures) {
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  if (process.env.CI) { try { execSync('sudo sysctl -w kernel.core_pattern=/tmp/core.%e.%p; sudo prlimit --pid ' + process.pid + ' --core=0:0; true') } catch (e) { log(e.message) } }
  const idle = await chromium.launch()
  for (const spec of (process.env.DBG_VARIANTS ?? 'capblur0,capnofilter,capnomask,base,capblur0,capnofilter,capnomask,base,capblur0,capnofilter,capnomask,base').split(',')) {
    variant = spec.split(' '); failures.length = 0
    const seen = gpuPids(); const b = await webkit.launch(), steps = stepLog = []; let page, over = false, crashed = '', onCrash; const crash = new Promise(r => { onCrash = r }); const start = Date.now()
    const track = (obj, names) => { for (const m of names) { const f = obj[m]; if (typeof f !== 'function' || f.__t) continue; obj[m] = function (...a) { const at = new Error().stack.split('\n').find(l => /verify-demo-runtime|demo-runtime-motion/.test(l))?.match(/[\w-]+\.mjs:\d+/)?.[0]; stepLog.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${m} ${at}`); if (globalThis.frozen) return new Promise(() => {}); return f.apply(this, a) }; obj[m].__t = true } }
    const nc = b.newContext.bind(b)
    b.newContext = async c => {
      const ctx = await nc(c), np = ctx.newPage.bind(ctx)
      await ctx.addInitScript(nogl => {
        window.__m = [0, 0]; const t = () => { window.__m[0]++; requestAnimationFrame(t) }; requestAnimationFrame(t); setInterval(() => window.__m[1]++, 20)
        if (nogl) { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a) } }
      }, variant.includes('nogl'))
      ctx.newPage = async () => { page = await np(); page.on('crash', () => { crashed = `CRASH ${((Date.now() - start) / 1000).toFixed(1)}s after launch at ${stepLog.at(-1)}`; onCrash() }); track(page, ['goto', 'evaluate', 'waitForFunction', 'waitForTimeout', 'screenshot']); track(page.keyboard, ['press', 'down', 'up']); track(page.mouse, ['move', 'down', 'up']); track(Object.getPrototypeOf(page.locator('a')), ['click', 'focus', 'waitFor', 'evaluate', 'hover', 'check', 'uncheck', 'textContent', 'boundingBox', 'isChecked', 'isVisible']); return page }
      return ctx
    }
    const beats = [], slow = []
    const rows = []; const heart = (async () => { while (!over) { await wait(20); if (!page) continue; try { beats.push(await page.mainFrame().evaluate(async () => { const f0 = window.__m[0], t = performance.now(); await new Promise(r => setTimeout(r, 900)); return Math.round((window.__m[0] - f0) / (performance.now() - t) * 1000) })) } catch { await wait(100) } } })()
    let result
    try { await Promise.race([crash, limit(smokePage(b, { label: spec, url: `http://127.0.0.1:${srv.address().port}/`, viewport: { width: 1280, height: 1100 } }), 45000, 'smoke')]); result = crashed || 'finished' } catch (e) { result = e.message.split('\n')[0] }
    const cpu = gpuPids().filter(p => !seen.includes(p)).map(cpuSeconds).reduce((a, b) => a + b, 0); over = true; const took = ((Date.now() - start) / 1000).toFixed(0)
    const closed = await limit(b.close(), 10000, 'close').then(() => 'closed', () => 'CLOSE HUNG')
if (process.env.CI) { if (false) { globalThis.traced = 1; await wait(9000); try { log(execSync('ls -la /tmp/core.* 2>&1; for c in $(ls -S /tmp/core.* | head -1); do e=$(file $c | sed -n "s/.*execfn: .\\([^\\x27]*\\).*/\\1/p"); echo "exe $e"; sudo gdb -batch -ex "bt 45" -ex "info registers rip" -ex "x/6i \\$pc-12" "$e" $c 2>&1 | grep -v "^\\[New\\|^warning" | cut -c1-330 | tail -70; done; sudo dmesg | tail -5', { maxBuffer: 1e8 }).toString()) } catch (e) { log('gdb', e.message.slice(0, 500)) } } try { execSync('sudo rm -f /tmp/core.*; pkill -9 -f WPE; true') } catch {} }
    log(`[${spec}]`, result, 'last: ' + stepLog.slice(-2).join(' > '), took + 's', closed, `| gpu cpu ${cpu.toFixed(1)}`, '| fps', beats.join(' '), slow.length ? '\n     ' + slow.slice(0, 14).join('\n     ') : '')
  }
  await idle.close(); process.exit(1)
}
