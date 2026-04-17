import{b as ht}from"./chunk-G2ANKOCA.js";import{a as X}from"./chunk-JE4SLKSH.js";import{_ as pt,ga as gt,ia as mt}from"./chunk-TGWT3A7Q.js";import{S as dt,X as ct}from"./chunk-IIHD3NO7.js";import{a as It}from"./chunk-P6KQUN7B.js";import{e as kt,g as M}from"./chunk-RA2WU32H.js";var j=kt(It());var Pt=(()=>{class O{firestore;constructor(t){this.firestore=t}buildKeepTogetherRanges(t,o){let e=[".notes",".totals",".summary",".bank-row",".amount-words",".gst-summary",".terms"],a=o.height/Math.max(1,t.scrollHeight),g=[];for(let i of e)t.querySelectorAll(i).forEach(r=>{let p=r,x=Math.max(0,Math.floor(p.offsetTop*a)),h=Math.max(x+1,Math.ceil((p.offsetTop+p.offsetHeight)*a));g.push({start:x,end:h})});return g.sort((i,l)=>i.start-l.start)}findLowInkCutRow(t,o,e,a){let g=Math.max(200,Math.floor(e*.72));if(e<=g)return e;let i=Math.min(260,Math.floor(e*.2)),l=Math.max(g,e-i),r=Math.min(t.height-o,e+i);if(r<=l+4)return e;let p=t.getContext("2d",{willReadFrequently:!0});if(!p)return e;let x=p.getImageData(0,o+l,t.width,r-l),{data:h,width:b,height:v}=x,A=e,k=Number.MAX_SAFE_INTEGER,B=4,_=2;for(let f=0;f<v;f+=_){let w=0,U=f*b*4;for(let T=0;T<b;T+=B){let F=U+T*4,q=h[F],L=h[F+1],G=h[F+2];h[F+3]>20&&(q<245||L<245||G<245)&&w++}w<k&&(k=w,A=l+f)}let I=Math.max(g,Math.min(A,e+i)),P=o+I;for(let f of a)if(P>f.start&&P<f.end){let w=f.start-o-4;w>=g&&(I=w);break}return I}addCanvasAsPaginatedA4(t,o,e=[]){let a=t.internal.pageSize.getWidth(),g=t.internal.pageSize.getHeight(),i=document.createElement("canvas"),l=i.getContext("2d");if(!l)throw new Error("Could not create canvas context");let r=Math.floor(o.width*g/a);i.width=o.width,i.height=r;let p=0,x=0;for(;p<o.height;){let h=o.height-p,b=Math.min(r,h),v=h>r?this.findLowInkCutRow(o,p,b,e):b;i.height=v,l.clearRect(0,0,i.width,v),l.drawImage(o,0,p,o.width,v,0,0,o.width,v);let A=i.toDataURL("image/png"),k=v*a/o.width;x>0&&t.addPage(),t.addImage(A,"PNG",0,0,a,k,"","FAST"),p+=v,x++}}loadInvoiceSettings(t,o){return M(this,null,function*(){if(!this.firestore||!t)return null;try{let e=gt(this.firestore,`stores/${t}/settings/invoices`),a=yield mt(e);if(a.exists())return a.data()[o]||null}catch(e){console.error("Error loading invoice settings:",e)}return null})}renderSheetsPaged(t,o){return M(this,null,function*(){let e=t.internal.pageSize.getWidth(),a=t.internal.pageSize.getHeight(),g=Array.from(o.querySelectorAll(".sheet"));for(let i=0;i<g.length;i++){let l=g[i],r=yield(0,j.default)(l,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:l.scrollWidth,height:l.scrollHeight,windowWidth:l.scrollWidth,windowHeight:l.scrollHeight});i>0&&t.addPage(),t.addImage(r.toDataURL("image/png"),"PNG",0,0,e,a,"","FAST")}})}downloadInvoice(t,o,e,a){return M(this,null,function*(){let g=e?yield this.loadInvoiceSettings(e,o):null,i=this.getInvoiceTemplate(t,o,g,a),l=this.isManufacturerStoreType(a),r=document.createElement("div");r.style.position="absolute",r.style.left="-9999px",r.style.width="210mm",r.style.padding=l?"0":"20px",r.style.backgroundColor="white",r.innerHTML=i,document.body.appendChild(r);try{yield new Promise(h=>setTimeout(h,100));let p=new X("p","mm","a4");if(l)yield this.renderSheetsPaged(p,r);else{let h=yield(0,j.default)(r,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:r.scrollWidth,height:r.scrollHeight,windowWidth:r.scrollWidth,windowHeight:r.scrollHeight}),b=this.buildKeepTogetherRanges(r,h);this.addCanvasAsPaginatedA4(p,h,b)}let x=`Invoice-${t.orderNumber||t.orderId}-${new Date().getTime()}.pdf`;p.save(x),document.body.removeChild(r)}catch(p){console.error("Error generating PDF:",p),this.printInvoice(t,o,e,a),document.body.removeChild(r)}})}generateInvoiceBlob(t,o,e,a){return M(this,null,function*(){let g=e?yield this.loadInvoiceSettings(e,o):null,i=this.getInvoiceTemplate(t,o,g,a),l=this.isManufacturerStoreType(a),r=document.createElement("div");r.style.position="absolute",r.style.left="-9999px",r.style.width="210mm",r.style.padding=l?"0":"20px",r.style.backgroundColor="white",r.innerHTML=i,document.body.appendChild(r);try{yield new Promise(h=>setTimeout(h,100));let p=new X("p","mm","a4");if(l)yield this.renderSheetsPaged(p,r);else{let h=yield(0,j.default)(r,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:r.scrollWidth,height:r.scrollHeight,windowWidth:r.scrollWidth,windowHeight:r.scrollHeight}),b=this.buildKeepTogetherRanges(r,h);this.addCanvasAsPaginatedA4(p,h,b)}let x=p.output("blob");return document.body.removeChild(r),x}catch(p){throw console.error("Error generating PDF blob:",p),document.body.removeChild(r),p}})}printInvoice(t,o,e,a){return M(this,null,function*(){let g=e?yield this.loadInvoiceSettings(e,o):null,i=this.getInvoiceTemplate(t,o,g,a),l=window.open("","_blank");if(!l){alert("Please allow popups to print invoice");return}l.document.write(i),l.document.close(),l.onload=()=>{setTimeout(()=>{l.print()},250)}})}getInvoiceTemplate(t,o,e,a){if(this.isManufacturerStoreType(a))return this.getManufacturerTemplate(t,e);switch(o){case"format1":return this.getFormat1Template(t,e);case"format3":return this.getFormat3Template(t,e);default:return this.getFormat1Template(t,e)}}getFormat1Template(t,o){let e=o||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},a=String(t.invoiceTitle||e.headerText||"INVOICE"),g=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${e.fontFamily}; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .preview-header { background-color: ${e.headerColor}; color: #ffffff; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
    .preview-header img { max-width: 150px; max-height: 60px; margin-bottom: 10px; }
    .preview-header h3 { margin: 0; font-size: 24px; }
    .preview-header .store-name { font-size: 14px; margin-top: 5px; }
    .preview-header .invoice-meta { margin-top: 15px; padding-top: 15px; border-top: 1px solid rgba(255,255,255,0.3); }
    .preview-header .invoice-meta p { margin: 3px 0; }
    .preview-body { padding: 20px; background: #fff; }
    .billing-row { display: flex; justify-content: space-between; margin-bottom: 20px; gap: 20px; }
    .billing-box { flex: 1; }
    .section-title { font-size: 14px; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-weight: bold; color: ${e.headerColor}; }
    .billing-box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: ${e.accentColor}; color: #fff; padding: 10px; text-align: left; font-size: 10px; }
    th.text-right { text-align: right; }
    td { padding: 10px; border-bottom: 1px solid #ddd; vertical-align: top; }
    td.text-right { text-align: right; }
    .summary-row { display: flex; justify-content: space-between; padding: 8px 0; }
    .summary-total { display: flex; justify-content: space-between; padding: 8px 0; border-top: 2px solid ${e.accentColor}; font-weight: bold; font-size: 16px; margin-top: 10px; color: ${e.accentColor}; }
    .footer-invoice { margin-top: 30px; text-align: center; color: #666; font-size: 10px; }
    .footer-invoice p { margin: 5px 0; }
    .footer-invoice .disclaimer { font-size: 9px; margin-top: 10px; color: #999; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="preview-header">
      ${e.showLogo&&t.storeLogo?`<img src="${t.storeLogo}" alt="Logo" />`:""}
      <h3>${a}</h3>
      <p class="store-name">${t.storeName||"Store Name"}</p>
      <div class="invoice-meta">
        <p>Invoice #: ${t.orderNumber||t.orderId}</p>
        <p>Date: ${this.formatDate(t.date)}</p>
      </div>
    </div>

    <div class="preview-body">
      <div class="billing-row">
        <div class="billing-box">
          <div class="section-title">Bill To:</div>
          <p><strong>${t.customer.billTo?.name||t.customer.name}</strong></p>
          <p>Phone: ${t.customer.billTo?.phone||t.customer.phone||"N/A"}</p>
          <p>${t.customer.billTo?.address||t.customer.address||""}</p>
          <p>
            ${t.customer.billTo?.city||t.customer.city||""}, ${t.customer.billTo?.state||t.customer.state||""} ${t.customer.billTo?.pin||t.customer.pin||""}
          </p>
          ${t.customer.billTo?.gstin?`<p>GSTIN: ${t.customer.billTo.gstin}</p>`:""}
        </div>
        ${e.showStoreAddress!==!1?`
        <div class="billing-box">
          <div class="section-title">From:</div>
          <p><strong>${t.storeName||"Store Name"}</strong></p>
          <p>${t.storeAddress||"\u2014"}</p>
          <p>Phone: ${t.storePhone||"\u2014"}</p>
          ${t.storeEmail?`<p>Email: ${t.storeEmail}</p>`:""}
          ${t.storeGstin?`<p>GSTIN: ${t.storeGstin}</p>`:""}
        </div>
        `:""}
      </div>

      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>SKU</th>
            <th>Size</th>
            <th class="text-right">Qty</th>
            <th class="text-right">Price</th>
            <th class="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          ${t.items.map(i=>`
          <tr>
            <td>${i.name}</td>
            <td>${i.sku||"-"}</td>
            <td>${i.size||"-"}</td>
            <td class="text-right">${i.quantity}</td>
            <td class="text-right">\u20B9${i.unitPrice.toFixed(2)}</td>
            <td class="text-right">\u20B9${i.total.toFixed(2)}</td>
          </tr>
        `).join("")}
        </tbody>
      </table>

      <div>
        <div class="summary-row">
          <span>Subtotal:</span>
          <span>\u20B9${t.subtotal.toFixed(2)}</span>
        </div>
        <div class="summary-row">
          <span>Shipping:</span>
          <span>\u20B9${t.shipping.toFixed(2)}</span>
        </div>
        ${(t.discount??0)>0?`<div class="summary-row"><span>Discount:</span><span>- \u20B9${(t.discount||0).toFixed(2)}</span></div>`:""}
        ${t.tax>0&&e.showTaxBreakdown!==!1?g?`
        <div class="summary-row"><span>CGST:</span><span>\u20B9${(t.cgst||0).toFixed(2)}</span></div>
        <div class="summary-row"><span>SGST:</span><span>\u20B9${(t.sgst||0).toFixed(2)}</span></div>
        `:`
        <div class="summary-row"><span>IGST:</span><span>\u20B9${(t.igst||0).toFixed(2)}</span></div>
        `:t.tax>0?`<div class="summary-row"><span>Tax:</span><span>\u20B9${t.tax.toFixed(2)}</span></div>`:""}
        <div class="summary-total">
          <span>Total:</span>
          <span>\u20B9${t.total.toFixed(2)}</span>
        </div>
      </div>

      <div class="footer-invoice" style="margin-top: 20px;">
        <p>Payment Method: ${t.paymentMethod}</p>
        <p>${e.footerText}</p>
        <p><strong>Amount in Words:</strong> ${this.amountInWords(t.total)}</p>
        <p class="disclaimer">This is a computer generated invoice and does not require a physical signature.</p>
      </div>
    </div>
  </div>
</body>
</html>
    `}isManufacturerStoreType(t){let o=String(t||"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();return o.includes("manufacturer")||o.includes("manufacture")||o.includes("manufacturing")}getManufacturerTemplate(t,o){let e=o||{},a=String(e?.topHeading||"*SHREE GANESHAY NAMAH*"),g=String(t.invoiceTitle||"TAX INVOICE"),i=g.trim().toUpperCase()==="POS SALES INVOICE"?"SALES ORDER":g,l=i.trim().toUpperCase()==="SALES ORDER",r=t.salesOrderNumber!=null&&Number(t.salesOrderNumber)>0?String(Number(t.salesOrderNumber)):"\u2014",p=String(t.orderNumber||t.orderId||"").trim()||"\u2014",x=String(e?.termsHeading||"TERMS & CONDITIONS"),b=String(e?.termsText||`1. Interest @ 18% p.a will be charged if payment not made within due date.
2. Goods once sold will not be taken back.
3. Subject to local jurisdiction.`).split(`
`).map(s=>s.trim()).filter(Boolean).map(s=>`${s}<br>`).join(""),v=s=>String(s||"").trim().replace(/\s+/g," ").toUpperCase(),A=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"),k=s=>{if(!s?.isSet)return[];let n=v;if(Array.isArray(s?.sizeQuantities)&&s.sizeQuantities.length){let m=s.sizeQuantities.map(c=>n(c?.label??c?.size??c?.name)).filter(c=>!!c);return[...new Set(m)]}let d=Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[];if(d.length){let m=d.map(c=>n(c)).filter(c=>!!c);return[...new Set(m)]}return[]},B=(s,n)=>{let d=String(s||"").split(/[,/|\s]+/g).map(c=>v(c)).filter(Boolean),m=[];for(let c of d){let y=c.match(/^([A-Z0-9]+)-([A-Z0-9]+)$/);if(y&&n&&n.length){let N=y[1],z=y[2],u=n.indexOf(N),$=n.indexOf(z);if(u!==-1&&$!==-1){let C=Math.min(u,$),at=Math.max(u,$);for(let R=C;R<=at;R++)m.push(n[R]);continue}}m.push(c)}return Array.from(new Set(m))},_=s=>{let n=Number(s?.quantity||0),d={};if(!s?.isSet)return d;let m=Array.isArray(s?.sizeQuantities)?s.sizeQuantities:[];if(m.length>0){for(let u of m){let $=v(u?.label??u?.size??u?.name),C=Number(u?.qty??u?.quantity??0);!$||C<=0||(d[$]=(d[$]||0)+C)}if(Object.keys(d).length>0)return d}let y=(Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[]).map(u=>v(u)).filter(Boolean);if(y.length>0){for(let u of y)d[u]=(d[u]||0)+n;return d}let N=k(s),z=B(String(s?.size||""),N.length?N:null);for(let u of z)d[u]=n;return d},I=t.items.map(s=>_(s)),P=Array.from(new Set(I.flatMap(s=>Object.keys(s)))),f=[],w=new Set;for(let s of t.items)for(let n of k(s))P.includes(n)&&!w.has(n)&&(w.add(n),f.push(n));let U=P.filter(s=>!w.has(s)).sort((s,n)=>s.localeCompare(n));f.push(...U);let T=f.length>0?f:["SIZE"],F=t.items.map((s,n)=>{let d=I[n]||{},m=Object.values(d).reduce((c,y)=>c+Number(y||0),0);return m>0?m:Number(s?.quantity||0)}),q=F.reduce((s,n)=>s+Number(n||0),0),L=t.pricingMode||"inclusive",G=s=>{let n=Number(s?.taxRate);if(n>0)return n;let d=Number(s?.pieceCount)||1,m=Number(s?.unitPrice||0);return ht(m,d)*100},Y=s=>{let n=Number(s.total||0),d=G(s);return d<=0||L==="exclusive"?n:n/(1+d/100)},Z=t.items.map(s=>Y(s)),D=t.items.map((s,n)=>{let d=Number(s.quantity||0),m=Number(s.unitPrice||0),c=G(s),y=c>0?1+c/100:1,N=Z[n],z=I[n]||{},u=F[n]||d,$=u>0?u:d>0?d:0,C=$>0&&N?N/$:L==="exclusive"?m:m/y,R=String(s.sku||"").trim()||"-",Nt=String(s.color||"").trim(),At=T.map(lt=>`<td class="c">${z[lt]!=null?z[lt]:""}</td>`).join("");return`
          <tr>
            <td class="c">${n+1}</td>
            <td>${A(R)}</td>
            <td>${A(Nt)}</td>
            <td class="c">${s.hsn||"621142"}</td>
            ${At}
            <td class="c">${u}</td>
            <td class="r">${C.toFixed(2)}</td>
            <td class="r">${N.toFixed(2)}</td>
          </tr>
        `}),ut=Number(t.subtotal||0),xt=Number(t.discount||0),J=Number(t.shipping||0),tt=Number(t.cgst||0),et=Number(t.sgst||0),V=Number(t.igst||0),W=Number(t.tax||0),vt=Number(t.total||0),S=t.items.length>0?Z.reduce((s,n)=>s+n,0):ut,ft=S,st=S+W,Q=S>0?W/S*100:0,bt=!!t.storeState&&!!t.customer.state&&String(t.storeState).toLowerCase()===String(t.customer.state).toLowerCase(),ot=V>0||!bt,wt=7+T.length,yt=`
        <tr>
          <td colspan="${4+T.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${q}</strong></td>
          <td></td>
          <td class="r"><strong>${ft.toFixed(2)}</strong></td>
        </tr>`,$t=s=>Array.from({length:Math.max(0,s)}).map(()=>`
          <tr class="fill">
            ${Array.from({length:wt}).map(()=>"<td></td>").join("")}
          </tr>
        `).join(""),H=(s,n)=>{let d=s.length?s.join(""):`<tr>
            <td class="c">1</td>
            <td>-</td>
            <td>-</td>
            <td class="c">-</td>
            ${T.map(()=>'<td class="c"></td>').join("")}
            <td class="c">0</td>
            <td class="r">0.00</td>
            <td class="r">0.00</td>
          </tr>`,m=n?16:24;return`
    <table class="items">
      <thead>
        <tr>
          <th class="c" style="width:30px;">SR.<br>NO</th>
          <th style="width:90px;">DESCRIPTION OF<br>GOODS</th>
          <th>COLOR</th>
          <th class="c" style="width:72px;">HSN CODE</th>
          ${T.map(c=>`<th class="c" style="width:26px;">${c}</th>`).join("")}
          <th class="c" style="width:54px;">TOTAL PCS</th>
          <th class="r" style="width:72px;">RATE</th>
          <th class="r" style="width:92px;">GROSS<br>AMT</th>
        </tr>
      </thead>
      <tbody>
        ${d}
        ${$t(m-s.length)}
        ${n?yt:""}
      </tbody>
    </table>`},K=16,it=16,Tt=D.length,rt=`
    <div class="header-wrap">
      <div class="top-title">${a}</div>
      <div class="head">
        <div class="left">
          <div class="company">${t.storeName||"COMPANY NAME"}</div>
          <div class="muted">${t.storeAddress||"-"}</div>
          <div class="muted">Contact: ${t.storePhone||"-"} ${t.storeEmail?`, E-mail: ${t.storeEmail}`:""}</div>
          <div><strong>GSTIN : ${t.storeGstin||"-"}</strong></div>
        </div>
        <div class="right">
          ${t.storeLogo?`<img src="${t.storeLogo}" alt="logo" style="max-width:160px;max-height:82px;" />`:"<div style='font-size:24px;font-weight:700;'>LOGO</div>"}
        </div>
      </div>
    </div>
    <div class="inv-title">${i}</div>
    <div class="meta">
      <div class="box">
        ${l?`<div class="kv"><strong>Sales Order Number</strong><span>: ${r}</span></div>
        <div class="kv"><strong>Reference No</strong><span>: ${p}</span></div>`:`<div class="kv"><strong>Invoice No</strong><span>: ${t.orderNumber||t.orderId}</span></div>`}
        <div class="kv"><strong>Date</strong><span>: ${this.formatDateShort(t.date)}</span></div>
        <div class="kv"><strong>E-Way Bill No</strong><span>: -</span></div>
      </div>
      <div class="box">
        <div class="kv"><strong>Transport</strong><span>: ${t.customer?.transporterName||"-"}</span></div>
        <div class="kv"><strong>Trans. Gst No</strong><span>: ${String(t.customer?.transporterGstin||"").trim()||"-"}</span></div>
        <div class="kv"><strong>Place of Supply</strong><span>: ${t.customer.billTo?.city||t.customer.city||"-"}</span></div>
        <div class="kv"><strong>Agent</strong><span>: ${this.formatInvoiceAgentLine(t.customer)}</span></div>
      </div>
    </div>
    <div class="party-wrap">
      <div class="party">
        <h4>Details Of Receiver (Billed to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${t.customer.billTo?.name||t.customer.name||"-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${t.customer.billTo?.address||t.customer.address||"-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${t.customer.billTo?.city||t.customer.city||"-"}, ${t.customer.billTo?.state||t.customer.state||"-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${t.customer.billTo?.pin||t.customer.pin||"-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${t.customer.billTo?.gstin||t.customer.gstin||"-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${t.customer.billTo?.phone||t.customer.phone||"-"}</span></div>
      </div>
      <div class="party">
        <h4>Details Of Consignee (Shipped to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${t.customer.shipTo?.name||t.customer.name||"-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${t.customer.shipTo?.address||t.customer.address||"-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${t.customer.shipTo?.city||t.customer.city||"-"}, ${t.customer.shipTo?.state||t.customer.state||"-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${t.customer.shipTo?.pin||t.customer.pin||"-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${t.customer.shipTo?.gstin||t.customer.gstin||"-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${t.customer.shipTo?.phone||t.customer.phone||"-"}</span></div>
      </div>
    </div>`,nt=`
    <div class="header-wrap">
      <div class="top-title">${a}</div>
      <div class="head compact-head">
        <div class="left">
          <div class="company">${t.storeName||"COMPANY NAME"}</div>
          <div class="muted">${t.storeAddress||"-"}</div>
          <div class="muted">Contact: ${t.storePhone||"-"} ${t.storeEmail?`, E-mail: ${t.storeEmail}`:""}</div>
          <div><strong>GSTIN : ${t.storeGstin||"-"}</strong></div>
        </div>
        <div class="right">
          ${t.storeLogo?`<img src="${t.storeLogo}" alt="logo" style="max-width:145px;max-height:70px;" />`:"<div style='font-size:20px;font-weight:700;'>LOGO</div>"}
        </div>
      </div>
    </div>
    <div class="inv-title compact-title">${i}</div>`,E=[];if(Tt<=K)E.push(`
  <div class="sheet final-sheet">
    ${rt}
    ${H(D,!0)}
    __TOTALS_AND_BANK__
  </div>`);else{let s=D.slice(0,K),n=D.slice(K),d=[];for(let c=0;c<n.length;c+=it)d.push(n.slice(c,c+it));let m=d.pop()||[];E.push(`
  <div class="sheet first-sheet">
    ${rt}
    ${H(s,!1)}
  </div>`);for(let c of d)E.push(`
  <div class="sheet continuation continuation-sheet">
    ${nt}
    ${H(c,!1)}
  </div>`);E.push(`
  <div class="sheet continuation final-sheet">
    ${nt}
    ${H(m,!0)}
    __TOTALS_AND_BANK__
  </div>`)}let St=E.join("");return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 8mm; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 11px; color: #111; background: #fff; }
    .sheet {
      width: 100%;
      border: 1px solid #111;
      page-break-after: always;
      height: 297mm;
      overflow: hidden;
      padding: 0 4px;
    }
    .sheet + .sheet { page-break-before: always; }
    .header-wrap { border: 1px solid #111; margin: 3px 3px 0 3px; }
    .top-title { text-align: center; font-weight: 700; padding: 1px 8px; font-size: 11px; line-height: 1.1; border-bottom: 1px solid #111; }
    .head { display: grid; grid-template-columns: 2fr 1fr; min-height: 100px; }
    .compact-head { min-height: 72px; }
    .head .left { border-right: 1px solid #111; padding: 5px 8px; }
    .head .right { padding: 5px 8px; display: flex; align-items: flex-start; justify-content: center; }
    .company { font-size: 20px; font-weight: 800; line-height: 1; letter-spacing: .3px; margin-bottom: 4px; text-transform: uppercase; }
    .muted { color: #111; font-size: 10px; line-height: 1.2; }
    .inv-title { text-align: center; font-weight: 600; padding: 2px 4px; border-bottom: 1px solid #111; font-size: 20px; letter-spacing: .6px; text-transform: uppercase; }
    .compact-title { font-size: 16px; padding: 1px 4px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .meta .box { min-height: 84px; padding: 6px 8px; }
    .meta .box:first-child { border-right: 1px solid #111; }
    .kv { display: grid; grid-template-columns: 120px 1fr; gap: 4px; margin-bottom: 2px; font-size: 11px; }
    .party-wrap { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .party { min-height: 95px; padding: 4px 8px; }
    .party:first-child { border-right: 1px solid #111; }
    .party h4 { margin: 0 0 4px 0; text-align: center; border-bottom: 1px solid #111; font-size: 12px; line-height: 1.2; }
    table { width: 100%; border-collapse: collapse; }
    .items th, .items td { border: 1px solid #111; padding: 3px; font-size: 10px; }
    .items th { background: #f2f2f2; font-weight: 700; }
    .r { text-align: right; }
    .c { text-align: center; }
    .fill td { height: 18px; }
    .totals {
      display: grid;
      grid-template-columns: 63% 37%;
      border-top: 1px solid #111;
      border-left: 1px solid #111;
      border-right: 1px solid #111;
    }
    .notes { border-right: 1px solid #111; min-height: 170px; }
    .notes .pad { padding: 4px 6px; }
    .summary table td { border: 1px solid #111; padding: 3px 4px; font-size: 11px; }
    .summary .label { width: 64%; }
    .bank-row {
      display: grid;
      grid-template-columns: 63% 37%;
      border-top: 1px solid #111;
      border-left: 1px solid #111;
      border-right: 1px solid #111;
      border-bottom: 1px solid #111;
      min-height: 86px;
    }
    .bank { border-right: 1px solid #111; padding: 6px; }
    .sign { padding: 6px; display: flex; flex-direction: column; justify-content: space-between; }
    .amount-words { font-weight: 700; margin: 6px 0; font-size: 10px; text-transform: uppercase; }
    .small { font-size: 9px; line-height: 1.3; }
    .gst-summary { width: 100%; margin-top: 4px; border-collapse: collapse; }
    .gst-summary th, .gst-summary td { border: 1px solid #111; padding: 3px; font-size: 10px; }
    .gst-summary th { text-align: center; background: #f2f2f2; }
  </style>
</head>
<body>
  ${St.replace(/__TOTALS_AND_BANK__/g,`

    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words : ${this.amountInWords(S)}</div>
        <div class="pad">
          <table class="gst-summary">
            ${ot?`
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>IGST (%)</th>
              <th>IGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
            </tr>
            <tr>
              <td class="r">${S.toFixed(2)}</td>
              <td class="r">${Q.toFixed(2)}</td>
              <td class="r">${V.toFixed(2)}</td>
              <td class="r">${st.toFixed(2)}</td>
            </tr>
            `:`
            <tr><th colspan="6">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>CGST (%)</th>
              <th>CGST AMOUNT</th>
              <th>SGST (%)</th>
              <th>SGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
            </tr>
            <tr>
              <td class="r">${S.toFixed(2)}</td>
              <td class="r">${(Q/2).toFixed(2)}</td>
              <td class="r">${tt.toFixed(2)}</td>
              <td class="r">${(Q/2).toFixed(2)}</td>
              <td class="r">${et.toFixed(2)}</td>
              <td class="r">${st.toFixed(2)}</td>
            </tr>
            `}
          </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${x}</div>
          ${b}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r">${xt.toFixed(2)}</td></tr>
          ${J>0?`<tr><td class="label">Freight Paid</td><td class="r">${J.toFixed(2)}</td></tr>`:""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r">${S.toFixed(2)}</td></tr>
          ${ot?`<tr><td class="label">IGST Total</td><td class="r">${V.toFixed(2)}</td></tr>`:`
                <tr><td class="label">CGST Total</td><td class="r">${tt.toFixed(2)}</td></tr>
                <tr><td class="label">SGST Total</td><td class="r">${et.toFixed(2)}</td></tr>
              `}
          ${W>0?`<tr><td class="label">Tax Amount GST</td><td class="r">${W.toFixed(2)}</td></tr>`:'<tr><td class="label">Tax Amount GST</td><td class="r">0.00</td></tr>'}
          <tr><td class="label">TCS</td><td class="r">0.00</td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong>${vt.toFixed(2)}</strong></td></tr>
        </table>
      </div>
    </div>

    <div class="bank-row">
      <div class="bank">
        <div class="kv"><strong>Bank</strong><span>: ${t.bankName||"-"}</span></div>
        <div class="kv"><strong>Account Number</strong><span>: ${t.bankAccount||"-"}</span></div>
        <div class="kv"><strong>IFSC Code</strong><span>: ${t.bankIfsc||"-"}</span></div>
        <div class="kv"><strong>Branch</strong><span>: ${t.bankBranch||"-"}</span></div>
      </div>
      <div class="sign">
        <div class="small">Certified that the particulars given above are true and correct.</div>
        <div><strong>For, ${t.storeName||"COMPANY NAME"}</strong></div>
        <div style="padding-top: 16px;"><strong>Authorised Signatory</strong></div>
      </div>
    </div>
    `)}
</body>
</html>
    `}getFormat3Template(t,o){let e=o||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!1,headerText:"INVOICE"},a=String(t.invoiceTitle||e.headerText||"INVOICE"),g=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${e.fontFamily}; padding: 12px; font-size: 11px; background: white; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 15px; }
    .header-section .logo-wrap { margin-bottom: 10px; }
    .header-section .logo-wrap img { max-width: 80px; max-height: 80px; border-radius: 50%; }
    .header-section .company-name { font-size: 20px; font-weight: bold; color: ${e.headerColor}; margin-bottom: 5px; }
    .header-section .company-details { font-size: 10px; color: #333; line-height: 1.5; margin-bottom: 10px; }
    .header-section .invoice-title { font-size: 18px; font-weight: bold; color: ${e.headerColor}; margin: 10px 0; text-decoration: underline; text-decoration-color: ${e.headerColor}; }
    .header-section .invoice-info { display: flex; justify-content: space-between; font-size: 10px; margin-top: 8px; }
    .bill-to-section { margin-bottom: 15px; }
    .bill-to-title { font-size: 12px; font-weight: bold; color: ${e.accentColor}; margin-bottom: 5px; }
    .bill-to-details { font-size: 10px; color: #333; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
    table th { background: ${e.accentColor}; color: white; padding: 8px 5px; font-weight: bold; border: 1px solid #ddd; }
    table td { padding: 6px 5px; border: 1px solid #ddd; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 15px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 11px; color: ${e.headerColor}; }
    .total-row.final { padding: 8px 0; border-top: 2px solid ${e.accentColor}; font-weight: bold; font-size: 14px; margin-top: 8px; color: ${e.accentColor}; }
    .tax-summary { margin-top: 10px; }
    .tax-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; color: ${e.headerColor}; }
    .amount-words { margin-top: 10px; padding: 8px; background: #fff3cd; border: 1px solid #ffc107; font-size: 10px; font-weight: bold; border-radius: 4px; }
    .terms { margin-top: 15px; font-size: 9px; color: #666; }
    .signature-section { margin-top: 25px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 160px; font-size: 10px; }
    .signature-box .line { border-top: 1px solid #000; padding-top: 5px; margin-top: 30px; }
    .footer { margin-top: 20px; padding-top: 15px; border-top: 1px solid #ddd; text-align: center; font-size: 9px; color: #666; }
    .footer p { margin: 4px 0; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      ${e.showLogo&&t.storeLogo?`<div class="logo-wrap"><img src="${t.storeLogo}" alt="Logo" /></div>`:""}
      <div class="company-name">${t.storeName||"Store Name"}</div>
      <div class="company-details">
        ${t.storeAddress||"Store Address"}<br>
        Ph: ${t.storePhone||"\u2014"} | ${t.storeEmail||"\u2014"}
      </div>
      <div class="invoice-title">${a}</div>
      <div class="invoice-info">
        <div><strong>Invoice No:</strong> ${t.orderNumber||t.orderId}</div>
        <div><strong>Date:</strong> ${this.formatDate(t.date)}</div>
      </div>
    </div>

    <div class="bill-to-section">
      <div class="bill-to-title">Bill To:</div>
      <div class="bill-to-details">
        <strong>${t.customer.billTo?.name||t.customer.name}</strong><br>
        ${t.customer.billTo?.address||t.customer.address||""}<br>
        ${t.customer.billTo?.city||t.customer.city||""}, ${t.customer.billTo?.state||t.customer.state||""} ${t.customer.billTo?.pin||t.customer.pin||""}<br>
        Ph: ${t.customer.billTo?.phone||t.customer.phone||"N/A"}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 30px;">#</th>
          <th>Item</th>
          <th style="width: 40px;" class="text-center">Qty</th>
          <th style="width: 70px;" class="text-right">Rate</th>
          <th style="width: 70px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${t.items.map((i,l)=>`
          <tr>
            <td class="text-center">${l+1}</td>
            <td>${i.name}${i.size?` (${i.size})`:""}${i.sku?` [${i.sku}]`:""}<br><small style="color: #666; font-size: 9px;">HSN: ${i.hsn||"621142"}</small></td>
            <td class="text-center">${i.quantity}</td>
            <td class="text-right">\u20B9${i.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${i.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>

    <div class="totals-section">
      <div class="total-row"><span>Subtotal:</span><span>\u20B9${t.subtotal.toFixed(2)}</span></div>
      <div class="total-row"><span>Shipping:</span><span>\u20B9${t.shipping.toFixed(2)}</span></div>
      ${(t.discount??0)>0?`<div class="total-row"><span>Discount:</span><span>- \u20B9${(t.discount||0).toFixed(2)}</span></div>`:""}
      ${t.tax>0&&e.showTaxBreakdown!==!1?g?`
      <div class="tax-summary">
        <div class="tax-row"><span>CGST:</span><span>\u20B9${(t.cgst||0).toFixed(2)}</span></div>
        <div class="tax-row"><span>SGST:</span><span>\u20B9${(t.sgst||0).toFixed(2)}</span></div>
        <div class="tax-row"><span>Total Tax:</span><span>\u20B9${t.tax.toFixed(2)}</span></div>
      </div>
      `:`
      <div class="tax-summary">
        <div class="tax-row"><span>IGST:</span><span>\u20B9${(t.igst||0).toFixed(2)}</span></div>
        <div class="tax-row"><span>Total Tax:</span><span>\u20B9${t.tax.toFixed(2)}</span></div>
      </div>
      `:""}
      <div class="total-row final"><span>Grand Total:</span><span>\u20B9${t.total.toFixed(2)}</span></div>
      <div class="amount-words">Amount in words: <strong>INR ${this.amountInWords(t.total)}</strong></div>
    </div>

    <div class="terms"><strong>Terms:</strong> Subject to local jurisdiction. Goods once sold will not be taken back.</div>

    <div class="signature-section">
      <div class="signature-box"><div class="line">Receiver's Signature</div></div>
      <div class="signature-box"><div class="line">For ${t.storeName||"Store Name"}</div><div style="margin-top: 5px; font-size: 9px;">Authorised Signatory</div></div>
    </div>

    <div class="footer">
      <p><strong>Payment:</strong> ${t.paymentMethod}</p>
      <p>${e.footerText}</p>
      <p style="margin-top: 8px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `}formatDate(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(t)}formatDateShort(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(t)}numberToWords(t){let o=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],e=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return t===0?"Zero":t<20?o[t]:t<100?e[Math.floor(t/10)]+(t%10!==0?" "+o[t%10]:""):t<1e3?o[Math.floor(t/100)]+" Hundred"+(t%100!==0?" "+this.numberToWords(t%100):""):t<1e5?this.numberToWords(Math.floor(t/1e3))+" Thousand"+(t%1e3!==0?" "+this.numberToWords(t%1e3):""):t<1e7?this.numberToWords(Math.floor(t/1e5))+" Lakh"+(t%1e5!==0?" "+this.numberToWords(t%1e5):""):this.numberToWords(Math.floor(t/1e7))+" Crore"+(t%1e7!==0?" "+this.numberToWords(t%1e7):"")}formatInvoiceAgentLine(t){let o=t,e=String(o?.agentName||o?.agencyName||"").trim(),a=String(o?.agentPhone||"").trim();return!e&&!a?"-":e&&a?`${e} \u2014 ${a}`:e||a}amountInWords(t){let o=Math.floor(t),e=Math.round((t-o)*100),a=this.numberToWords(o)+" Rupees";return e>0&&(a+=" and "+this.numberToWords(e)+" Paise"),a+" Only"}static \u0275fac=function(o){return new(o||O)(ct(pt))};static \u0275prov=dt({token:O,factory:O.\u0275fac,providedIn:"root"})}return O})();export{Pt as a};
