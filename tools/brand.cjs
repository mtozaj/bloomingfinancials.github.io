// Export the supplied SVG paths directly. No font dependency for the logo or icons.
const fs=require('node:fs'), path=require('node:path'), sharp=require('sharp');
const {JSDOM}=require('jsdom');
const input=fs.readFileSync(path.join(__dirname,'Blooming-Logo.svg'),'utf8');
const doc=new JSDOM(input,{contentType:'image/svg+xml'}).window.document;
const ink='#1569b5', glyphs=[...doc.querySelectorAll('[fill="'+ink+'"]')];
const fragment=glyphs.map(el=>el.outerHTML.replace(/ xmlns="[^"]+"| fill="[^"]+"/g,'').replace(/\s+/g,' ').replace(/(d="| ) /g,'$1').replace(/\.00(?=[ "])/g,'')).join('');
const b=glyphs.find(el=>el.getAttribute('d')?.trim().startsWith('M 276.74 465.14')).getAttribute('d').trim().replace(/\s+/g,' ');
if(glyphs.length!==20||!b||b.split('M ').length!==4)throw Error('Unexpected source artwork');
const dest=path.join(__dirname,'../src/static');
const write=(n,buf)=>fs.writeFileSync(path.join(dest,n),buf);
function svg(size,content,title='Blooming Financial'){
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'"><title>'+title+'</title>'+content+'</svg>\n'
}
function tile({radius=41,scale=1,stroke=5,mask=false}={}){
 return svg(192,(mask?'':'<rect width="192" height="192" rx="'+radius+'" fill="'+ink+'"/>')+
 '<path fill="'+(mask?'#000':'#fff')+'" fill-rule="evenodd" stroke="'+(mask?'#000':'#fff')+'" stroke-linejoin="round" stroke-width="'+stroke+'" transform="translate(96 96) scale('+scale+') translate(-264 -473.3)" d="'+b+'"/>');
}
const logo=svg(1254,'<rect width="1254" height="1254" fill="white"/><g fill="'+ink+'" fill-rule="evenodd">'+fragment+'</g>');
async function raster(xml,n){
 return sharp(Buffer.from(xml),{density:150}).resize(n,n,{kernel:'lanczos3'}).png({palette:true,colours:256,quality:100,dither:0,compressionLevel:9}).toBuffer()
}
async function ico(pics){
 const head=Buffer.alloc(6+16*pics.length);head.writeUInt16LE(1,2);head.writeUInt16LE(pics.length,4);
 let offset=head.length;const frames=[];
 for(let i=0;i<pics.length;i++){
   const [n,buf]=pics[i];
   const rgba=await sharp(buf).ensureAlpha().raw().toBuffer();
   const stride=Math.ceil(n/32)*4;
   const bmp=Buffer.alloc(40+4*n*n+stride*n);
   bmp.writeUInt32LE(40);bmp.writeInt32LE(n,4);bmp.writeInt32LE(n*2,8);bmp.writeUInt16LE(1,12);bmp.writeUInt16LE(32,14);bmp.writeUInt32LE(4*n*n,20);
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
     const a=4*(y*n+x),j=n-1-y,o=40+4*(j*n+x);
     bmp[o]=rgba[a+2];bmp[o+1]=rgba[a+1];bmp[o+2]=rgba[a];bmp[o+3]=rgba[a+3];
     if(!rgba[a+3])bmp[40+4*n*n+stride*j+(x>>3)]|=128>>(x&7)
   }
   const idx=6+16*i;head[idx]=head[idx+1]=n;head.writeUInt16LE(1,idx+4);head.writeUInt16LE(32,idx+6);head.writeUInt32LE(bmp.length,idx+8);head.writeUInt32LE(offset,idx+12);
   frames.push(bmp);offset+=bmp.length
 }
 return Buffer.concat([head,...frames]);
}
async function generate(){
 write('blooming-financial-logo.svg',logo);
 write('blooming-financial-logo.png',await raster(logo,512));
 write('favicon.svg',tile({stroke:6.6}));
 write('safari-pinned-tab.svg',tile({mask:true,stroke:6}));
 const pics=[];
 for(const n of [16,32,48,96,192,512]){
   const pen=n===16?8:n===32?6.8:n<=48?5.4:n<=96?3.7:2.2;
   const data=await raster(tile({stroke:pen,scale:n===16?.985:1}),n);
   write((n<192?'favicon-':'android-chrome-')+n+'x'+n+'.png',data);
   if(n<=48)pics.push([n,data])
 }
 write('favicon.ico',await ico(pics));
 write('apple-touch-icon.png',await raster(tile({radius:0,stroke:2.2,scale:.91}),180));
 write('maskable-512x512.png',await raster(tile({radius:0,stroke:2.2,scale:.81}),512));
}
generate().catch(e=>{console.error(e);process.exitCode=1});
