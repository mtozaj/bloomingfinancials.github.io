const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync('src/assets/js/growth.js','utf8');

// Simulate a display clock including dropped frames and time spent offscreen.
// The canvas marker and the axis end measure the actual rendered geometry.
function drawing(reduce=false) {
  let next=null, visibility, label, marker, radius, endpoint, toggle;
  const canvas={clientWidth:1000,clientHeight:560};
  const ctx={
    setTransform(){}, clearRect(){marker=null;endpoint=0},save(){},restore(){},
    beginPath(){},moveTo(){},fill(){},stroke(){},setLineDash(){},fillRect(){},
    lineTo(x){if(!endpoint)endpoint=x},
    arc(x,y,r){if(r===6){marker=x;radius=r}},
    createLinearGradient:()=>({addColorStop(){}})
  };
  canvas.getContext=()=>ctx;
  const control={classList:{toggle(){}},addEventListener(k,f){toggle=f},setAttribute(k,v){label=v}};
  const document={querySelector:q=>q.includes('canvas')?canvas:control,addEventListener(){},hidden:false};
  const window={matchMedia:()=>({matches:reduce,addEventListener(){}}),addEventListener(){},
    requestAnimationFrame(f){next=f;return 1},cancelAnimationFrame(){next=null}};
  class IntersectionObserver { constructor(callback){visibility=state=>callback([{isIntersecting:state}])} observe(){} }
  window.IntersectionObserver=IntersectionObserver;
  vm.runInNewContext(source,{window,document,IntersectionObserver});
  visibility(true);
  return {visibility,toggle,step(now){if(next)next(now);return {endpoint,marker,radius,label,running:!!next}}};
}

test('The growth curves open in two seconds and advance 10% faster on a slow display',()=>{
  const g=drawing();
  g.step(0);
  assert.ok(Math.abs(g.step(1000).endpoint-(200+804*0.875))<0.0001);
  assert.equal(g.step(2000).endpoint,1004);
  assert.ok(Math.abs(g.step(4000).marker-(200+804*4*1.10*.045))<0.0001);
  g.visibility(false);
  const still=g.step(64000);
  assert.equal(still.running,false);
  g.visibility(true);
  assert.equal(g.step(64000).marker,still.marker);
  assert.notEqual(g.step(65000).marker,still.marker);
  g.toggle();
  assert.equal(g.step(70000).running,false);
  g.toggle();
  assert.equal(g.step(71000).running,true);
});
test('Visitors requesting reduced motion start with a complete, paused graph',()=>{
 const g=drawing(true);
 const first=g.step(0);
 assert.equal(first.running,false);
 assert.equal(first.endpoint,1004);
 assert.equal(first.label,'Play background motion');
 assert.deepEqual(g.step(15000),first);
});
