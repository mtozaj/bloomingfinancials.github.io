// The exact frames, palette, text and display typefaces from the draft.
const fs=require('node:fs'),sharp=require('sharp');
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const {quiet}=require('./share-tape.cjs');
const fontDir=process.argv[2];
for(const file of ["Name","Roman","Italic","Sans","Link"]){
 if(!GlobalFonts.registerFromPath(fontDir+'/'+file+'.ttf',"BF "+file))throw Error('Font '+file);
}
function paper(w,h){
 const canvas=createCanvas(w*2,h*2),ctx=canvas.getContext('2d');
 ctx.scale(2,2);quiet(ctx,20.86,w,h);return canvas;
}
async function make(){
 const blank=paper(550,540);
 await sharp(blank.toBuffer('image/png')).webp({quality:88,effort:6}).toFile('src/assets/img/adding-tape.webp');
 const canvas=createCanvas(2400,1260),ctx=canvas.getContext('2d');
 ctx.scale(2,2);
 const wash=ctx.createLinearGradient(0,0,1200,0);
 wash.addColorStop(0,'#ffffff');wash.addColorStop(.36,'#ffffff');wash.addColorStop(.64,'#f3f8fc');wash.addColorStop(1,'#eaf3fb');
 ctx.fillStyle=wash;ctx.fillRect(0,0,1200,630);
 ctx.drawImage(paper(520,613),655,0,520,613);
 function line(label,face,weight,size,color,y,kern){
  ctx.font=size+'px "'+face+'"';ctx.letterSpacing=kern+'px';ctx.fillStyle=color;
  const width=ctx.measureText(label).width;if(width>579)throw Error(label+' is too wide '+width);
  ctx.fillText(label,67,y);
 }
 line('Blooming Financial','BF Name',650,44,'#1569b5',115,-1);
 ctx.fillStyle='#eca72c';ctx.fillRect(69,181,55,3);
 line('Your taxes and books,','BF Roman',550,68,'#0e2b4a',279,-1.7);
 line('carefully handled.','BF Italic',550,70,'#165c9f',351,-1.45);
 line('Tax preparation, bookkeeping,','BF Sans',430,26,'#33475b',444,-.3);
 line('and payroll across California','BF Sans',430,26,'#33475b',481,-.3);
 line('bloomingfinancials.com','BF Link',580,21,'#1569b5',560,-.35);
 await sharp(canvas.toBuffer('image/png')).resize(1200,630).png({palette:true,colours:256,quality:100,dither:0,compressionLevel:9}).toFile('src/static/og-image.png');
}
make().catch(e=>{console.error(e);process.exitCode=1});
