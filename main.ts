import{mkdirSync as mk,readdirSync as rd,readFileSync as rf,writeFileSync as wf}from'node:fs';
const IN=process.env.MAKEFUN_INPUT_DIR??'/input',OUT=process.env.MAKEFUN_OUTPUT_DIR??'/output';
const E=c=>({e:c}),e=x=>x!==null&&typeof x==='object'&&'e'in x;
const V=()=>E('#VALUE!'),A=()=>E('#N/A'),Z=()=>E('#NUM!'),F=Math.floor;
const c=s=>s.startsWith("'")?s.slice(1):s==='TRUE'?true:s==='FALSE'?false:/^-?\d+(\.\d+)?$/.test(s)?+s:s;
const K=/\s*(?:(\d+(?:\.\d+)?)|("(?:[^"]|"")*")|(\$?[A-Z]\$?[1-9]\d{0,2}(?::\$?[A-Z]\$?[1-9]\d{0,2})?)(?![A-Za-z0-9_.(])|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),]))/y;
const tv=[z=>+z,z=>z.slice(1,-1).replaceAll('""','"'),z=>z.replaceAll('$',''),z=>z.toUpperCase(),z=>z];
const g=s=>({c:s.charCodeAt(0)-64,r:+s.slice(1)});
const P={'=':1,'<>':1,'<':1,'>':1,'<=':1,'>=':1,'&':2,'+':3,'-':3,'*':4,'/':4,'^':5};
function f(x){const ts=[];let i=0;while(i<x.length){K.lastIndex=i;const m=K.exec(x);if(m===null)break;i=K.lastIndex;const gi=m.findIndex((z,j)=>j&&z!==undefined);ts.push({t:'nsrwo'[gi-1],v:tv[gi-1](m[gi])})}i=0;const s=[];const o=z=>ts[i]?.t==='o'&&ts[i].v===z;
function q(){const z=ts[i++];if(z.t==='n'||z.t==='s')return()=>z.v;if(z.t==='r'){const[p,k]=z.v.split(':');if(k===undefined){const{c,r}=g(p);const u=()=>v(c,r);u.h={c1:c,r1:r,c2:c,r2:r};s.push(u.h);return u}const a=g(p),b=g(k),R={c1:a.c<b.c?a.c:b.c,r1:a.r<b.r?a.r:b.r,c2:a.c>b.c?a.c:b.c,r2:a.r>b.r?a.r:b.r};s.push(R);const u=()=>V();u.h=R;return u}if(z.t==='w'){if(o('(')){i++;const a=[];if(!o(')')){a.push(X(0));while(o(',')){i++;a.push(X(0))}}i++;return()=>{const F=FN[z.v];return F===undefined?E('#NAME?'):F(a)}}return()=>z.v==='TRUE'?true:z.v==='FALSE'?false:E('#NAME?')}const u=X(0);i++;return u}
function y(){if(o('-')||o('+')){const op=ts[i++].v,a=y();return op==='+'?a:()=>{const x=n(a());return e(x)?x:x===0?0:-x}}return q()}
function w(){let a=y();while(o('%')){i++;const b=a;a=()=>{const x=n(b());return e(x)?x:x/100}}return a}
function X(mp){let a=w();while(ts[i]?.t==='o'&&P[ts[i].v]>=mp){const op=ts[i++].v,r=X(P[op]+1),l=a;a=()=>b(op,l(),r())}return a}
return{u:X(0),g:s}}
function d(y,m,dd){const t=m<=2?y-1:y,e2=F(t/400),o=t-e2*400;return e2*146097+o*365+F(o/4)-F(o/100)+F((153*(m>2?m-3:m+9)+2)/5)+dd-719469}
let v;
const R=/^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;
function n(x){if(typeof x!=='string')return typeof x==='number'?x:x===null?0:e(x)?x:x?1:0;const m=R.exec(x);return m===null?V():m[2]==='%'?+m[1]/100:+m[1]}
function T(x){if(typeof x!=='number')return typeof x==='string'?x:x===null?'':e(x)?x:x?'TRUE':'FALSE';return''+Number(x.toPrecision(15))}
function B(x){if(typeof x!=='string')return typeof x==='boolean'?x:e(x)?x:x===null?false:x!==0;const u=x.toUpperCase();return u==='TRUE'||u==='FALSE'?u==='TRUE':V()}
const k=x=>typeof x==='number'?0:typeof x==='string'?1:2;
function O(a,b){if(a===null||b===null){if(a===null)a=b===null?0:[0,'',false][k(b)];if(b===null)b=[0,'',false][k(a)]}const s=k(a),r=k(b);if(s!==r)return s<r?-1:1;const x=s===1?a.toLowerCase():+a,y=s===1?b.toLowerCase():+b;return x<y?-1:x>y?1:0}
const o=a=>a.h??null;
function C(q){const o=[];for(let r=q.r1;r<=q.r2;r++)for(let c=q.c1;c<=q.c2;c++)o.push(v(c,r));return o}
function U(a){const s=[];for(const z of a){const q=o(z);if(q!==null){for(const x of C(q)){if(e(x))return x;if(typeof x==='number')s.push(x)}}else{const x=n(z());if(e(x))return x;s.push(x)}}return s}
const h=(g,fn)=>{const q=o(g);if(q!==null){for(const x of C(q))fn(x,1)}else fn(g(),0)};
function L(v,s,t){let f=-1;for(let i=0;i<s.length;i++){const x=s[i];if(x===null||e(x)||k(x)!==k(v))continue;const o=O(x,v);if(t===0){if(o===0)return i}else if(t===1?o<=0:o>=0)f=i;else break}return f}
const W=x=>e(x)?x:Math.trunc(x),G=(a,lo,hi)=>a.length>=lo&&a.length<=hi,j=x=>isFinite(x)?x:Z();
const M=(a,lt)=>{const x=U(a);if(e(x))return x;let w=x.length===0?0:x[0];for(const y of x)if(lt?y<w:y>w)w=y;return w};
const FN={__proto__:null,SUM:a=>{const x=U(a);return e(x)?x:j(x.reduce((p,y)=>p+y,0))},AVERAGE:a=>{const x=U(a);return e(x)?x:x.length===0?E('#DIV/0!'):j(x.reduce((p,y)=>p+y,0)/x.length)},MIN:a=>M(a,1),MAX:a=>M(a,0),
COUNT:a=>{let w=0;for(const g of a)h(g,(x,r)=>{if(typeof x==='number')w++;else if(!r&&(typeof x==='boolean'||(typeof x==='string'&&!e(n(x)))))w++});return w},
IF:a=>{if(!G(a,2,3))return V();const c=B(a[0]());if(e(c))return c;return c?a[1]():a.length===3?a[2]():false},
VLOOKUP:a=>{if(!G(a,3,4))return V();const u=a[0]();if(e(u))return u;if(u===null)return A();const q=o(a[1]);if(q===null)return V();const z=W(n(a[2]()));if(e(z))return z;const y=a.length===4?B(a[3]()):true;if(e(y))return y;if(z<1)return V();if(z>q.c2-q.c1+1)return E('#REF!');const i=L(u,C({c1:q.c1,r1:q.r1,c2:q.c1,r2:q.r2}),y?1:0);return i<0?A():v(q.c1+z-1,q.r1+i)},
INDEX:a=>{if(!G(a,2,3))return V();const q=o(a[0]);if(q===null)return V();let w=W(n(a[1]()));if(e(w))return w;let z=1;if(a.length===3){z=W(n(a[2]()));if(e(z))return z}else if(q.r1===q.r2&&q.c2>q.c1){z=w;w=1}if(w<1||z<1)return V();if(w>q.r2-q.r1+1||z>q.c2-q.c1+1)return E('#REF!');return v(q.c1+z-1,q.r1+w-1)},
MATCH:a=>{if(!G(a,2,3))return V();const v=a[0]();if(e(v))return v;if(v===null)return A();const q=o(a[1]);if(q===null)return V();let t=1;if(a.length===3){t=W(n(a[2]()));if(e(t))return t;t=Math.sign(t)}if(q.r1!==q.r2&&q.c1!==q.c2)return A();const i=L(v,C(q),t);return i<0?A():i+1},
CONCAT:a=>{let s='',er=null;for(const g of a)h(g,x=>{if(er)return;const t=T(x);if(e(t)){er=t;return}s+=t});return er??s},
LEFT:a=>H(a,1),RIGHT:a=>H(a,0),
LEN:a=>{if(!G(a,1,1))return V();const t=T(a[0]());return e(t)?t:t.length},
DATE:a=>{if(!G(a,3,3))return V();const p=[];for(const g of a){const x=W(n(g()));if(e(x))return x;p.push(x)}const[y,m,w]=p;if(y<1900||y>9999)return Z();const mo=y*12+(m-1),yy=F(mo/12),s=d(yy,mo-yy*12+1,w)+25569;return s<61||s>2958465?Z():s},
YEAR:a=>J(a,0),MONTH:a=>J(a,1),DAY:a=>J(a,2)};
function H(a,left){if(!G(a,1,2))return V();const t=T(a[0]());if(e(t))return t;const m=a.length===2?W(n(a[1]())):1;if(e(m))return m;if(m<0)return V();return left?t.slice(0,m):m===0?'':t.slice(-m)}
function J(a,k){if(!G(a,1,1))return V();let m=n(a[0]());if(e(m))return m;m=F(m);if(m<61||m>2958465)return Z();const s=new Date((m-25569)*864e5);return[s.getUTCFullYear(),s.getUTCMonth()+1,s.getUTCDate()][k]}
function b(op,a,v){if(op==='&'){const s=T(a);if(e(s))return s;const t=T(v);return e(t)?t:s+t}if(P[op]===1){if(e(a))return a;if(e(v))return v;const o=O(a,v);return[o===0,o!==0,o<0,o>0,o<=0,o>=0][['=','<>','<','>','<=','>='].indexOf(op)]}const x=n(a);if(e(x))return x;const y=n(v);if(e(y))return y;if(op==='+')return j(x+y);if(op==='-')return j(x-y);if(op==='*')return j(x*y);if(op==='/')return y===0?E('#DIV/0!'):j(x/y);if(x===0&&y===0)return Z();if(x===0&&y<0)return E('#DIV/0!');const p=Math.pow(x,y);return isNaN(p)?Z():j(p)}
function m(C){const A={};for(const d of C){const z=d.b.startsWith('=');if(z)Object.assign(d,f(d.b.slice(1)));d.f=z;d.d=z?undefined:c(d.b);A[d.r*32+d.c]=d}const o=C.filter(x=>x.f);
const Q=new Set();for(const f of o){const p=new Set([f]),q=[f];const go=g=>{if(g===f)Q.add(f);else if(!p.has(g)){p.add(g);q.push(g)}};while(q.length){const w=q.pop();for(const s of w.g)for(const g of o)if(g.c>=s.c1&&g.c<=s.c2&&g.r>=s.r1&&g.r<=s.r2)go(g)}}
v=(c,r)=>{const x=A[r*32+c];if(x===undefined)return null;if(!x.f)return x.d;if(Q.has(x))return E('#CIRC!');if(x.d===undefined)x.d=x.u()??0;return x.d};return v}
for(const id of rd(IN)){const q=[];for(const w2 of rf(IN+'/'+id+'/workbook.txt','utf8').split('\n')){if(w2==='')continue;const t2=w2.indexOf('\t');q.push({a:w2.slice(0,t2),c:w2.charCodeAt(0)-64,r:+w2.slice(1,t2),b:w2.slice(t2+1)})}const s=m(q);const o=[];for(const d of q)if(d.b.startsWith('=')){const x=s(d.c,d.r);o.push(d.a+'\t'+(e(x)?x.e:typeof x==='boolean'?(x?'TRUE':'FALSE'):typeof x==='string'?JSON.stringify(x):''+x))}mk(OUT+'/'+id,{recursive:true});wf(OUT+'/'+id+'/values.txt',o.join('\n')+'\n')}
