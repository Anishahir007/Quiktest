import{a as x}from"./chunk-JE4SLKSH.js";import{a as T}from"./chunk-P6KQUN7B.js";import{$b as $,Tb as v,_b as y,j as f,l as u}from"./chunk-K4DNCD6U.js";import{e as w,g as c}from"./chunk-RA2WU32H.js";var b=w(T());var z=(()=>{class d{firestore;constructor(t){this.firestore=t}loadInvoiceSettings(t,i){return c(this,null,function*(){if(!this.firestore||!t)return null;try{let e=y(this.firestore,`stores/${t}/settings/invoices`),s=yield $(e);if(s.exists())return s.data()[i]||null}catch(e){console.error("Error loading invoice settings:",e)}return null})}downloadInvoice(t,i,e){return c(this,null,function*(){let s=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,s),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=r,document.body.appendChild(o);try{yield new Promise(m=>setTimeout(m,100));let n=yield(0,b.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),a=new x("p","mm","a4"),l=a.internal.pageSize.getWidth(),p=n.height*l/n.width,g=n.toDataURL("image/png");a.addImage(g,"PNG",0,0,l,p,"","FAST");let h=`Invoice-${t.orderNumber||t.orderId}-${new Date().getTime()}.pdf`;a.save(h),document.body.removeChild(o)}catch(n){console.error("Error generating PDF:",n),this.printInvoice(t,i),document.body.removeChild(o)}})}generateInvoiceBlob(t,i,e){return c(this,null,function*(){let s=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,s),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=r,document.body.appendChild(o);try{yield new Promise(m=>setTimeout(m,100));let n=yield(0,b.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),a=new x("p","mm","a4"),l=a.internal.pageSize.getWidth(),p=n.height*l/n.width,g=n.toDataURL("image/png");a.addImage(g,"PNG",0,0,l,p,"","FAST");let h=a.output("blob");return document.body.removeChild(o),h}catch(n){throw console.error("Error generating PDF blob:",n),document.body.removeChild(o),n}})}printInvoice(t,i,e){return c(this,null,function*(){let s=e?yield this.loadInvoiceSettings(e,i):null,r=this.getInvoiceTemplate(t,i,s),o=window.open("","_blank");if(!o){alert("Please allow popups to print invoice");return}o.document.write(r),o.document.close(),o.onload=()=>{setTimeout(()=>{o.print()},250)}})}getInvoiceTemplate(t,i,e){switch(i){case"format1":return this.getFormat1Template(t,e);case"format3":return this.getFormat3Template(t,e);default:return this.getFormat1Template(t,e)}}getFormat1Template(t,i){let e=i||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},s=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${e.fontFamily}; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 20px; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .header-section { border-bottom: 2px solid ${e.headerColor}; padding-bottom: 15px; margin-bottom: 15px; }
    .company-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
    .company-info { flex: 1; }
    .company-name { font-size: 20px; font-weight: bold; color: ${e.headerColor}; margin-bottom: 5px; }
    .company-details { font-size: 10px; color: #333; line-height: 1.4; }
    .invoice-title { text-align: center; font-size: 18px; font-weight: bold; color: ${e.headerColor}; margin: 10px 0; }
    .invoice-meta { display: flex; justify-content: space-between; margin-bottom: 15px; padding: 10px; background: #f9f9f9; }
    .billing-section { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
    .billing-box { padding: 10px; border: 1px solid #eee; border-radius: 4px; }
    .section-title { font-weight: bold; color: ${e.headerColor}; margin-bottom: 5px; border-bottom: 1px solid #eee; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: ${e.accentColor}; color: white; padding: 8px; text-align: left; font-size: 10px; }
    td { padding: 8px; border-bottom: 1px solid #eee; vertical-align: top; }
    .totals-section { display: flex; justify-content: flex-end; }
    .totals-table { width: 250px; }
    .totals-table td { padding: 5px; border: none; }
    .grand-total { font-size: 14px; font-weight: bold; color: ${e.accentColor}; border-top: 2px solid ${e.accentColor} !important; }
    .footer { margin-top: 30px; text-align: center; color: #666; font-size: 10px; border-top: 1px solid #eee; padding-top: 15px; }
    .text-right { text-align: right; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 10px; background: ${e.accentColor}; color: white; font-size: 9px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      <div class="company-header">
        <div class="company-info">
          ${e.showLogo&&t.storeLogo?`<img src="${t.storeLogo}" style="max-height: 50px; margin-bottom: 10px;" />`:""}
          <div class="company-name">${t.storeName||"Store Name"}</div>
          <div class="company-details">
            ${e.showStoreAddress?`${t.storeAddress||""}<br>`:""}
            ${t.storePhone?`Phone: ${t.storePhone}`:""}
            ${t.storeEmail?` | Email: ${t.storeEmail}`:""}
            ${t.storeGstin?`<br>GSTIN: ${t.storeGstin}`:""}
          </div>
        </div>
        <div class="text-right">
          <div class="invoice-title">${e.headerText}</div>
          <div class="invoice-meta">
            <div><strong>Invoice No:</strong><br>${t.orderNumber||t.orderId}</div>
            <div style="margin-left: 20px;"><strong>Date:</strong><br>${this.formatDate(t.date)}</div>
          </div>
        </div>
      </div>
    </div>

    <div class="billing-section">
      <div class="billing-box">
        <div class="section-title">Bill To:</div>
        <strong>${t.customer.name}</strong><br>
        ${t.customer.address||""}<br>
        ${t.customer.city||""}, ${t.customer.state||""} ${t.customer.pin||""}<br>
        Phone: ${t.customer.phone||"N/A"}<br>
        ${t.customer.gstin?`GSTIN: ${t.customer.gstin}`:""}
      </div>
      <div class="billing-box">
        <div class="section-title">Payment Info:</div>
        Method: ${t.paymentMethod}<br>
        Status: <span class="badge">PAID</span><br>
        Currency: INR
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Item Description</th>
          <th>SKU</th>
          <th>Size</th>
          <th class="text-right">Qty</th>
          <th class="text-right">Rate</th>
          <th class="text-right">Tax (%)</th>
          <th class="text-right">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${t.items.map((r,o)=>`
          <tr>
            <td>${o+1}</td>
            <td>${r.name}</td>
            <td>${r.sku||"-"}</td>
            <td>${r.size||"-"}</td>
            <td class="text-right">${r.quantity}</td>
            <td class="text-right">\u20B9${r.unitPrice.toFixed(2)}</td>
            <td class="text-right">${r.taxRate||0}%</td>
            <td class="text-right">\u20B9${r.total.toFixed(2)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>

    <div class="totals-section">
      <table class="totals-table">
        <tr>
          <td>Subtotal:</td>
          <td class="text-right">\u20B9${t.subtotal.toFixed(2)}</td>
        </tr>
        <tr>
          <td>Shipping:</td>
          <td class="text-right">\u20B9${t.shipping.toFixed(2)}</td>
        </tr>
        ${e.showTaxBreakdown&&t.tax>0?s?`
          <tr>
            <td>CGST:</td>
            <td class="text-right">\u20B9${(t.cgst||0).toFixed(2)}</td>
          </tr>
          <tr>
            <td>SGST:</td>
            <td class="text-right">\u20B9${(t.sgst||0).toFixed(2)}</td>
          </tr>
        `:`
          <tr>
            <td>IGST:</td>
            <td class="text-right">\u20B9${(t.igst||0).toFixed(2)}</td>
          </tr>
        `:t.tax>0?`
          <tr>
            <td>Total Tax:</td>
            <td class="text-right">\u20B9${t.tax.toFixed(2)}</td>
          </tr>
        `:""}
        <tr class="grand-total">
          <td>Total:</td>
          <td class="text-right">\u20B9${t.total.toFixed(2)}</td>
        </tr>
      </table>
    </div>

    <div class="footer">
      <p><strong>Amount in Words:</strong> ${this.amountInWords(t.total)}</p>
      <p style="margin-top: 15px;">${e.footerText}</p>
      <p style="font-size: 9px; margin-top: 10px; color: #999;">This is a computer generated invoice and does not require a physical signature.</p>
    </div>
  </div>
</body>
</html>
    `}getFormat3Template(t,i){let e=i||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!1,headerText:"INVOICE"},s=t.storeState&&t.customer.state&&t.storeState.toLowerCase()===t.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${t.orderNumber||t.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${e.fontFamily}; padding: 12px; font-size: 10px; background: white; }
    .invoice-container { max-width: 100%; width: 100%; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 12px; }
    .company-logo { margin-bottom: 8px; }
    .company-logo img { max-width: 70px; max-height: 70px; border-radius: 50%; }
    .company-name { font-size: 18px; font-weight: bold; color: ${e.headerColor}; margin-bottom: 4px; }
    .company-details { font-size: 9px; color: #333; line-height: 1.4; margin-bottom: 8px; }
    .invoice-title { font-size: 16px; font-weight: bold; color: ${e.headerColor}; margin: 8px 0; text-decoration: underline; text-decoration-color: ${e.headerColor}; }
    .invoice-info { display: flex; justify-content: space-between; font-size: 9px; margin-top: 6px; }
    .bill-to-section { margin-bottom: 12px; }
    .bill-to-title { font-size: 11px; font-weight: bold; color: ${e.accentColor}; margin-bottom: 4px; }
    .bill-to-details { font-size: 9px; color: #333; line-height: 1.4; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
    table th { background: ${e.accentColor}; color: white; padding: 6px 4px; text-align: left; font-weight: bold; border: 1px solid #ddd; font-size: 9px; }
    table td { padding: 5px 4px; border: 1px solid #ddd; font-size: 9px; }
    table tbody tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 12px; }
    .total-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 10px; color: ${e.headerColor}; }
    .total-row.final { border-top: 2px solid ${e.accentColor}; font-weight: bold; font-size: 13px; margin-top: 6px; padding-top: 6px; color: ${e.accentColor}; }
    .tax-summary { margin-top: 8px; }
    .tax-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 10px; color: ${e.headerColor}; }
    .amount-words { margin-top: 8px; padding: 6px; background: #fff3cd; border: 1px solid #ffc107; font-size: 9px; font-weight: bold; border-radius: 3px; }
    .terms { margin-top: 12px; font-size: 8px; color: #666; }
    .footer { margin-top: 15px; padding-top: 12px; border-top: 1px solid #ddd; text-align: center; font-size: 8px; color: #666; }
    .signature-section { margin-top: 20px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 150px; font-size: 9px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      ${e.showLogo&&t.storeLogo?`<div class="company-logo"><img src="${t.storeLogo}" alt="${t.storeName||"Store"}" /></div>`:""}
      <div class="company-name">${t.storeName||"Store"}</div>
      <div class="company-details">
        ${t.storeAddress||""}<br>
        ${t.storePhone?`Ph: ${t.storePhone}`:""} ${t.storeEmail?`${t.storeEmail}`:""}
      </div>
      <div class="invoice-title">${e.headerText}</div>
      <div class="invoice-info">
        <div><strong>Invoice No:</strong> ${t.orderNumber||t.orderId}</div>
        <div><strong>Date:</strong> ${this.formatDateShort(t.date)}</div>
      </div>
    </div>
    
    <div class="bill-to-section">
      <div class="bill-to-title">Bill To:</div>
      <div class="bill-to-details">
        <strong>${t.customer.name}</strong><br>
        ${t.customer.address?`${t.customer.address},<br>`:""}
        ${t.customer.city?`${t.customer.city}, ${t.customer.state||""} ${t.customer.pin||""}<br>`:""}
        ${t.customer.phone?`Ph: ${t.customer.phone}`:""}
      </div>
    </div>
    
    <table>
      <thead>
        <tr>
          <th style="width: 25px;">#</th>
          <th>Item</th>
          <th style="width: 35px;" class="text-center">Qty</th>
          <th style="width: 65px;" class="text-right">Rate</th>
          <th style="width: 65px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${t.items.map((r,o)=>`
          <tr>
            <td class="text-center">${o+1}</td>
            <td>${r.name}${r.size?` (${r.size})`:""}${r.sku?` [${r.sku}]`:""}<br>
              <small style="color: #666; font-size: 8px;">HSN: ${r.hsn||"621142"}</small>
            </td>
            <td class="text-center">${r.quantity}</td>
            <td class="text-right">\u20B9${r.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${r.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    
    <div class="totals-section">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${t.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>\u20B9${t.shipping.toFixed(2)}</span>
      </div>
      ${e.showTaxBreakdown&&t.tax>0?`
      <div class="tax-summary">
        ${s?`
        <div class="tax-row">
          <span>CGST:</span>
          <span>\u20B9${(t.cgst||0).toFixed(2)}</span>
        </div>
        <div class="tax-row">
          <span>SGST:</span>
          <span>\u20B9${(t.sgst||0).toFixed(2)}</span>
        </div>
        `:`
        <div class="tax-row">
          <span>IGST:</span>
          <span>\u20B9${(t.igst||0).toFixed(2)}</span>
        </div>
        `}
        <div class="tax-row">
          <span>Total Tax:</span>
          <span>\u20B9${t.tax.toFixed(2)}</span>
        </div>
      </div>
      `:""}
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>\u20B9${t.total.toFixed(2)}</span>
      </div>
      <div class="amount-words">
        Amount in words: <strong>INR ${this.amountInWords(t.total)}</strong>
      </div>
    </div>
    
    <div class="terms">
      <strong>Terms:</strong> Subject to local jurisdiction. Goods once sold will not be taken back.
    </div>
    
    <div class="signature-section">
      <div class="signature-box">
        <div style="border-top: 1px solid #000; padding-top: 4px; margin-top: 25px;">Receiver's Signature</div>
      </div>
      <div class="signature-box">
        <div style="border-top: 1px solid #000; padding-top: 4px; margin-top: 25px;">For ${t.storeName||"Store"}</div>
        <div style="margin-top: 4px; font-size: 8px;">Authorised Signatory</div>
      </div>
    </div>
    
    <div class="footer">
      <p><strong>Payment:</strong> ${t.paymentMethod}</p>
      <p>${e.footerText}</p>
      <p style="margin-top: 6px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `}formatDate(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(t)}formatDateShort(t){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(t)}numberToWords(t){let i=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],e=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return t===0?"Zero":t<20?i[t]:t<100?e[Math.floor(t/10)]+(t%10!==0?" "+i[t%10]:""):t<1e3?i[Math.floor(t/100)]+" Hundred"+(t%100!==0?" "+this.numberToWords(t%100):""):t<1e5?this.numberToWords(Math.floor(t/1e3))+" Thousand"+(t%1e3!==0?" "+this.numberToWords(t%1e3):""):t<1e7?this.numberToWords(Math.floor(t/1e5))+" Lakh"+(t%1e5!==0?" "+this.numberToWords(t%1e5):""):this.numberToWords(Math.floor(t/1e7))+" Crore"+(t%1e7!==0?" "+this.numberToWords(t%1e7):"")}amountInWords(t){let i=Math.floor(t),e=Math.round((t-i)*100),s=this.numberToWords(i)+" Rupees";return e>0&&(s+=" and "+this.numberToWords(e)+" Paise"),s+" Only"}static \u0275fac=function(i){return new(i||d)(u(v))};static \u0275prov=f({token:d,factory:d.\u0275fac,providedIn:"root"})}return d})();export{z as a};
