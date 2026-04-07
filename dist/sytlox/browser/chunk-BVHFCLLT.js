import{b as et}from"./chunk-G2ANKOCA.js";import{a as G}from"./chunk-JE4SLKSH.js";import{p as Z,pc as J,s as K,wc as _,xc as tt}from"./chunk-B2BW6W6M.js";import{a as ht}from"./chunk-P6KQUN7B.js";import{e as mt,g as I}from"./chunk-RA2WU32H.js";var D=mt(ht());var yt=(()=>{class N{firestore;constructor(t){this.firestore=t}loadInvoiceSettings(t,o){return I(this,null,function*(){if(!this.firestore||!t)return null;try{let s=_(this.firestore,`stores/${t}/settings/invoices`),a=yield tt(s);if(a.exists())return a.data()[o]||null}catch(s){console.error("Error loading invoice settings:",s)}return null})}downloadInvoice(t,o,s,a){return I(this,null,function*(){let g=s?yield this.loadInvoiceSettings(s,o):null,l=this.getInvoiceTemplate(t,o,g,a),r=document.createElement("div");r.style.position="absolute",r.style.left="-9999px",r.style.width="210mm",r.style.padding="20px",r.style.backgroundColor="white",r.innerHTML=l,document.body.appendChild(r);try{yield new Promise(F=>setTimeout(F,100));let m=yield(0,D.default)(r,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),v=new G("p","mm","a4"),h=v.internal.pageSize.getWidth(),$=m.height*h/m.width,T=m.toDataURL("image/png");v.addImage(T,"PNG",0,0,h,$,"","FAST");let A=`Invoice-${t.orderNumber||t.orderId}-${new Date().getTime()}.pdf`;v.save(A),document.body.removeChild(r)}catch(m){console.error("Error generating PDF:",m),this.printInvoice(t,o,s,a),document.body.removeChild(r)}})}generateInvoiceBlob(t,o,s,a){return I(this,null,function*(){let g=s?yield this.loadInvoiceSettings(s,o):null,l=this.getInvoiceTemplate(t,o,g,a),r=document.createElement("div");r.style.position="absolute",r.style.left="-9999px",r.style.width="210mm",r.style.padding="20px",r.style.backgroundColor="white",r.innerHTML=l,document.body.appendChild(r);try{yield new Promise(F=>setTimeout(F,100));let m=yield(0,D.default)(r,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),v=new G("p","mm","a4"),h=v.internal.pageSize.getWidth(),$=m.height*h/m.width,T=m.toDataURL("image/png");v.addImage(T,"PNG",0,0,h,$,"","FAST");let A=v.output("blob");return document.body.removeChild(r),A}catch(m){throw console.error("Error generating PDF blob:",m),document.body.removeChild(r),m}})}printInvoice(t,o,s,a){return I(this,null,function*(){let g=s?yield this.loadInvoiceSettings(s,o):null,l=this.getInvoiceTemplate(t,o,g,a),r=window.open("","_blank");if(!r){alert("Please allow popups to print invoice");return}r.document.write(l),r.document.close(),r.onload=()=>{setTimeout(()=>{r.print()},250)}})}getInvoiceTemplate(t,o,s,a){if(this.isManufacturerStoreType(a))return this.getManufacturerTemplate(t,s);switch(o){case"format1":return this.getFormat1Template(t,s);case"format3":return this.getFormat3Template(t,s);default:return this.getFormat1Template(t,s)}}getFormat1Template(t,o){let s=o||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},a=String(t.invoiceTitle||s.headerText||"INVOICE"),g=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${s.fontFamily}; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .preview-header { background-color: ${s.headerColor}; color: #ffffff; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
    .preview-header img { max-width: 150px; max-height: 60px; margin-bottom: 10px; }
    .preview-header h3 { margin: 0; font-size: 24px; }
    .preview-header .store-name { font-size: 14px; margin-top: 5px; }
    .preview-header .invoice-meta { margin-top: 15px; padding-top: 15px; border-top: 1px solid rgba(255,255,255,0.3); }
    .preview-header .invoice-meta p { margin: 3px 0; }
    .preview-body { padding: 20px; background: #fff; }
    .billing-row { display: flex; justify-content: space-between; margin-bottom: 20px; gap: 20px; }
    .billing-box { flex: 1; }
    .section-title { font-size: 14px; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-weight: bold; color: ${s.headerColor}; }
    .billing-box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: ${s.accentColor}; color: #fff; padding: 10px; text-align: left; font-size: 10px; }
    th.text-right { text-align: right; }
    td { padding: 10px; border-bottom: 1px solid #ddd; vertical-align: top; }
    td.text-right { text-align: right; }
    .summary-row { display: flex; justify-content: space-between; padding: 8px 0; }
    .summary-total { display: flex; justify-content: space-between; padding: 8px 0; border-top: 2px solid ${s.accentColor}; font-weight: bold; font-size: 16px; margin-top: 10px; color: ${s.accentColor}; }
    .footer-invoice { margin-top: 30px; text-align: center; color: #666; font-size: 10px; }
    .footer-invoice p { margin: 5px 0; }
    .footer-invoice .disclaimer { font-size: 9px; margin-top: 10px; color: #999; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="preview-header">
      ${s.showLogo&&t.storeLogo?`<img src="${t.storeLogo}" alt="Logo" />`:""}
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
        ${s.showStoreAddress!==!1?`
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
        ${t.items.map(l=>`
          <tr>
            <td>${l.name}</td>
            <td>${l.sku||"-"}</td>
            <td>${l.size||"-"}</td>
            <td class="text-right">${l.quantity}</td>
            <td class="text-right">\u20B9${l.unitPrice.toFixed(2)}</td>
            <td class="text-right">\u20B9${l.total.toFixed(2)}</td>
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
        ${t.tax>0&&s.showTaxBreakdown!==!1?g?`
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
        <p>${s.footerText}</p>
        <p><strong>Amount in Words:</strong> ${this.amountInWords(t.total)}</p>
        <p class="disclaimer">This is a computer generated invoice and does not require a physical signature.</p>
      </div>
    </div>
  </div>
</body>
</html>
    `}isManufacturerStoreType(t){let o=String(t||"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();return o.includes("manufacturer")||o.includes("manufacture")||o.includes("manufacturing")}getManufacturerTemplate(t,o){let s=o||{},a=String(s?.topHeading||"*SHREE GANESHAY NAMAH*"),g=String(t.invoiceTitle||"TAX INVOICE"),l=g.trim().toUpperCase()==="POS SALES INVOICE"?"PO SALES ORDER":g,r=String(s?.termsHeading||"TERMS & CONDITIONS"),v=String(s?.termsText||`1. Interest @ 18% p.a will be charged if payment not made within due date.
2. Goods once sold will not be taken back.
3. Subject to local jurisdiction.`).split(`
`).map(e=>e.trim()).filter(Boolean).map(e=>`${e}<br>`).join(""),h=e=>String(e||"").trim().replace(/\s+/g," ").toUpperCase(),$=e=>String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"),T=e=>{if(!e?.isSet)return[];let i=h;if(Array.isArray(e?.sizeQuantities)&&e.sizeQuantities.length){let p=e.sizeQuantities.map(c=>i(c?.label??c?.size??c?.name)).filter(c=>!!c);return[...new Set(p)]}let n=Array.isArray(e?.selectedSetSizes)?e.selectedSetSizes:Array.isArray(e?.sizes)?e.sizes:[];if(n.length){let p=n.map(c=>i(c)).filter(c=>!!c);return[...new Set(p)]}return[]},A=(e,i)=>{let n=String(e||"").split(/[,/|\s]+/g).map(c=>h(c)).filter(Boolean),p=[];for(let c of n){let u=c.match(/^([A-Z0-9]+)-([A-Z0-9]+)$/);if(u&&i&&i.length){let y=u[1],w=u[2],d=i.indexOf(y),x=i.indexOf(w);if(d!==-1&&x!==-1){let S=Math.min(d,x),L=Math.max(d,x);for(let b=S;b<=L;b++)p.push(i[b]);continue}}p.push(c)}return Array.from(new Set(p))},F=e=>{let i=Number(e?.quantity||0),n={};if(!e?.isSet)return n;let p=Array.isArray(e?.sizeQuantities)?e.sizeQuantities:[];if(p.length>0){for(let d of p){let x=h(d?.label??d?.size??d?.name),S=Number(d?.qty??d?.quantity??0);!x||S<=0||(n[x]=(n[x]||0)+S)}if(Object.keys(n).length>0)return n}let u=(Array.isArray(e?.selectedSetSizes)?e.selectedSetSizes:Array.isArray(e?.sizes)?e.sizes:[]).map(d=>h(d)).filter(Boolean);if(u.length>0){for(let d of u)n[d]=(n[d]||0)+i;return n}let y=T(e),w=A(String(e?.size||""),y.length?y:null);for(let d of w)n[d]=i;return n},E=t.items.map(e=>F(e)),R=Array.from(new Set(E.flatMap(e=>Object.keys(e)))),C=[],O=new Set;for(let e of t.items)for(let i of T(e))R.includes(i)&&!O.has(i)&&(O.add(i),C.push(i));let st=R.filter(e=>!O.has(e)).sort((e,i)=>e.localeCompare(i));C.push(...st);let z=C.length>0?C:["SIZE"],j=t.items.map((e,i)=>{let n=E[i]||{},p=Object.values(n).reduce((c,u)=>c+Number(u||0),0);return p>0?p:Number(e?.quantity||0)}),ot=j.reduce((e,i)=>e+Number(i||0),0),W=t.pricingMode||"inclusive",B=e=>{let i=Number(e?.taxRate);if(i>0)return i;let n=Number(e?.pieceCount)||1,p=Number(e?.unitPrice||0);return et(p,n)*100},it=e=>{let i=Number(e.total||0),n=B(e);return n<=0||W==="exclusive"?i:i/(1+n/100)},U=t.items.map(e=>it(e)),rt=t.items.map((e,i)=>{let n=Number(e.quantity||0),p=Number(e.unitPrice||0),c=B(e),u=c>0?1+c/100:1,y=U[i],w=E[i]||{},d=j[i]||n,x=d>0?d:e?.isSet&&Number(e?.pieceCount)>1&&n>0?n*Number(e.pieceCount):n>0?n:0,S=x>0&&y?y/x:W==="exclusive"?p:p/u,L=z.map(X=>`<td class="c">${w[X]!=null?w[X]:""}</td>`).join(""),b=[];String(e.name||"").trim()&&b.push(String(e.name).trim()),!e?.isSet&&String(e.size||"").trim()&&b.push(`(${String(e.size).trim()})`),String(e.sku||"").trim()&&b.push(`\xB7 ${String(e.sku).trim()}`);let pt=b.length?b.join(" "):"\u2014",gt=String(e.color||"").trim();return`
          <tr>
            <td class="c">${i+1}</td>
            <td>${$(pt)}</td>
            <td>${$(gt)}</td>
            <td class="c">${e.hsn||"621142"}</td>
            ${L}
            <td class="c">${d}</td>
            <td class="r">${S.toFixed(2)}</td>
            <td class="r">${y.toFixed(2)}</td>
        </tr>
        `}).join(""),nt=Number(t.subtotal||0),at=Number(t.discount||0),H=Number(t.shipping||0),q=Number(t.cgst||0),V=Number(t.sgst||0),P=Number(t.igst||0),k=Number(t.tax||0),lt=Number(t.total||0),f=t.items.length>0?U.reduce((e,i)=>e+i,0):nt,ct=f,Q=f+k,M=f>0?k/f*100:0,dt=!!t.storeState&&!!t.customer.state&&String(t.storeState).toLowerCase()===String(t.customer.state).toLowerCase(),Y=P>0||!dt;return`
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

    <div class="inv-title">${l}</div>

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
          ${z.map(e=>`<th class="c" style="width:26px;">${e}</th>`).join("")}
          <th class="c" style="width:54px;">TOTAL PCS</th>
          <th class="r" style="width:72px;">RATE</th>
          <th class="r" style="width:92px;">GROSS<br>AMT</th>
        </tr>
      </thead>
      <tbody>
        ${rt||`<tr>
            <td class="c">1</td>
            <td>-</td>
            <td>-</td>
            <td class="c">-</td>
            ${z.map(()=>'<td class="c"></td>').join("")}
            <td class="c">0</td>
            <td class="r">0.00</td>
            <td class="r">0.00</td>
          </tr>`}
        ${Array.from({length:Math.max(0,7-t.items.length)}).map(()=>`
          <tr class="fill">
            ${Array.from({length:7+z.length}).map(()=>"<td></td>").join("")}
          </tr>
        `).join("")}
        <tr>
          <td colspan="${4+z.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${ot}</strong></td>
          <td></td>
          <td class="r"><strong>${ct.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words : ${this.amountInWords(f)}</div>
        <div class="pad">
          <table class="gst-summary">
            ${Y?`
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>IGST (%)</th>
              <th>IGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
          </tr>
          <tr>
              <td class="r">${f.toFixed(2)}</td>
              <td class="r">${M.toFixed(2)}</td>
              <td class="r">${P.toFixed(2)}</td>
              <td class="r">${Q.toFixed(2)}</td>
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
              <td class="r">${f.toFixed(2)}</td>
              <td class="r">${(M/2).toFixed(2)}</td>
              <td class="r">${q.toFixed(2)}</td>
              <td class="r">${(M/2).toFixed(2)}</td>
              <td class="r">${V.toFixed(2)}</td>
              <td class="r">${Q.toFixed(2)}</td>
          </tr>
            `}
      </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${r}</div>
          ${v}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r">${at.toFixed(2)}</td></tr>
          ${H>0?`<tr><td class="label">Freight Paid</td><td class="r">${H.toFixed(2)}</td></tr>`:""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r">${f.toFixed(2)}</td></tr>
          ${Y?`<tr><td class="label">IGST Total</td><td class="r">${P.toFixed(2)}</td></tr>`:`
                <tr><td class="label">CGST Total</td><td class="r">${q.toFixed(2)}</td></tr>
                <tr><td class="label">SGST Total</td><td class="r">${V.toFixed(2)}</td></tr>
              `}
          ${k>0?`<tr><td class="label">Tax Amount GST</td><td class="r">${k.toFixed(2)}</td></tr>`:'<tr><td class="label">Tax Amount GST</td><td class="r">0.00</td></tr>'}
          <tr><td class="label">TCS</td><td class="r">0.00</td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong>${lt.toFixed(2)}</strong></td></tr>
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
    `}getFormat3Template(t,o){let s=o||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!1,headerText:"INVOICE"},a=String(t.invoiceTitle||s.headerText||"INVOICE"),g=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${s.fontFamily}; padding: 12px; font-size: 11px; background: white; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 15px; }
    .header-section .logo-wrap { margin-bottom: 10px; }
    .header-section .logo-wrap img { max-width: 80px; max-height: 80px; border-radius: 50%; }
    .header-section .company-name { font-size: 20px; font-weight: bold; color: ${s.headerColor}; margin-bottom: 5px; }
    .header-section .company-details { font-size: 10px; color: #333; line-height: 1.5; margin-bottom: 10px; }
    .header-section .invoice-title { font-size: 18px; font-weight: bold; color: ${s.headerColor}; margin: 10px 0; text-decoration: underline; text-decoration-color: ${s.headerColor}; }
    .header-section .invoice-info { display: flex; justify-content: space-between; font-size: 10px; margin-top: 8px; }
    .bill-to-section { margin-bottom: 15px; }
    .bill-to-title { font-size: 12px; font-weight: bold; color: ${s.accentColor}; margin-bottom: 5px; }
    .bill-to-details { font-size: 10px; color: #333; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
    table th { background: ${s.accentColor}; color: white; padding: 8px 5px; font-weight: bold; border: 1px solid #ddd; }
    table td { padding: 6px 5px; border: 1px solid #ddd; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 15px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 11px; color: ${s.headerColor}; }
    .total-row.final { padding: 8px 0; border-top: 2px solid ${s.accentColor}; font-weight: bold; font-size: 14px; margin-top: 8px; color: ${s.accentColor}; }
    .tax-summary { margin-top: 10px; }
    .tax-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; color: ${s.headerColor}; }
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
      ${s.showLogo&&t.storeLogo?`<div class="logo-wrap"><img src="${t.storeLogo}" alt="Logo" /></div>`:""}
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
        ${t.items.map((l,r)=>`
          <tr>
            <td class="text-center">${r+1}</td>
            <td>${l.name}${l.size?` (${l.size})`:""}${l.sku?` [${l.sku}]`:""}<br><small style="color: #666; font-size: 9px;">HSN: ${l.hsn||"621142"}</small></td>
            <td class="text-center">${l.quantity}</td>
            <td class="text-right">\u20B9${l.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${l.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    
    <div class="totals-section">
      <div class="total-row"><span>Subtotal:</span><span>\u20B9${t.subtotal.toFixed(2)}</span></div>
      <div class="total-row"><span>Shipping:</span><span>\u20B9${t.shipping.toFixed(2)}</span></div>
      ${(t.discount??0)>0?`<div class="total-row"><span>Discount:</span><span>- \u20B9${(t.discount||0).toFixed(2)}</span></div>`:""}
      ${t.tax>0&&s.showTaxBreakdown!==!1?g?`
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
      <p>${s.footerText}</p>
      <p style="margin-top: 8px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `}formatDate(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(t)}formatDateShort(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(t)}numberToWords(t){let o=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],s=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return t===0?"Zero":t<20?o[t]:t<100?s[Math.floor(t/10)]+(t%10!==0?" "+o[t%10]:""):t<1e3?o[Math.floor(t/100)]+" Hundred"+(t%100!==0?" "+this.numberToWords(t%100):""):t<1e5?this.numberToWords(Math.floor(t/1e3))+" Thousand"+(t%1e3!==0?" "+this.numberToWords(t%1e3):""):t<1e7?this.numberToWords(Math.floor(t/1e5))+" Lakh"+(t%1e5!==0?" "+this.numberToWords(t%1e5):""):this.numberToWords(Math.floor(t/1e7))+" Crore"+(t%1e7!==0?" "+this.numberToWords(t%1e7):"")}formatInvoiceAgentLine(t){let o=t,s=String(o?.agentName||o?.agencyName||"").trim(),a=String(o?.agentPhone||"").trim();return!s&&!a?"-":s&&a?`${s} \u2014 ${a}`:s||a}amountInWords(t){let o=Math.floor(t),s=Math.round((t-o)*100),a=this.numberToWords(o)+" Rupees";return s>0&&(a+=" and "+this.numberToWords(s)+" Paise"),a+" Only"}static \u0275fac=function(o){return new(o||N)(K(J))};static \u0275prov=Z({token:N,factory:N.\u0275fac,providedIn:"root"})}return N})();export{yt as a};
