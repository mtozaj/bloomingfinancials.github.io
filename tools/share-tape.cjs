// Static artwork for the existing social sharing card only.
(function(){
  'use strict';
  function ink(a) { return 'rgba(30,114,184,' + a + ')'; }
  function gold(a) { return 'rgba(201,138,18,' + a + ')'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function span(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
  function easeOut(p) { return 1 - Math.pow(1 - clamp(p, 0, 1), 3); }
  function easeIO(p) { p = clamp(p, 0, 1); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  var NF2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function money(v) { return NF2.format(v); }
  var MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
  function seg(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function box(c, x, y, w, h, r) { c.beginPath(); if (r && c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
  function text(c, s, x, y, align) { c.textAlign = align || 'left'; c.fillText(s, x, y); }
  function amount(seed,k) {
    const pos=((k%7)+7)%7;
    if(pos===6)return null;
    if(pos===5){
      let cents=0;
      for(let back=1;back<=5;back++)cents+=amount(seed,k-back).cents;
      return {cents,total:true};
    }
    const v=Math.round((12+rnd(seed+k*1.9)*rnd(seed+k*2.3)*3200)*100);
    return {cents:rnd(seed+k*3.7)<.22?-v:v,total:false};
  }
  function quiet(c,t,w,h){
    const count=3;
    const col=w/count, u=Math.min(1.24,col/175,Math.max(.78,h/493));
    const paper=143*u,step=29*u;
    // Move one strip at a time. The beginning of each advance is 0.91 s apart.
    const speed=.91*count;
    for(let i=0;i<count;i++){
      const x=(i+.5)*col-paper/2, yb=h*[.84,.978,.895][i];
      const nTime=(t-.91*([1,0,2][i]))/speed;
      const n=Math.floor(nTime)+[48,67,85][i];
      const dt=(nTime-Math.floor(nTime))*speed;
      const feed=easeIO(span(dt,.035,.48)), reveal=easeOut(span(dt,.39,.80));
      c.save();
      c.shadowColor='rgba(20,70,118,.065)';c.shadowBlur=16*u;c.shadowOffsetY=6*u;
      const shade=c.createLinearGradient(x,0,x+paper,0);
      shade.addColorStop(0,'#fbfdff');shade.addColorStop(.14,'#ffffff');shade.addColorStop(.85,'#ffffff');shade.addColorStop(1,'#fafcff');
      c.fillStyle=shade;box(c,x,-14,paper,yb+14,3*u);c.fill();c.restore();
      c.save();box(c,x,-14,paper,yb+14,3*u);c.strokeStyle='rgba(62,128,183,.20)';c.lineWidth=.85;c.stroke();c.clip();
      const seed=50*(i+2);
      for(let k=n;k>=n-Math.ceil(h/step)-1;k--){
        const e=amount(seed,k);
        if(!e)continue;
        const y=yb-17*u-(n-k)*step+step*(1-feed);
        if(y< -2)break;
        const progress=k===n?reveal:1;
        if(progress<=0)continue;
        c.save();
        c.globalAlpha=progress;
        if(e.total){
          c.strokeStyle=gold(.37);c.lineWidth=Math.max(.65,.78*u);
          seg(c,x+16*u,y-19*u,x+paper-16*u,y-19*u);
        }
        const val=(e.total&&e.cents<0?'−':'')+money(Math.abs(e.cents)/100);
        c.font=(e.total?'700 ':'500 ')+(15*u)+'px '+MONO;
        c.fillStyle=e.total?'#b77b10':ink(.60);
        if(k===n){c.beginPath();c.rect(x,y-22*u,paper*progress,29*u);c.clip()}
        text(c,val,x+paper-35*u,y,'right');
        c.fillStyle=e.total?gold(.9):ink(.50);
        text(c,e.total?'*':e.cents<0?'−':'+',x+paper-16*u,y+(e.total?2*u:0),'right');
        c.restore()
      }
      c.restore();
    }
    const wash=c.createLinearGradient(0,0,0,h);wash.addColorStop(0,'rgba(0,0,0,.29)');wash.addColorStop(.16,'#000');wash.addColorStop(.72,'#000');wash.addColorStop(.905,'rgba(0,0,0,.87)');wash.addColorStop(1,'transparent');
    c.save();c.globalCompositeOperation='destination-in';c.fillStyle=wash;c.fillRect(0,0,w,h);c.restore()
  }
  module.exports={quiet,amount};
})();
