'use strict';
// iOS 9.3 was the last update for several older iPads. WebKit added arrow
// functions in iOS 10: one unsupported token prevents the WHOLE script from
// initializing, despite a functioning encoder and media player.
// Keep the served transmitter and its inline controllers at an ES5 syntax
// baseline. This does not confer offline-restart support before iOS 11.3.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../web');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sources=[
  ['fsk.js',fs.readFileSync(path.join(root,'fsk.js'),'utf8')],
  ...Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),
    (match,i)=>['inline script '+(i+1),match[1]])
];
assert.equal(sources.length,3,'encoder and both runtime inline scripts');
for(const [name,source] of sources){
  assert.doesNotMatch(source,/=>|\b(?:const|let|async|await)\b/,
    name+' cannot use syntax introduced after iOS 9.3');
  assert.doesNotMatch(source,/\bfor\s*\([^)]*\bof\b/,
    name+' cannot depend on modern for-of handling');
  assert.doesNotMatch(source,/function\s+\w+\([^)]*\w+=\w+/,
    name+' cannot use default parameters');
  assert.doesNotMatch(source,/\?\.|\?\?|\x60/,
    name+' cannot use optional chaining, nullish operators or templates');
}
assert.match(html,/serviceWorker\.register\('\.\/sw\.js'\)/,
  'newer browsers still need the offline shell');
console.log('PASS: older-iOS transmitter scripts use conservative pre-iOS-10 syntax');
