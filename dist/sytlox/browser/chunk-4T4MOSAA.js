import{a as b}from"./chunk-JE4SLKSH.js";import{q as f}from"./chunk-DDYHRJMA.js";import{a as $}from"./chunk-P6KQUN7B.js";import{e as x,g as h}from"./chunk-RA2WU32H.js";var y=x($());var N=(()=>{class c{downloadPoSalesInvoice(s){return h(this,null,function*(){let o=this.getTemplate(s),e=document.createElement("div");e.style.position="absolute",e.style.left="-9999px",e.style.width="210mm",e.style.padding="8px",e.style.backgroundColor="white",e.innerHTML=o,document.body.appendChild(e);try{yield new Promise(l=>setTimeout(l,100));let r=yield(0,y.default)(e,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),n=new b("p","mm","a4"),i=n.internal.pageSize.getWidth(),a=r.height*i/r.width,p=r.toDataURL("image/png");n.addImage(p,"PNG",0,0,i,a,"","FAST");let t=`PO-Sales-Order-${s.orderNumber||s.orderId}-${Date.now()}.pdf`;n.save(t)}finally{document.body.removeChild(e)}})}normalizeSize(s){return String(s||"").trim().replace(/\s+/g," ").toUpperCase()}sizeOrderFromItem(s){if(!s?.isSet)return[];if(Array.isArray(s?.sizeQuantities)&&s.sizeQuantities.length){let r=s.sizeQuantities.map(n=>this.normalizeSize(n?.label??n?.size??n?.name)).filter(Boolean);return[...new Set(r)]}let e=(Array.isArray(s?.selectedSetSizes)?s.selectedSetSizes:Array.isArray(s?.sizes)?s.sizes:[]).map(r=>this.normalizeSize(r)).filter(Boolean);return[...new Set(e)]}buildSizeMapForItem(s){let o={};if(!s?.isSet)return o;let e=Number(s?.quantity||0),r=Array.isArray(s?.sizeQuantities)?s.sizeQuantities:[];if(r.length){for(let i of r){let a=this.normalizeSize(i?.label??i?.size??i?.name),p=Number(i?.qty??i?.quantity??0);a&&p>0&&(o[a]=(o[a]||0)+p)}return o}let n=this.sizeOrderFromItem(s);for(let i of n)o[i]=(o[i]||0)+e;return o}getTemplate(s){let o=s.items.map(t=>this.buildSizeMapForItem(t)),e=Array.from(new Set(o.flatMap(t=>Object.keys(t)))),r=[],n=new Set;for(let t of s.items)for(let l of this.sizeOrderFromItem(t))e.includes(l)&&!n.has(l)&&(n.add(l),r.push(l));r.push(...e.filter(t=>!n.has(t)).sort((t,l)=>t.localeCompare(l)));let i=r.length?r:["SIZE"],a=s.items.map((t,l)=>{let g=o[l]||{},d=Object.values(g).reduce((m,u)=>m+Number(u||0),0)||Number(t?.quantity||0),v=d>0?Number(t?.total||0)/d:Number(t?.unitPrice||0);return`
          <tr>
            <td class="c">${l+1}</td>
            <td>${String(t?.sku||"-")}</td>
            <td>${String(t?.color||"-")}</td>
            <td class="c">${String(t?.hsn||"621142")}</td>
            ${i.map(m=>`<td class="c">${g[m]??""}</td>`).join("")}
            <td class="c">${d}</td>
            <td class="r">${v.toFixed(2)}</td>
            <td class="r">${Number(t?.total||0).toFixed(2)}</td>
          </tr>
        `}).join(""),p=s.items.reduce((t,l,g)=>{let d=o[g]||{},v=Object.values(d).reduce((m,u)=>m+Number(u||0),0)||Number(l?.quantity||0);return t+v},0);return`
<div class="po-sales-root">
  <style>
    .po-sales-root, .po-sales-root * { box-sizing: border-box; }
    .po-sales-root { margin: 0; font-family: Arial, sans-serif; font-size: 10px; color: #111; }
    .po-sales-root .sheet { border: 1px solid #111; width: 100%; }
    .po-sales-root .head { display: grid; grid-template-columns: 2fr 1fr; border-bottom: 1px solid #111; min-height: 90px; }
    .po-sales-root .left, .po-sales-root .right { padding: 6px 8px; }
    .po-sales-root .title { text-align: center; border-top: 1px solid #111; border-bottom: 1px solid #111; padding: 6px; font-size: 24px; font-weight: 700; letter-spacing: .8px; }
    .po-sales-root .meta { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .po-sales-root .meta > div { padding: 6px 8px; min-height: 72px; }
    .po-sales-root .meta > div:first-child { border-right: 1px solid #111; }
    .po-sales-root .kv { display: grid; grid-template-columns: 95px 1fr; margin-bottom: 3px; }
    .po-sales-root .party-wrap { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .po-sales-root .party { min-height: 90px; padding: 6px 8px; }
    .po-sales-root .party:first-child { border-right: 1px solid #111; }
    .po-sales-root .party h4 { margin: 0 0 4px; text-align: center; font-size: 11px; border-bottom: 1px solid #111; padding-bottom: 2px; }
    .po-sales-root table { width: 100%; border-collapse: collapse; }
    .po-sales-root th, .po-sales-root td { border: 1px solid #111; padding: 3px; }
    .po-sales-root th { background: #f4f4f4; font-weight: 700; }
    .po-sales-root .c { text-align: center; }
    .po-sales-root .r { text-align: right; }
  </style>
  <div class="sheet">
    <div class="head">
      <div class="left">
        <div style="font-size:20px;font-weight:800;text-transform:uppercase;">${s.storeName||"COMPANY NAME"}</div>
        <div>${s.storeAddress||"-"}</div>
        <div>Contact: ${s.storePhone||"-"} ${s.storeEmail?`, ${s.storeEmail}`:""}</div>
        <div><strong>GSTIN : ${s.storeGstin||"-"}</strong></div>
      </div>
      <div class="right c">
        ${s.storeLogo?`<img src="${s.storeLogo}" alt="logo" style="max-width:140px;max-height:70px;" />`:"<strong>LOGO</strong>"}
      </div>
    </div>

    <div class="title">PO SALES ORDER</div>

    <div class="meta">
      <div>
        <div class="kv"><strong>Invoice No</strong><span>: ${s.orderNumber||s.orderId}</span></div>
        <div class="kv"><strong>Date</strong><span>: ${new Intl.DateTimeFormat("en-IN",{day:"2-digit",month:"short",year:"numeric"}).format(s.date)}</span></div>
        <div class="kv"><strong>E-Way Bill No</strong><span>: -</span></div>
      </div>
      <div>
        <div class="kv"><strong>Transport</strong><span>: ${s.customer.transporterName||"-"}</span></div>
        <div class="kv"><strong>Trans. Gst No</strong><span>: ${s.customer.transporterGstin||"-"}</span></div>
        <div class="kv"><strong>Place of Supply</strong><span>: ${s.customer.billTo?.state||s.customer.state||"-"}</span></div>
        <div class="kv"><strong>Agent</strong><span>: ${s.customer?.agentName||"-"}</span></div>
      </div>
    </div>

    <div class="party-wrap">
      <div class="party">
        <h4>Details Of Receiver (Billed to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${s.customer.billTo?.name||s.customer.name||"-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${s.customer.billTo?.address||s.customer.address||"-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${s.customer.billTo?.city||s.customer.city||"-"}, ${s.customer.billTo?.state||s.customer.state||"-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${s.customer.billTo?.pin||s.customer.pin||"-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${s.customer.billTo?.gstin||s.customer.gstin||"-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${s.customer.billTo?.phone||s.customer.phone||"-"}</span></div>
      </div>
      <div class="party">
        <h4>Details Of Consignee (Shipped to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${s.customer.shipTo?.name||s.customer.name||"-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${s.customer.shipTo?.address||s.customer.address||"-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${s.customer.shipTo?.city||s.customer.city||"-"}, ${s.customer.shipTo?.state||s.customer.state||"-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${s.customer.shipTo?.pin||s.customer.pin||"-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${s.customer.shipTo?.gstin||s.customer.gstin||"-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${s.customer.shipTo?.phone||s.customer.phone||"-"}</span></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c">SR NO</th>
          <th>DESCRIPTION</th>
          <th>COLOR</th>
          <th class="c">HSN CODE</th>
          ${i.map(t=>`<th class="c">${t}</th>`).join("")}
          <th class="c">TOTAL PCS</th>
          <th class="r">RATE</th>
          <th class="r">GROSS AMT</th>
        </tr>
      </thead>
      <tbody>
        ${a}
        <tr>
          <td colspan="${4+i.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${p}</strong></td>
          <td></td>
          <td class="r"><strong>${Number(s.total||0).toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>
  </div>
</div>
    `}static \u0275fac=function(o){return new(o||c)};static \u0275prov=f({token:c,factory:c.\u0275fac,providedIn:"root"})}return c})();export{N as a};
