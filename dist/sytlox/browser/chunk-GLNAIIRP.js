import{b as lt}from"./chunk-G2ANKOCA.js";import{a as Y}from"./chunk-JE4SLKSH.js";import{Ac as at,q as ot,rc as rt,t as it,zc as nt}from"./chunk-3A2QWWQP.js";import{a as xt}from"./chunk-P6KQUN7B.js";import{a as V,b as Q,e as ut,g as E}from"./chunk-RA2WU32H.js";var X=ut(xt());var Tt=(()=>{class P{firestore;constructor(t){this.firestore=t}buildKeepTogetherRanges(t,o){let e=[".notes",".totals",".summary",".bank-row",".amount-words",".gst-summary",".terms"],n=o.height/Math.max(1,t.scrollHeight),c=[];for(let r of e)t.querySelectorAll(r).forEach(m=>{let d=m,g=Math.max(0,Math.floor(d.offsetTop*n)),h=Math.max(g+1,Math.ceil((d.offsetTop+d.offsetHeight)*n));c.push({start:g,end:h})});return c.sort((r,i)=>r.start-i.start)}findLowInkCutRow(t,o,e,n){let c=Math.max(200,Math.floor(e*.72));if(e<=c)return e;let r=Math.min(260,Math.floor(e*.2)),i=Math.max(c,e-r),m=Math.min(t.height-o,e+r);if(m<=i+4)return e;let d=t.getContext("2d",{willReadFrequently:!0});if(!d)return e;let g=d.getImageData(0,o+i,t.width,m-i),{data:h,width:p,height:f}=g,$=e,S=Number.MAX_SAFE_INTEGER,O=4,k=2;for(let b=0;b<f;b+=k){let T=0,j=b*p*4;for(let z=0;z<p;z+=O){let F=j+z*4,W=h[F],R=h[F+1],H=h[F+2];h[F+3]>20&&(W<245||R<245||H<245)&&T++}T<S&&(S=T,$=i+b)}let I=Math.max(c,Math.min($,e+r)),L=o+I;for(let b of n)if(L>b.start&&L<b.end){let T=b.start-o-4;T>=c&&(I=T);break}return I}addCanvasAsPaginatedA4(t,o,e=[]){let n=t.internal.pageSize.getWidth(),c=t.internal.pageSize.getHeight(),r=document.createElement("canvas"),i=r.getContext("2d");if(!i)throw new Error("Could not create canvas context");let m=Math.floor(o.width*c/n);r.width=o.width;let d=0,g=0;for(;d<o.height;){let h=o.height-d,p=Math.min(m,h),f=h>m?this.findLowInkCutRow(o,d,p,e):p;r.height=f,i.clearRect(0,0,r.width,f),i.drawImage(o,0,d,o.width,f,0,0,o.width,f);let $=r.toDataURL("image/png"),S=f*n/o.width;g>0&&t.addPage(),t.addImage($,"PNG",0,0,n,S,"","FAST"),d+=f,g++}}html2canvasInvoiceElement(t){return E(this,null,function*(){let e=t.scrollWidth,n=t.scrollHeight,c=Math.floor(16e3/2),r={scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff",width:e,windowWidth:e};if(n<=c)return(0,X.default)(t,Q(V({},r),{height:n,windowHeight:n}));let i=[];for(let p=0;p<n;p+=c){let f=Math.min(c,n-p),$=yield(0,X.default)(t,Q(V({},r),{height:f,windowHeight:f,x:0,y:p}));i.push($)}let m=i.reduce((p,f)=>p+f.height,0),d=document.createElement("canvas");d.width=Math.max(...i.map(p=>p.width)),d.height=m;let g=d.getContext("2d");if(!g)throw new Error("Could not create canvas context");let h=0;for(let p of i)g.fillStyle="#ffffff",g.fillRect(0,h,d.width,p.height),g.drawImage(p,0,h),h+=p.height;return d})}loadInvoiceSettings(t,o){return E(this,null,function*(){if(!this.firestore||!t)return null;try{let e=nt(this.firestore,`stores/${t}/settings/invoices`),n=yield at(e);if(n.exists())return n.data()[o]||null}catch(e){console.error("Error loading invoice settings:",e)}return null})}downloadInvoice(t,o,e,n){return E(this,null,function*(){let c=e?yield this.loadInvoiceSettings(e,o):null,r=this.getInvoiceTemplate(t,o,c,n),i=document.createElement("div");i.style.position="absolute",i.style.left="-9999px",i.style.width="210mm",i.style.padding="20px",i.style.backgroundColor="white",i.innerHTML=r,document.body.appendChild(i);try{yield new Promise(p=>setTimeout(p,100));let m=yield this.html2canvasInvoiceElement(i),d=new Y("p","mm","a4"),g=this.buildKeepTogetherRanges(i,m);this.addCanvasAsPaginatedA4(d,m,g);let h=`Invoice-${t.orderNumber||t.orderId}-${new Date().getTime()}.pdf`;d.save(h),document.body.removeChild(i)}catch(m){console.error("Error generating PDF:",m),this.printInvoice(t,o,e,n),document.body.removeChild(i)}})}generateInvoiceBlob(t,o,e,n){return E(this,null,function*(){let c=e?yield this.loadInvoiceSettings(e,o):null,r=this.getInvoiceTemplate(t,o,c,n),i=document.createElement("div");i.style.position="absolute",i.style.left="-9999px",i.style.width="210mm",i.style.padding="20px",i.style.backgroundColor="white",i.innerHTML=r,document.body.appendChild(i);try{yield new Promise(p=>setTimeout(p,100));let m=yield this.html2canvasInvoiceElement(i),d=new Y("p","mm","a4"),g=this.buildKeepTogetherRanges(i,m);this.addCanvasAsPaginatedA4(d,m,g);let h=d.output("blob");return document.body.removeChild(i),h}catch(m){throw console.error("Error generating PDF blob:",m),document.body.removeChild(i),m}})}printInvoice(t,o,e,n){return E(this,null,function*(){let c=e?yield this.loadInvoiceSettings(e,o):null,r=this.getInvoiceTemplate(t,o,c,n),i=window.open("","_blank");if(!i){alert("Please allow popups to print invoice");return}i.document.write(r),i.document.close(),i.onload=()=>{setTimeout(()=>{i.print()},250)}})}getInvoiceTemplate(t,o,e,n){if(this.isManufacturerStoreType(n))return this.getManufacturerTemplate(t,e);switch(o){case"format1":return this.getFormat1Template(t,e);case"format3":return this.getFormat3Template(t,e);default:return this.getFormat1Template(t,e)}}getFormat1Template(t,o){let e=o||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},n=String(t.invoiceTitle||e.headerText||"INVOICE"),c=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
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
      <h3>${n}</h3>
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
        ${t.tax>0&&e.showTaxBreakdown!==!1?c?`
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
    `}isManufacturerStoreType(t){let o=String(t||"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();return o.includes("manufacturer")||o.includes("manufacture")||o.includes("manufacturing")}getManufacturerTemplate(t,o){let e=o||{},n=String(e?.topHeading||"*SHREE GANESHAY NAMAH*"),c=String(t.invoiceTitle||"TAX INVOICE"),r=c.trim().toUpperCase()==="POS SALES INVOICE"?"PO SALES ORDER":c,i=String(e?.termsHeading||"TERMS & CONDITIONS"),d=String(e?.termsText||`1. Interest @ 18% p.a will be charged if payment not made within due date.
2. Goods once sold will not be taken back.
3. Subject to local jurisdiction.`).split(`
`).map(s=>s.trim()).filter(Boolean).map(s=>`${s}<br>`).join(""),g=s=>String(s||"").trim().replace(/\s+/g," ").toUpperCase(),h=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"),p=s=>{if(!s?.isSet)return[];let a=g;if(Array.isArray(s?.sizeQuantities)&&s.sizeQuantities.length){let v=s.sizeQuantities.map(u=>a(u?.label??u?.size??u?.name)).filter(u=>!!u);return[...new Set(v)]}let l=Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[];if(l.length){let v=l.map(u=>a(u)).filter(u=>!!u);return[...new Set(v)]}return[]},f=(s,a)=>{let l=String(s||"").split(/[,/|\s]+/g).map(u=>g(u)).filter(Boolean),v=[];for(let u of l){let y=u.match(/^([A-Z0-9]+)-([A-Z0-9]+)$/);if(y&&a&&a.length){let N=y[1],C=y[2],x=a.indexOf(N),w=a.indexOf(C);if(x!==-1&&w!==-1){let M=Math.min(x,w),q=Math.max(x,w);for(let D=M;D<=q;D++)v.push(a[D]);continue}}v.push(u)}return Array.from(new Set(v))},$=s=>{let a=Number(s?.quantity||0),l={};if(!s?.isSet)return l;let v=Array.isArray(s?.sizeQuantities)?s.sizeQuantities:[];if(v.length>0){for(let x of v){let w=g(x?.label??x?.size??x?.name),M=Number(x?.qty??x?.quantity??0);!w||M<=0||(l[w]=(l[w]||0)+M)}if(Object.keys(l).length>0)return l}let y=(Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[]).map(x=>g(x)).filter(Boolean);if(y.length>0){for(let x of y)l[x]=(l[x]||0)+a;return l}let N=p(s),C=f(String(s?.size||""),N.length?N:null);for(let x of C)l[x]=a;return l},S=t.items.map(s=>$(s)),O=Array.from(new Set(S.flatMap(s=>Object.keys(s)))),k=[],I=new Set;for(let s of t.items)for(let a of p(s))O.includes(a)&&!I.has(a)&&(I.add(a),k.push(a));let L=O.filter(s=>!I.has(s)).sort((s,a)=>s.localeCompare(a));k.push(...L);let b=k.length>0?k:["SIZE"],T=t.items.map((s,a)=>{let l=S[a]||{},v=Object.values(l).reduce((u,y)=>u+Number(y||0),0);return v>0?v:Number(s?.quantity||0)}),j=T.reduce((s,a)=>s+Number(a||0),0),z=t.pricingMode||"inclusive",F=s=>{let a=Number(s?.taxRate);if(a>0)return a;let l=Number(s?.pieceCount)||1,v=Number(s?.unitPrice||0);return lt(v,l)*100},W=s=>{let a=Number(s.total||0),l=F(s);return l<=0||z==="exclusive"?a:a/(1+l/100)},R=t.items.map(s=>W(s)),H=t.items.map((s,a)=>{let l=Number(s.quantity||0),v=Number(s.unitPrice||0),u=F(s),y=u>0?1+u/100:1,N=R[a],C=S[a]||{},x=T[a]||l,w=x>0?x:s?.isSet&&Number(s?.pieceCount)>1&&l>0?l*Number(s.pieceCount):l>0?l:0,M=w>0&&N?N/w:z==="exclusive"?v:v/y,q=b.map(st=>`<td class="c">${C[st]!=null?C[st]:""}</td>`).join(""),gt=String(s.sku||"").trim()||"-",ht=String(s.color||"").trim();return`
          <tr>
            <td class="c">${a+1}</td>
            <td>${h(gt)}</td>
            <td>${h(ht)}</td>
            <td class="c">${s.hsn||"621142"}</td>
            ${q}
            <td class="c">${x}</td>
            <td class="r">${M.toFixed(2)}</td>
            <td class="r">${N.toFixed(2)}</td>
        </tr>
        `}).join(""),K=Number(t.subtotal||0),ct=Number(t.discount||0),Z=Number(t.shipping||0),_=Number(t.cgst||0),J=Number(t.sgst||0),B=Number(t.igst||0),G=Number(t.tax||0),dt=Number(t.total||0),A=t.items.length>0?R.reduce((s,a)=>s+a,0):K,pt=A,tt=A+G,U=A>0?G/A*100:0,mt=!!t.storeState&&!!t.customer.state&&String(t.storeState).toLowerCase()===String(t.customer.state).toLowerCase(),et=B>0||!mt;return`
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
    <div class="top-title">${n}</div>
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
        ${H||`<tr>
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
          <td class="c"><strong>${j}</strong></td>
          <td></td>
          <td class="r"><strong>${pt.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words : ${this.amountInWords(A)}</div>
        <div class="pad">
          <table class="gst-summary">
            ${et?`
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>IGST (%)</th>
              <th>IGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
          </tr>
          <tr>
              <td class="r">${A.toFixed(2)}</td>
              <td class="r">${U.toFixed(2)}</td>
              <td class="r">${B.toFixed(2)}</td>
              <td class="r">${tt.toFixed(2)}</td>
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
              <td class="r">${A.toFixed(2)}</td>
              <td class="r">${(U/2).toFixed(2)}</td>
              <td class="r">${_.toFixed(2)}</td>
              <td class="r">${(U/2).toFixed(2)}</td>
              <td class="r">${J.toFixed(2)}</td>
              <td class="r">${tt.toFixed(2)}</td>
          </tr>
            `}
      </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${i}</div>
          ${d}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r">${ct.toFixed(2)}</td></tr>
          ${Z>0?`<tr><td class="label">Freight Paid</td><td class="r">${Z.toFixed(2)}</td></tr>`:""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r">${A.toFixed(2)}</td></tr>
          ${et?`<tr><td class="label">IGST Total</td><td class="r">${B.toFixed(2)}</td></tr>`:`
                <tr><td class="label">CGST Total</td><td class="r">${_.toFixed(2)}</td></tr>
                <tr><td class="label">SGST Total</td><td class="r">${J.toFixed(2)}</td></tr>
              `}
          ${G>0?`<tr><td class="label">Tax Amount GST</td><td class="r">${G.toFixed(2)}</td></tr>`:'<tr><td class="label">Tax Amount GST</td><td class="r">0.00</td></tr>'}
          <tr><td class="label">TCS</td><td class="r">0.00</td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong>${dt.toFixed(2)}</strong></td></tr>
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
    `}getFormat3Template(t,o){let e=o||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!1,headerText:"INVOICE"},n=String(t.invoiceTitle||e.headerText||"INVOICE"),c=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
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
      <div class="invoice-title">${n}</div>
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
        ${t.items.map((r,i)=>`
          <tr>
            <td class="text-center">${i+1}</td>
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
      ${t.tax>0&&e.showTaxBreakdown!==!1?c?`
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
    `}formatDate(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(t)}formatDateShort(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(t)}numberToWords(t){let o=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],e=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return t===0?"Zero":t<20?o[t]:t<100?e[Math.floor(t/10)]+(t%10!==0?" "+o[t%10]:""):t<1e3?o[Math.floor(t/100)]+" Hundred"+(t%100!==0?" "+this.numberToWords(t%100):""):t<1e5?this.numberToWords(Math.floor(t/1e3))+" Thousand"+(t%1e3!==0?" "+this.numberToWords(t%1e3):""):t<1e7?this.numberToWords(Math.floor(t/1e5))+" Lakh"+(t%1e5!==0?" "+this.numberToWords(t%1e5):""):this.numberToWords(Math.floor(t/1e7))+" Crore"+(t%1e7!==0?" "+this.numberToWords(t%1e7):"")}formatInvoiceAgentLine(t){let o=t,e=String(o?.agentName||o?.agencyName||"").trim(),n=String(o?.agentPhone||"").trim();return!e&&!n?"-":e&&n?`${e} \u2014 ${n}`:e||n}amountInWords(t){let o=Math.floor(t),e=Math.round((t-o)*100),n=this.numberToWords(o)+" Rupees";return e>0&&(n+=" and "+this.numberToWords(e)+" Paise"),n+" Only"}static \u0275fac=function(o){return new(o||P)(it(rt))};static \u0275prov=ot({token:P,factory:P.\u0275fac,providedIn:"root"})}return P})();export{Tt as a};
