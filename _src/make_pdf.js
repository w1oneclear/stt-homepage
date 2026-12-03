// _src/out/checklist.html → assets/docs/stt-2027-export-regulation-checklist.pdf (Playwright Chromium)
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const root = path.join(__dirname, '..');
  const out = path.join(root, 'assets', 'docs');
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('file://' + path.join(root, '_src', 'out', 'checklist.html'));
  await p.waitForTimeout(500);
  await p.pdf({ path: path.join(out, 'stt-2027-export-regulation-checklist.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:7px;color:#7A7C8C;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>ST&amp;T 2027 수출 규제 대응 체크리스트 · stnt.co.kr</span><span class="pageNumber"></span></div>' });
  await b.close();
  console.log('wrote assets/docs/stt-2027-export-regulation-checklist.pdf');
})();
