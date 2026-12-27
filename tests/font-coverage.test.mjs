import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..');
const fontDir=resolve(root,'assets/fonts/noto-serif-sc');
const manifest=JSON.parse(readFileSync(resolve(fontDir,'subset-manifest.json'),'utf8'));
const css=readFileSync(resolve(fontDir,'wght.css'),'utf8');
const langs=['','en','zh-Hant','ja','ko','ru','es','fr','pt','ar'];

function parseRange(spec) {
  const chars=new Set();
  for(const part of spec.split(',')) {
    const m=part.trim().match(/^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i);
    assert.ok(m,'valid unicode-range token: '+part);
    const a=parseInt(m[1],16),b=m[2]?parseInt(m[2],16):a;
    for(let cp=a;cp<=b;cp++)chars.add(String.fromCodePoint(cp));
  }
  return chars;
}
function pageChars(path) {
  const html=readFileSync(path,'utf8');
  // Scan tags with a small state machine (no regex HTML stripping); mirrors
  // scripts/subset-fonts.py: skip comments and script/style bodies, decode &amp;.
  const lower=html.toLowerCase();
  let text='',i=0;
  while(i<html.length) {
    if(html[i]==='<' && /[a-zA-Z!\/]/.test(html[i+1]||'')) {
      if(lower.startsWith('<!--',i)) {
        const end=html.indexOf('-->',i+4);
        i=end<0?html.length:end+3;
      } else {
        const close=html.indexOf('>',i+1);
        const endTag=close<0?html.length:close+1;
        const tag=lower.slice(i+1,close<0?html.length:close).trim().split(/\s/)[0].replace(/^\//,'');
        i=endTag;
        if(tag==='script'||tag==='style') {
          const closeTag='</'+tag;
          const endOpen=lower.indexOf(closeTag,i);
          const endClose=endOpen<0?-1:html.indexOf('>',endOpen);
          i=endClose<0?html.length:endClose+1;
        }
      }
      text+=' ';
      continue;
    }
    if(html[i]==='&' && html.startsWith('&amp;',i)) { text+='&'; i+=5; continue; }
    text+=html[i]; i++;
  }
  const attrs=[...html.matchAll(/(?:alt|title|aria-label|placeholder)="([^"]*)"/g)].map(m=>m[1].replaceAll('&amp;','&')).join('');
  return new Set([...(text+attrs)].filter(c=>!/\s/.test(c)));
}

test('Noto Serif SC subsets keep wght 200-900, cover every page character, and fall back cleanly',()=>{
  assert.equal(manifest.faces.length,3,'three disjoint woff2 subsets');
  assert.equal((css.match(/@font-face/g)||[]).length,3,'wght.css declares the three faces');
  assert.match(css,/font-display:\s*swap/);
  const covered=new Set();
  const faceIds=[];
  for(const face of manifest.faces) {
    faceIds.push(face.id);
    const file=resolve(fontDir,face.file);
    assert.ok(existsSync(file),'missing '+face.file);
    assert.equal(statSync(file).size,face.bytes,'manifest bytes match '+face.file);
    const faceName=face.file.split('/').pop();
    const block=css.match(new RegExp('src: url\\(\\./files/'+faceName.replaceAll('.','\\.')+'\\)[\\s\\S]*?unicode-range: ([^;]+);'));
    assert.ok(block,'wght.css has unicode-range for '+face.id);
    assert.equal(block[1],face.unicode_range,'manifest range matches wght.css for '+face.id);
    const faceChars=parseRange(face.unicode_range);
    assert.equal(faceChars.size,face.codepoints,'unicode-range codepoint count matches '+face.id);
    assert.ok(face.glyphs>=face.codepoints,'layout glyphs included for '+face.id);
    for(const c of faceChars) {
      assert.ok(!covered.has(c),'subsets must be disjoint, duplicate '+c);
      covered.add(c);
    }
  }
  assert.deepEqual(faceIds,['core','zh','extended']);
  const fallback=new Set([...manifest.fallback]);
  for(const lang of langs) {
    const key=lang||'zh';
    const chars=pageChars(resolve(root,lang,'index.html'));
    const entry=manifest.pages[key];
    assert.equal(entry.chars,chars.size,key+' char count matches manifest');
    const uncovered=[...chars].filter(c=>!covered.has(c)&&!fallback.has(c));
    assert.deepEqual(uncovered,[],key+' has characters missing from every subset and fallback');
    const faceRanges=manifest.faces.map(f=>({id:f.id,chars:parseRange(f.unicode_range)}));
    assert.deepEqual(entry.faces,faceRanges.filter(f=>[...chars].some(c=>f.chars.has(c))).map(f=>f.id),key+' face usage matches manifest');
    assert.deepEqual([...new Set(entry.fallback)].sort(),[...chars].filter(c=>fallback.has(c)).sort(),key+' fallback list matches');
    const html=readFileSync(resolve(root,lang,'index.html'),'utf8');
    assert.match(html,/assets\/fonts\/noto-serif-sc\/wght\.css\?v=[0-9a-z]{8}/,key+' links fingerprinted wght.css');
  }
  // The Chinese home page must stay within the font budget: only core + zh are downloaded.
  const zhEntry=manifest.pages.zh;
  assert.deepEqual(zhEntry.faces,['core','zh']);
  const zhBytes=manifest.faces.filter(f=>zhEntry.faces.includes(f.id)).reduce((sum,f)=>sum+f.bytes,0);
  assert.ok(zhBytes<400*1024,'Chinese home font payload '+zhBytes+' bytes stays under 400 KiB');
});
