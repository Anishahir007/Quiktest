import{_ as D,ga as E,ia as M,ra as W}from"./chunk-TGWT3A7Q.js";import{S as C,X as H}from"./chunk-IIHD3NO7.js";import{a as x,b as F,g as B}from"./chunk-RA2WU32H.js";var z={labelSize:"small",labelsPerUnit:!0,showBarcode:!0,showSku:!0,showPrice:!0,showProductName:!1,showSize:!1,showColor:!1,enableSizeWise:!0,enableSetWise:!1};function N(c){switch(c){case"large":return{w:62,h:38,fBot:7.8,barH:26,fName:7,fMeta:6.5};case"medium":return{w:50,h:30,fBot:7.6,barH:20,fName:6.8,fMeta:6};default:return{w:38,h:21,fBot:7,barH:12,fName:6,fMeta:5.5}}}function A(c){let $=z;if(!c||typeof c!="object")return x({},$);let e=c,t=e.labelSize;return{labelSize:t==="medium"||t==="large"?t:typeof t=="string"&&t==="small"?"small":$.labelSize,labelsPerUnit:e.labelsPerUnit!==!1,showBarcode:e.showBarcode!==!1,showSku:e.showSku!==!1,showPrice:e.showPrice!==!1,showProductName:!!e.showProductName,showSize:!!e.showSize,showColor:!!e.showColor,enableSizeWise:e.enableSizeWise!==!1,enableSetWise:!!e.enableSetWise}}var Z=(()=>{class c{firestore;constructor(e){this.firestore=e}docRef(e){return E(this.firestore,`stores/${e}/settings/barcode-labels`)}getSettings(e){return B(this,null,function*(){try{let t=yield M(this.docRef(e));return t.exists()?A(t.data()):x({},z)}catch{return x({},z)}})}saveSettings(e,t){return B(this,null,function*(){yield W(this.docRef(e),F(x({},t),{updatedAt:new Date}),{merge:!0})})}ensureLib(e,t){return new Promise((i,r)=>{if(window[e])return i();let a=document.createElement("script");a.src=t,a.async=!0,a.onload=()=>i(),a.onerror=()=>r(new Error(`Failed to load ${t}`)),document.head.appendChild(a)})}fitTextWidth(e,t,i){if(!t)return"";let r=t;for(;r.length>1&&e.getTextWidth(r)>i;)r=r.slice(0,-2)+"\u2026";return r}drawLabelCell(e,t,i,r,a,d,f){let l=r.w,s=r.h;e.setDrawColor(225),e.setLineWidth(.2),e.roundedRect(t,i,l,s,2,2);let w=1.2,b=1.2,p=1.2,m=l-w*2,u=d.showPrice&&a.price!=null&&!Number.isNaN(Number(a.price))&&Number(a.price)>0,o=2.6,n=2.2,g=d.showSku?2.8:0,y=u?2.4:0,J=g+y+(g>0||y>0?.4:0),k=0,L=i+b+1.7;if(d.showProductName&&a.productName){e.setFontSize(r.fName),e.setFont("helvetica","bold"),e.setTextColor(30);let h=this.fitTextWidth(e,a.productName,m);e.text(h,t+l/2,L,{align:"center"}),k+=o,L+=o}let S=[];if(d.showColor&&a.color&&S.push(a.color),d.showSize&&a.sizeLabel&&S.push(a.sizeLabel),S.length){e.setFontSize(r.fMeta),e.setFont("helvetica","normal"),e.setTextColor(60);let h=this.fitTextWidth(e,S.join(" \xB7 "),m);e.text(h,t+l/2,L,{align:"center"}),k+=n}let P=i+b+k+.3,I=i+s-p-J-.2,T=Math.max(0,I-P),v=Math.max(0,Math.min(r.barH,T));if(d.showBarcode&&v>=4)try{let h=a.barcodeValue||a.sku||"N/A";window.JsBarcode(f,h,{format:"CODE128",displayValue:!1,width:1.2,height:Math.max(18,Math.round(v*5)),margin:0,textMargin:0});let U=f.toDataURL("image/png"),_=P+(T-v)/2;e.addImage(U,"PNG",t+w,_,l-w*2,v,void 0,"FAST")}catch(h){console.warn("Barcode fail",a.sku,h)}let R=i+s-p-y;if(d.showSku){e.setFontSize(r.fBot),e.setFont("helvetica","bold"),e.setTextColor(20);let h=this.fitTextWidth(e,a.sku||"",m);e.text(h,t+l/2,R-(u?.6:0),{align:"center"})}let j=typeof a.price=="number"?a.price:void 0;if(u&&j!==void 0){let h=`\u20B9${j.toFixed(2)}`;e.setFontSize(r.fBot-1),e.setFont("helvetica","normal"),e.setTextColor(55),e.text(h,t+l/2,i+s-p,{align:"center"})}}downloadPdf(e,t,i,r){return B(this,null,function*(){let a=r??(yield this.getSettings(e));yield this.ensureLib("JsBarcode","https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"),yield this.ensureLib("jspdf","https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");let{jsPDF:d}=window.jspdf,f=new d({unit:"mm",format:"a4",compress:!0}),l=N(a.labelSize),s={w:210,h:297,margin:6,gap:3},w=s.w-s.margin*2,b=Math.max(1,Math.floor((w+s.gap)/(l.w+s.gap))),p=s.margin,m=p,u=s.margin,o=document.createElement("canvas"),n=0;for(let g=0;g<t.length;g++)u+l.h+s.margin>s.h&&(f.addPage(),u=s.margin,m=p,n=0),this.drawLabelCell(f,m,u,l,t[g],a,o),n++,n>=b?(n=0,m=p,u+=l.h+s.gap):m+=l.w+s.gap;f.save(i)})}escapeHtml(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}openPrintWindow(e,t){let i=window.open("","_blank","noopener,noreferrer,width=1080,height=800");if(!i)return;let r=N(t.labelSize),a=o=>Math.round(o*3.78),d=t.labelSize==="large"?82:t.labelSize==="medium"?64:46,f=(o,n)=>!t.showProductName||!o.productName?"":`<div class="name">${this.escapeHtml(o.productName)}</div>`,l=o=>{let n=[];return t.showColor&&o.color&&n.push(this.escapeHtml(o.color)),t.showSize&&o.sizeLabel&&n.push(this.escapeHtml(o.sizeLabel)),n.length?`<div class="meta">${n.join(" \xB7 ")}</div>`:""},s=o=>t.showBarcode?`<div class="barcode-wrap"><svg id="bc_${o}" class="barcode"></svg></div>`:"",w=o=>t.showSku?`<div class="sku">${this.escapeHtml(o.sku)}</div>`:"",b=o=>{let n=typeof o.price=="number"?o.price:void 0;return!t.showPrice||n===void 0||n<=0?"":`<div class="price">\u20B9${n.toFixed(2)}</div>`},p=`
      <style>
        @page { margin: 6mm; }
        body { font-family: ui-sans-serif, system-ui, sans-serif; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(${a(r.w)}px, 1fr)); gap: 8px; }
        .label { width: ${a(r.w)}px; height: ${a(r.h)}px; border: 1px solid #e5e7eb; border-radius: 6px;
          padding: 4px 6px; box-sizing: border-box; overflow: hidden;
          display: grid; grid-template-rows: auto auto 1fr auto auto; align-items: start; }
        .name { font-size: ${r.fName}px; font-weight: 700; color: #111; text-align: center; line-height: 1.1;
          max-height: 2.2em; overflow: hidden; margin-bottom: 2px; }
        .meta { font-size: ${r.fMeta}px; color: #444; text-align: center; margin-bottom: 2px; line-height: 1.1; max-height: 2.2em; overflow: hidden; }
        .barcode-wrap { display: flex; align-items: center; justify-content: center; min-height: 16px; overflow: hidden; }
        .barcode { width: 100%; max-height: 100%; display: block; }
        .sku { font-size: ${r.fBot}px; font-weight: 700; color: #111827; text-align: center; line-height: 1.1; margin-top: 2px; }
        .price { font-size: ${r.fBot-1}px; color: #374151; text-align: center; line-height: 1.1; margin-top: 1px; }
        @media print { .label { border: 0; } body { margin: 0; } }
      </style>`,m=e.map((o,n)=>`
        <div class="label">
          ${f(o,n)}
          ${l(o)}
          ${s(n)}
          ${w(o)}
          ${b(o)}
        </div>`).join(""),u=JSON.stringify(e.map(o=>o.barcodeValue||o.sku));i.document.open(),i.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Labels</title>
      ${p}
      <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
      </head><body>
      <div class="grid">${m}</div>
      <script>
        (function(){
          function draw(){
            var values = ${u};
            for (var i=0;i<values.length;i++){
              var el = document.getElementById('bc_'+i);
              if (!el) continue;
              try {
                JsBarcode(el, values[i], {
                  format:'CODE128',
                  width: 1.2,
                  height: ${d},
                  displayValue:false,
                  margin:0,
                  textMargin:0
                });
              } catch(e){}
            }
            setTimeout(function(){ window.print(); }, 300);
          }
          if (window.JsBarcode) draw(); else window.addEventListener('load', draw);
        })();
      <\/script>
      </body></html>`),i.document.close()}static \u0275fac=function(t){return new(t||c)(H(D))};static \u0275prov=C({token:c,factory:c.\u0275fac,providedIn:"root"})}return c})();export{z as a,A as b,Z as c};
