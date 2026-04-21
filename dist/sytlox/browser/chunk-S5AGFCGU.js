import{b as rt}from"./chunk-G2ANKOCA.js";import{a as V}from"./chunk-JE4SLKSH.js";import{_ as st,ga as ot,ia as it}from"./chunk-2F7A574B.js";import{S as tt,X as et}from"./chunk-IIHD3NO7.js";import{a as ct}from"./chunk-P6KQUN7B.js";import{e as dt,g as R}from"./chunk-RA2WU32H.js";var Q=dt(ct());var pt=(()=>{class L{firestore;constructor(t){this.firestore=t}buildKeepTogetherRanges(t,i){let e=[".notes",".totals",".summary",".bank-row",".amount-words",".gst-summary",".terms"],l=i.height/Math.max(1,t.scrollHeight),d=[];for(let r of e)t.querySelectorAll(r).forEach(m=>{let c=m,u=Math.max(0,Math.floor(c.offsetTop*l)),x=Math.max(u+1,Math.ceil((c.offsetTop+c.offsetHeight)*l));d.push({start:u,end:x})});return d.sort((r,o)=>r.start-o.start)}findLowInkCutRow(t,i,e,l){let d=Math.max(200,Math.floor(e*.72));if(e<=d)return e;let r=Math.min(260,Math.floor(e*.2)),o=Math.max(d,e-r),m=Math.min(t.height-i,e+r);if(m<=o+4)return e;let c=t.getContext("2d",{willReadFrequently:!0});if(!c)return e;let u=c.getImageData(0,i+o,t.width,m-o),{data:x,width:f,height:y}=u,T=e,A=Number.MAX_SAFE_INTEGER,I=4,E=2;for(let p=0;p<y;p+=E){let w=0,P=p*f*4;for(let z=0;z<f;z+=I){let C=P+z*4,O=x[C],j=x[C+1],B=x[C+2];x[C+3]>20&&(O<245||j<245||B<245)&&w++}w<A&&(A=w,T=o+p)}let $=Math.max(d,Math.min(T,e+r)),b=i+$;for(let p of l)if(b>p.start&&b<p.end){let w=p.start-i-4;w>=d&&($=w);break}return $}addCanvasAsPaginatedA4(t,i,e=[]){let l=t.internal.pageSize.getWidth(),d=t.internal.pageSize.getHeight(),r=document.createElement("canvas"),o=r.getContext("2d");if(!o)throw new Error("Could not create canvas context");let m=Math.floor(i.width*d/l);r.width=i.width;let c=0,u=0;for(;c<i.height;){let x=i.height-c,f=Math.min(m,x),y=x>m?this.findLowInkCutRow(i,c,f,e):f;r.height=y,o.clearRect(0,0,r.width,y),o.drawImage(i,0,c,i.width,y,0,0,i.width,y);let T=r.toDataURL("image/png"),A=y*l/i.width;u>0&&t.addPage(),t.addImage(T,"PNG",0,0,l,A,"","FAST"),c+=y,u++}}loadInvoiceSettings(t,i){return R(this,null,function*(){if(!this.firestore||!t)return null;try{let e=ot(this.firestore,`stores/${t}/settings/invoices`),l=yield it(e);if(l.exists())return l.data()[i]||null}catch(e){console.error("Error loading invoice settings:",e)}return null})}downloadInvoice(t,i,e,l){return R(this,null,function*(){let d=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,d,l),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=r,document.body.appendChild(o);try{yield new Promise(f=>setTimeout(f,100));let m=yield(0,Q.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:o.scrollWidth,height:o.scrollHeight,windowWidth:o.scrollWidth,windowHeight:o.scrollHeight}),c=new V("p","mm","a4"),u=this.buildKeepTogetherRanges(o,m);this.addCanvasAsPaginatedA4(c,m,u);let x=`Invoice-${t.orderNumber||t.orderId}-${new Date().getTime()}.pdf`;c.save(x),document.body.removeChild(o)}catch(m){console.error("Error generating PDF:",m),this.printInvoice(t,i,e,l),document.body.removeChild(o)}})}generateInvoiceBlob(t,i,e,l){return R(this,null,function*(){let d=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,d,l),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=r,document.body.appendChild(o);try{yield new Promise(f=>setTimeout(f,100));let m=yield(0,Q.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:o.scrollWidth,height:o.scrollHeight,windowWidth:o.scrollWidth,windowHeight:o.scrollHeight}),c=new V("p","mm","a4"),u=this.buildKeepTogetherRanges(o,m);this.addCanvasAsPaginatedA4(c,m,u);let x=c.output("blob");return document.body.removeChild(o),x}catch(m){throw console.error("Error generating PDF blob:",m),document.body.removeChild(o),m}})}printInvoice(t,i,e,l){return R(this,null,function*(){let d=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,d,l),o=window.open("","_blank");if(!o){alert("Please allow popups to print invoice");return}o.document.write(r),o.document.close(),o.onload=()=>{setTimeout(()=>{o.print()},250)}})}getInvoiceTemplate(t,i,e,l){return this.isManufacturerStoreType(l)?this.getManufacturerTemplate(t,e):this.getWholesaleClassicTemplate(t,e)}getWholesaleClassicTemplate(t,i){let e=i||{headerColor:"#111111",accentColor:"#111111",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"This is a Computer Generated Invoice",showTaxBreakdown:!0,headerText:"TAX INVOICE"},l=String(t.invoiceTitle||e.headerText||"TAX INVOICE"),d=t.orderNumber||t.orderId,r=this.formatDateShort(t.date),o=Number(t.subtotal||0),m=Number(t.discount||0),c=Number(t.shipping||0),u=Number(t.tax||0),x=Number(t.total||0),f=!!t.storeState&&!!t.customer.state&&String(t.storeState).toLowerCase()===String(t.customer.state).toLowerCase(),y=Number(t.igst||0)>0||!f,T=y?"IGST":"CGST+SGST",A=y?Number(t.igst||0):Number(t.cgst||0)+Number(t.sgst||0),I=t.items.map((p,w)=>{let P=Number(p.quantity||0),z=Number(p.unitPrice||0),C=Number(p.total||0),O=`${p.name}${p.size?` (${p.size})`:""}${p.sku?` [${p.sku}]`:""}`;return`
          <tr>
            <td class="c">${w+1}</td>
            <td>${O}</td>
            <td class="c">${p.hsn||"62114210"}</td>
            <td class="r">${P}</td>
            <td class="r">${z.toFixed(2)}</td>
            <td class="c">Pcs</td>
            <td class="r">0</td>
            <td class="r">${C.toFixed(2)}</td>
          </tr>
        `}).join(""),E=t.items.reduce((p,w)=>p+Number(w.quantity||0),0),$=t.customer.billTo||{},b=t.customer.shipTo||{};return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${d}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 8mm; }
    body { margin: 0; font-family: ${e.fontFamily}; font-size: 11px; color: #111; background: #fff; }
    .sheet { width: 100%; border: 1px solid #111; }
    .title { text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 1px; padding: 8px 0; border-bottom: 1px solid #111; }
    .head { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .cell { padding: 6px; border-right: 1px solid #111; min-height: 114px; }
    .head .cell:last-child { border-right: none; }
    .label { font-weight: 700; }
    .small { font-size: 10px; line-height: 1.25; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid #111; }
    .meta-box { padding: 0; border-right: 1px solid #111; }
    .meta-box:last-child { border-right: none; }
    .meta-row { display: grid; grid-template-columns: 45% 55%; border-bottom: 1px solid #111; min-height: 24px; }
    .meta-row:last-child { border-bottom: none; }
    .meta-row > div { padding: 4px 6px; }
    .meta-row > div:first-child { border-right: 1px solid #111; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; }
    .items th, .items td { border: 1px solid #111; padding: 4px; vertical-align: top; }
    .items th { background: #f2f2f2; font-size: 10px; }
    .c { text-align: center; }
    .r { text-align: right; }
    .summary td { border: 1px solid #111; padding: 4px; font-size: 10px; }
    .amount-words { border-top: 1px solid #111; padding: 5px 6px; font-size: 10px; }
    .footer-grid { display: grid; grid-template-columns: 1fr 320px; border-top: 1px solid #111; min-height: 115px; }
    .footer-left { border-right: 1px solid #111; padding: 6px; }
    .footer-right { padding: 6px; display: flex; flex-direction: column; justify-content: space-between; }
    .sign { text-align: center; font-weight: 700; }
    .note { text-align: center; border-top: 1px solid #111; padding: 4px; font-size: 10px; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="title">${l}</div>

    <div class="head">
      <div class="cell small">
        <div class="label">${t.storeName||"Store Name"}</div>
        <div>${t.storeAddress||"-"}</div>
        <div>Phone: ${t.storePhone||"-"}</div>
        ${t.storeEmail?`<div>Email: ${t.storeEmail}</div>`:""}
        <div>GSTIN/UIN: ${t.storeGstin||"-"}</div>
        <div>State: ${t.storeState||"-"}${t.storeStateCode?`, Code: ${t.storeStateCode}`:""}</div>
      </div>
      <div class="cell small">
        <div><span class="label">Invoice No.</span> ${d}</div>
        <div><span class="label">Dated</span> ${r}</div>
        <div><span class="label">Delivery Note</span> -</div>
        <div><span class="label">Mode/Terms of Payment</span> ${t.paymentMethod||"-"}</div>
        <div><span class="label">Reference No.</span> ${d}</div>
        <div><span class="label">Other Reference(s)</span> ${t.customer?.agentName||t.customer?.agencyName||"-"}</div>
        <div><span class="label">Dispatch Doc No.</span> -</div>
        <div><span class="label">Destination</span> ${b.city||$.city||t.customer.city||"-"}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-box small">
        <div class="label" style="padding: 4px 6px; border-bottom: 1px solid #111;">Consignee (Ship to)</div>
        <div style="padding: 4px 6px;">
          <div><strong>${b.name||t.customer.name}</strong></div>
          <div>${b.address||t.customer.address||"-"}</div>
          <div>PIN: ${b.pin||t.customer.pin||"-"}</div>
          <div>MOB: ${b.phone||t.customer.phone||"-"}</div>
          <div>GSTIN/UIN: ${b.gstin||"-"}</div>
          <div>State Name: ${b.state||t.customer.state||"-"}</div>
        </div>
      </div>
      <div class="meta-box small">
        <div class="label" style="padding: 4px 6px; border-bottom: 1px solid #111;">Buyer (Bill to)</div>
        <div style="padding: 4px 6px;">
          <div><strong>${$.name||t.customer.name}</strong></div>
          <div>${$.address||t.customer.address||"-"}</div>
          <div>PIN: ${$.pin||t.customer.pin||"-"}</div>
          <div>MOB: ${$.phone||t.customer.phone||"-"}</div>
          <div>GSTIN/UIN: ${$.gstin||t.customer.gstin||"-"}</div>
          <div>State Name: ${$.state||t.customer.state||"-"}</div>
        </div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th class="c" style="width:42px;">Sr No.</th>
          <th>Description of Goods/Services</th>
          <th class="c" style="width:90px;">HSN/SAC</th>
          <th class="r" style="width:80px;">Quantity</th>
          <th class="r" style="width:90px;">Rate</th>
          <th class="c" style="width:50px;">per</th>
          <th class="r" style="width:60px;">Disc %</th>
          <th class="r" style="width:100px;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${I}
      </tbody>
    </table>

    <table class="summary">
      <tr><td class="r"><strong>Sub Total</strong></td><td class="r" style="width:160px;"><strong>${o.toFixed(2)}</strong></td></tr>
      ${m>0?`<tr><td class="r">Discount</td><td class="r">-${m.toFixed(2)}</td></tr>`:""}
      ${c>0?`<tr><td class="r">Freight / Shipping</td><td class="r">${c.toFixed(2)}</td></tr>`:""}
      ${u>0?`<tr><td class="r">${T}</td><td class="r">${A.toFixed(2)}</td></tr>`:""}
      <tr><td class="r"><strong>Total Qty</strong></td><td class="r"><strong>${E}</strong></td></tr>
      <tr><td class="r"><strong>Grand Total</strong></td><td class="r"><strong>\u20B9 ${x.toFixed(2)}</strong></td></tr>
    </table>

    <div class="amount-words"><strong>Amount Chargeable (in words):</strong> ${this.amountInWords(x)}</div>

    <div class="footer-grid">
      <div class="footer-left small">
        <div><strong>Company's PAN :</strong> ${String(t.storeGstin||"").slice(2,12)||"-"}</div>
        <div style="margin-top: 8px;">
          Declaration<br>
          We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
        </div>
      </div>
      <div class="footer-right">
        <div class="small"><strong>for ${t.storeName||"Store Name"}</strong></div>
        <div class="sign">Authorised Signatory</div>
      </div>
    </div>
    <div class="note">${e.footerText||"This is a Computer Generated Invoice"}</div>
  </div>
</body>
</html>
    `}getFormat1Template(t,i){let e=i||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},l=String(t.invoiceTitle||e.headerText||"INVOICE"),d=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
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
      <h3>${l}</h3>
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
          ${t.items.map(r=>`
          <tr>
            <td>${r.name}</td>
            <td>${r.sku||"-"}</td>
            <td>${r.size||"-"}</td>
            <td class="text-right">${r.quantity}</td>
            <td class="text-right">\u20B9${r.unitPrice.toFixed(2)}</td>
            <td class="text-right">\u20B9${r.total.toFixed(2)}</td>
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
        ${t.tax>0&&e.showTaxBreakdown!==!1?d?`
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
    `}isManufacturerStoreType(t){let i=String(t||"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();return i.includes("manufacturer")||i.includes("manufacture")}getManufacturerTemplate(t,i){let e=i||{},l=String(e?.topHeading||"*SHREE GANESHAY NAMAH*"),d=String(t.invoiceTitle||"TAX INVOICE"),r=d.trim().toUpperCase()==="POS SALES INVOICE"?"PO SALES ORDER":d,o=String(e?.termsHeading||"TERMS & CONDITIONS"),c=String(e?.termsText||`1. Interest @ 18% p.a will be charged if payment not made within due date.
2. Goods once sold will not be taken back.
3. Subject to local jurisdiction.`).split(`
`).map(s=>s.trim()).filter(Boolean).map(s=>`${s}<br>`).join(""),u=s=>String(s||"").trim().replace(/\s+/g," ").toUpperCase(),x=s=>{let n=u;if(Array.isArray(s?.sizeQuantities)&&s.sizeQuantities.length){let v=s.sizeQuantities.map(g=>n(g?.label??g?.size??g?.name)).filter(g=>!!g);return[...new Set(v)]}let a=Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[];if(a.length){let v=a.map(g=>n(g)).filter(g=>!!g);return[...new Set(v)]}return[]},f=(s,n)=>{let a=String(s||"").split(/[,/|\s]+/g).map(g=>u(g)).filter(Boolean),v=[];for(let g of a){let S=g.match(/^([A-Z0-9]+)-([A-Z0-9]+)$/);if(S&&n&&n.length){let k=S[1],M=S[2],h=n.indexOf(k),N=n.indexOf(M);if(h!==-1&&N!==-1){let G=Math.min(h,N),q=Math.max(h,N);for(let D=G;D<=q;D++)v.push(n[D]);continue}}v.push(g)}return Array.from(new Set(v))},y=s=>{let n=Number(s?.quantity||0),a={},v=Array.isArray(s?.sizeQuantities)?s.sizeQuantities:[];if(v.length>0){for(let h of v){let N=u(h?.label??h?.size??h?.name),G=Number(h?.qty??h?.quantity??0);!N||G<=0||(a[N]=(a[N]||0)+G)}if(Object.keys(a).length>0)return a}let S=(Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[]).map(h=>u(h)).filter(Boolean);if(S.length>0){for(let h of S)a[h]=(a[h]||0)+n;return a}let k=x(s),M=f(String(s?.size||""),k.length?k:null);if(M.length>1){for(let h of M)a[h]=n;return a}return M.length===1&&(a[M[0]]=n),a},T=t.items.map(s=>y(s)),A=Array.from(new Set(T.flatMap(s=>Object.keys(s)))),I=[],E=new Set;for(let s of t.items)for(let n of x(s))A.includes(n)&&!E.has(n)&&(E.add(n),I.push(n));let $=A.filter(s=>!E.has(s)).sort((s,n)=>s.localeCompare(n));I.push(...$);let b=I.length>0?I:["SIZE"],p=t.items.map((s,n)=>{let a=T[n]||{},v=Object.values(a).reduce((g,S)=>g+Number(S||0),0);return v>0?v:Number(s?.quantity||0)}),w=p.reduce((s,n)=>s+Number(n||0),0),P=t.pricingMode||"inclusive",z=s=>{let n=Number(s?.taxRate);if(n>0)return n;let a=Number(s?.pieceCount)||1,v=Number(s?.unitPrice||0);return rt(v,a)*100},C=s=>{let n=Number(s.total||0),a=z(s);return a<=0||P==="exclusive"?n:n/(1+a/100)},O=t.items.map(s=>C(s)),j=t.items.map((s,n)=>{let a=Number(s.quantity||0),v=Number(s.unitPrice||0),g=z(s),S=g>0?1+g/100:1,k=O[n],M=T[n]||{},h=p[n]||a,N=h>0?h:s?.isSet&&Number(s?.pieceCount)>1&&a>0?a*Number(s.pieceCount):a>0?a:0,G=N>0&&k?k/N:P==="exclusive"?v:v/S,q=b.map(D=>`<td class="c">${D==="SIZE"?"-":M[D]??""}</td>`).join("");return`
          <tr>
            <td class="c">${n+1}</td>
            <td>${s.sku||`R-${String(n+7).padStart(3,"0")}`}</td>
            <td>${s.name||"-"}</td>
            <td class="c">${s.hsn||"620462"}</td>
            ${q}
            <td class="c">${h}</td>
            <td class="r">${G.toFixed(2)}</td>
            <td class="r">${k.toFixed(2)}</td>
          </tr>
        `}).join(""),B=Number(t.subtotal||0),X=Number(t.discount||0),Y=Number(t.shipping||0),K=Number(t.cgst||0),Z=Number(t.sgst||0),H=Number(t.igst||0),W=Number(t.tax||0),nt=Number(t.total||0),F=t.items.length>0?O.reduce((s,n)=>s+n,0):B,lt=F,_=F+W,U=F>0?W/F*100:0,at=!!t.storeState&&!!t.customer.state&&String(t.storeState).toLowerCase()===String(t.customer.state).toLowerCase(),J=H>0||!at;return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 8mm; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 11px; color: #111; background: #fff; }
    .sheet { width: 100%; border: 1px solid #111; }
    .top-title { text-align: center; font-weight: 700; padding: 1px 8px 0 8px; font-size: 11px; line-height: 1.1; }
    .head { display: grid; grid-template-columns: 2fr 1fr; border-bottom: 1px solid #111; min-height: 100px; }
    .head .left { border-right: none; padding: 5px 8px; }
    .head .right { padding: 5px 8px; display: flex; align-items: flex-start; justify-content: center; }
    .company { font-size: 20px; font-weight: 800; line-height: 1; letter-spacing: .3px; margin-bottom: 4px; text-transform: uppercase; }
    .muted { color: #111; font-size: 10px; line-height: 1.2; }
    .inv-title { text-align: center; font-weight: 600; padding: 2px 4px; border-bottom: 1px solid #111; font-size: 20px; letter-spacing: .6px; text-transform: uppercase; }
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
    .totals { display: grid; grid-template-columns: 63% 37%; border-top: 1px solid #111; }
    .notes { border-right: 1px solid #111; min-height: 170px; }
    .notes .pad { padding: 4px 6px; }
    .summary table td { border: 1px solid #111; padding: 3px 4px; font-size: 11px; }
    .summary .label { width: 64%; }
    .bank-row { display: grid; grid-template-columns: 63% 37%; border-top: 1px solid #111; min-height: 86px; }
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
  <div class="sheet">
    <div class="top-title">${l}</div>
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

    <div class="inv-title">${r}</div>

    <div class="meta">
      <div class="box">
        <div class="kv"><strong>Invoice No</strong><span>: ${t.orderNumber||t.orderId}</span></div>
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
    </div>

    <table class="items">
      <thead>
        <tr>
          <th class="c" style="width:30px;">SR.<br>NO</th>
          <th style="width:90px;">DESCRIPTION OF<br>GOODS</th>
          <th>COLOR</th>
          <th class="c" style="width:72px;">HSN CODE</th>
          ${b.map(s=>`<th class="c" style="width:26px;">${s}</th>`).join("")}
          <th class="c" style="width:54px;">TOTAL PCS</th>
          <th class="r" style="width:72px;">RATE</th>
          <th class="r" style="width:92px;">GROSS<br>AMT</th>
        </tr>
      </thead>
      <tbody>
        ${j||`<tr>
            <td class="c">1</td>
            <td>-</td>
            <td>-</td>
            <td class="c">-</td>
            ${b.map(()=>'<td class="c"></td>').join("")}
            <td class="c">0</td>
            <td class="r">0.00</td>
            <td class="r">0.00</td>
          </tr>`}
        ${Array.from({length:Math.max(0,7-t.items.length)}).map(()=>`
          <tr class="fill">
            ${Array.from({length:7+b.length}).map(()=>"<td></td>").join("")}
          </tr>
        `).join("")}
        <tr>
          <td colspan="${4+b.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${w}</strong></td>
          <td></td>
          <td class="r"><strong>${lt.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words : ${this.amountInWords(F)}</div>
        <div class="pad">
          <table class="gst-summary">
            ${J?`
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>IGST (%)</th>
              <th>IGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
            </tr>
            <tr>
              <td class="r">${F.toFixed(2)}</td>
              <td class="r">${U.toFixed(2)}</td>
              <td class="r">${H.toFixed(2)}</td>
              <td class="r">${_.toFixed(2)}</td>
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
              <td class="r">${F.toFixed(2)}</td>
              <td class="r">${(U/2).toFixed(2)}</td>
              <td class="r">${K.toFixed(2)}</td>
              <td class="r">${(U/2).toFixed(2)}</td>
              <td class="r">${Z.toFixed(2)}</td>
              <td class="r">${_.toFixed(2)}</td>
            </tr>
            `}
          </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${o}</div>
          ${c}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r">${X.toFixed(2)}</td></tr>
          ${Y>0?`<tr><td class="label">Freight Paid</td><td class="r">${Y.toFixed(2)}</td></tr>`:""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r">${F.toFixed(2)}</td></tr>
          ${J?`<tr><td class="label">IGST Total</td><td class="r">${H.toFixed(2)}</td></tr>`:`
                <tr><td class="label">CGST Total</td><td class="r">${K.toFixed(2)}</td></tr>
                <tr><td class="label">SGST Total</td><td class="r">${Z.toFixed(2)}</td></tr>
              `}
          ${W>0?`<tr><td class="label">Tax Amount GST</td><td class="r">${W.toFixed(2)}</td></tr>`:'<tr><td class="label">Tax Amount GST</td><td class="r">0.00</td></tr>'}
          <tr><td class="label">TCS</td><td class="r">0.00</td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong>${nt.toFixed(2)}</strong></td></tr>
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
  </div>
</body>
</html>
    `}getFormat3Template(t,i){let e=i||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!1,headerText:"INVOICE"},l=String(t.invoiceTitle||e.headerText||"INVOICE"),d=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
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
      <div class="invoice-title">${l}</div>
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
        ${t.items.map((r,o)=>`
          <tr>
            <td class="text-center">${o+1}</td>
            <td>${r.name}${r.size?` (${r.size})`:""}${r.sku?` [${r.sku}]`:""}<br><small style="color: #666; font-size: 9px;">HSN: ${r.hsn||"621142"}</small></td>
            <td class="text-center">${r.quantity}</td>
            <td class="text-right">\u20B9${r.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${r.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>

    <div class="totals-section">
      <div class="total-row"><span>Subtotal:</span><span>\u20B9${t.subtotal.toFixed(2)}</span></div>
      <div class="total-row"><span>Shipping:</span><span>\u20B9${t.shipping.toFixed(2)}</span></div>
      ${(t.discount??0)>0?`<div class="total-row"><span>Discount:</span><span>- \u20B9${(t.discount||0).toFixed(2)}</span></div>`:""}
      ${t.tax>0&&e.showTaxBreakdown!==!1?d?`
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
    `}formatDate(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(t)}formatDateShort(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(t)}numberToWords(t){let i=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],e=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return t===0?"Zero":t<20?i[t]:t<100?e[Math.floor(t/10)]+(t%10!==0?" "+i[t%10]:""):t<1e3?i[Math.floor(t/100)]+" Hundred"+(t%100!==0?" "+this.numberToWords(t%100):""):t<1e5?this.numberToWords(Math.floor(t/1e3))+" Thousand"+(t%1e3!==0?" "+this.numberToWords(t%1e3):""):t<1e7?this.numberToWords(Math.floor(t/1e5))+" Lakh"+(t%1e5!==0?" "+this.numberToWords(t%1e5):""):this.numberToWords(Math.floor(t/1e7))+" Crore"+(t%1e7!==0?" "+this.numberToWords(t%1e7):"")}formatInvoiceAgentLine(t){let i=t,e=String(i?.agentName||i?.agencyName||"").trim(),l=String(i?.agentPhone||"").trim();return!e&&!l?"-":e&&l?`${e} \u2014 ${l}`:e||l}amountInWords(t){let i=Math.floor(t),e=Math.round((t-i)*100),l=this.numberToWords(i)+" Rupees";return e>0&&(l+=" and "+this.numberToWords(e)+" Paise"),l+" Only"}static \u0275fac=function(i){return new(i||L)(et(st))};static \u0275prov=tt({token:L,factory:L.\u0275fac,providedIn:"root"})}return L})();export{pt as a};
