import{a as qe,b as Ue}from"./chunk-T3FNILKM.js";import{a as Ge}from"./chunk-N3GRJ2PE.js";import{a as Qe}from"./chunk-JE4SLKSH.js";import{a as Xe}from"./chunk-NSJWYKH5.js";import{$b as re,A as le,B as ge,C as l,D as J,H as F,J as $,Ja as Ce,L as j,La as we,Mb as ee,N as v,Nb as de,Pa as ve,Q as G,Qb as $e,R as X,Ra as Se,Rb as q,S as n,T as r,U as S,Ub as R,Va as Pe,Vb as U,Wb as H,X as A,Xa as Te,Y as b,Yb as ce,Z as p,_b as Me,aa as fe,ac as Ee,ba as xe,ca as be,cc as Ie,ea as d,fa as B,fc as se,ga as C,ha as pe,ic as ke,j as me,jc as Ne,ka as I,kc as ze,l as ue,la as k,lc as Ve,ma as N,mc as Fe,nc as Ae,o as he,oc as Le,qa as _e,qc as Re,rc as Oe,s as m,sc as Be,t as u,uc as De,vc as We,xa as M,ya as ye,za as z,zc as je}from"./chunk-SEWHUIE2.js";import{a as Je}from"./chunk-P6KQUN7B.js";import"./chunk-FK6H3RFT.js";import{a as L,b as K,e as Ke,g as T}from"./chunk-RA2WU32H.js";var He=Ke(Je());var Ze=(()=>{class a{firestore;constructor(e){this.firestore=e}loadInvoiceSettings(e,i){return T(this,null,function*(){if(!this.firestore||!e)return null;try{let t=R(this.firestore,`stores/${e}/settings/invoices`),o=yield U(t);if(o.exists())return o.data()[i]||null}catch(t){console.error("Error loading invoice settings:",t)}return null})}downloadInvoice(e,i,t){return T(this,null,function*(){let o=t?yield this.loadInvoiceSettings(t,i):null,s=this.getInvoiceTemplate(e,i,o),c=document.createElement("div");c.style.position="absolute",c.style.left="-9999px",c.style.width="210mm",c.style.padding="20px",c.style.backgroundColor="white",c.innerHTML=s,document.body.appendChild(c);try{yield new Promise(h=>setTimeout(h,100));let x=yield(0,He.default)(c,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),_=new Qe("p","mm","a4"),P=_.internal.pageSize.getWidth(),Z=x.height*P/x.width,f=x.toDataURL("image/png");_.addImage(f,"PNG",0,0,P,Z,"","FAST");let y=`Invoice-${e.orderNumber||e.orderId}-${new Date().getTime()}.pdf`;_.save(y),document.body.removeChild(c)}catch(x){console.error("Error generating PDF:",x),this.printInvoice(e,i),document.body.removeChild(c)}})}printInvoice(e,i,t){return T(this,null,function*(){let o=t?yield this.loadInvoiceSettings(t,i):null,s=this.getInvoiceTemplate(e,i,o),c=window.open("","_blank");if(!c){alert("Please allow popups to print invoice");return}c.document.write(s),c.document.close(),c.onload=()=>{setTimeout(()=>{c.print()},250)}})}getInvoiceTemplate(e,i,t){switch(i){case"format1":return this.getFormat1Template(e,t);case"format2":return this.getFormat2Template(e,t);case"format3":return this.getFormat3Template(e,t);default:return this.getFormat1Template(e,t)}}getFormat1Template(e,i){let t=i||{headerColor:"#0c9349",accentColor:"#28a745",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your business!",showTaxBreakdown:!0,headerText:"TAX INVOICE"},o=e.storeState&&e.customer.state&&e.storeState.toLowerCase()===e.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${t.fontFamily}; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 20px; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .header-section { border-bottom: 2px solid ${t.headerColor}; padding-bottom: 15px; margin-bottom: 15px; }
    .company-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
    .company-info { flex: 1; }
    .company-name { font-size: 20px; font-weight: bold; color: ${t.headerColor}; margin-bottom: 5px; }
    .company-details { font-size: 10px; color: #333; line-height: 1.4; }
    .invoice-title { text-align: center; font-size: 18px; font-weight: bold; color: ${t.headerColor}; margin: 10px 0; }
    .invoice-details { display: flex; justify-content: space-between; margin-top: 10px; font-size: 10px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px; }
    .info-box { border: 1px solid #ddd; padding: 10px; background: #f9f9f9; }
    .info-box h4 { font-size: 11px; font-weight: bold; color: ${t.accentColor}; margin-bottom: 5px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
    .info-box p { font-size: 10px; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
    table th { background: ${t.accentColor}; color: white; padding: 8px 5px; text-align: left; font-weight: bold; border: 1px solid #ddd; }
    table td { padding: 6px 5px; border: 1px solid #ddd; }
    table tbody tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 15px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 11px; }
    .total-row.final { border-top: 2px solid ${t.accentColor}; font-weight: bold; font-size: 13px; margin-top: 5px; padding-top: 5px; color: ${t.accentColor}; }
    .tax-breakdown { margin-top: 10px; padding: 10px; background: #f9f9f9; border: 1px solid #ddd; }
    .tax-breakdown h4 { font-size: 11px; margin-bottom: 5px; }
    .bank-details { margin-top: 15px; padding: 10px; background: #f9f9f9; border: 1px solid #ddd; }
    .bank-details h4 { font-size: 11px; margin-bottom: 5px; }
    .terms { margin-top: 15px; font-size: 9px; color: #666; }
    .footer { margin-top: 20px; padding-top: 15px; border-top: 1px solid #ddd; text-align: center; font-size: 9px; color: #666; }
    .amount-words { margin-top: 10px; padding: 8px; background: #fff3cd; border: 1px solid #ffc107; font-size: 10px; font-weight: bold; }
    .signature-section { margin-top: 30px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 200px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      <div class="company-header">
        <div class="company-info">
          ${t.showLogo&&e.storeLogo?`<img src="${e.storeLogo}" alt="${e.storeName||"Store"}" style="max-width: 120px; max-height: 50px; margin-bottom: 8px;" />`:""}
          <div class="company-name">${e.storeName||"Store"}</div>
          <div class="company-details">
            ${e.storeAddress||""}<br>
            ${e.storePhone?`Phone: ${e.storePhone}`:""} ${e.storeEmail?`| Email: ${e.storeEmail}`:""}<br>
            ${e.storeGstin?`GSTIN: ${e.storeGstin}`:""} ${e.storeState?`| State: ${e.storeState} (${e.storeStateCode||""})`:""}
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 16px; font-weight: bold; color: ${t.headerColor}; margin-bottom: 5px;">${t.headerText}</div>
          <div style="font-size: 10px; margin-top: 10px;">
            <strong>Invoice No.:</strong> ${e.orderNumber||e.orderId}<br>
            <strong>Date:</strong> ${this.formatDateShort(e.date)}
          </div>
        </div>
      </div>
    </div>
    
    <div class="info-grid">
      <div class="info-box">
        <h4>Details of Receiver | Billed To:</h4>
        <p><strong>${e.customer.name}</strong></p>
        ${e.customer.address?`<p>${e.customer.address}</p>`:""}
        ${e.customer.city?`<p>${e.customer.city}, ${e.customer.state||""} - ${e.customer.pin||""}</p>`:""}
        ${e.customer.phone?`<p>Phone: ${e.customer.phone}</p>`:""}
        ${e.customer.email?`<p>Email: ${e.customer.email}</p>`:""}
        ${e.customer.gstin?`<p>GSTIN: ${e.customer.gstin}</p>`:""}
        ${e.customer.state?`<p>State: ${e.customer.state}</p>`:""}
      </div>
      <div class="info-box">
        <h4>Details of Consignee | Shipped To:</h4>
        <p><strong>${e.customer.name}</strong></p>
        ${e.customer.address?`<p>${e.customer.address}</p>`:""}
        ${e.customer.city?`<p>${e.customer.city}, ${e.customer.state||""} - ${e.customer.pin||""}</p>`:""}
        ${e.customer.phone?`<p>Phone: ${e.customer.phone}</p>`:""}
        ${e.customer.state?`<p>Place of Supply: ${e.customer.city||""} - ${e.customer.state||""}</p>`:""}
      </div>
    </div>
    
    <table>
      <thead>
        <tr>
          <th style="width: 30px;">Sr.</th>
          <th>Description of Goods</th>
          <th style="width: 80px;">HSN/SAC</th>
          <th style="width: 50px;" class="text-center">Qty</th>
          <th style="width: 60px;" class="text-center">UOM</th>
          <th style="width: 80px;" class="text-right">Rate</th>
          <th style="width: 80px;" class="text-right">Amount</th>
          <th style="width: 70px;" class="text-right">Taxable Value</th>
          ${o?`
          <th style="width: 60px;" class="text-center">CGST</th>
          <th style="width: 60px;" class="text-center">SGST</th>
          `:`
          <th style="width: 60px;" class="text-center">IGST</th>
          `}
          <th style="width: 80px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${e.items.map((s,c)=>{let x=s.taxRate?s.total*s.taxRate/100:0,_=s.total,P=o?x/2:0,Z=o?x/2:0,f=o?0:x;return`
          <tr>
            <td class="text-center">${c+1}</td>
            <td>${s.name}${s.size?` (${s.size})`:""}${s.sku?` [${s.sku}]`:""}</td>
            <td class="text-center">${s.hsn||"621142"}</td>
            <td class="text-center">${s.quantity}</td>
            <td class="text-center">Pcs</td>
            <td class="text-right">\u20B9${s.unitPrice.toFixed(2)}</td>
            <td class="text-right">\u20B9${s.total.toFixed(2)}</td>
            <td class="text-right">\u20B9${_.toFixed(2)}</td>
            ${o?`
            <td class="text-center">${s.taxRate?(s.taxRate/2).toFixed(2):"0.00"}%<br>\u20B9${P.toFixed(2)}</td>
            <td class="text-center">${s.taxRate?(s.taxRate/2).toFixed(2):"0.00"}%<br>\u20B9${Z.toFixed(2)}</td>
            `:`
            <td class="text-center">${s.taxRate||0}%<br>\u20B9${f.toFixed(2)}</td>
            `}
            <td class="text-right"><strong>\u20B9${(s.total+x).toFixed(2)}</strong></td>
          </tr>
          `}).join("")}
      </tbody>
    </table>
    
    <div class="totals-section">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${e.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping Charges:</span>
        <span>\u20B9${e.shipping.toFixed(2)}</span>
      </div>
      ${t.showTaxBreakdown?`
      <div class="tax-breakdown">
        <h4>Tax Summary:</h4>
        ${o?`
        <div class="total-row">
          <span>CGST:</span>
          <span>\u20B9${(e.cgst||0).toFixed(2)}</span>
        </div>
        <div class="total-row">
          <span>SGST:</span>
          <span>\u20B9${(e.sgst||0).toFixed(2)}</span>
        </div>
        `:`
        <div class="total-row">
          <span>IGST:</span>
          <span>\u20B9${(e.igst||0).toFixed(2)}</span>
        </div>
        `}
        <div class="total-row">
          <span>Total Tax:</span>
          <span>\u20B9${e.tax.toFixed(2)}</span>
        </div>
      </div>
      `:""}
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
      <div class="amount-words">
        Amount Chargeable (in words): <strong>INR ${this.amountInWords(e.total)}</strong>
      </div>
    </div>
    
    ${e.bankName?`
    <div class="bank-details">
      <h4>Bank Details:</h4>
      <p><strong>${e.bankName}</strong></p>
      ${e.bankAccount?`<p>A/C No.: ${e.bankAccount}</p>`:""}
      ${e.bankIfsc?`<p>IFSC Code: ${e.bankIfsc}</p>`:""}
      ${e.bankBranch?`<p>Branch: ${e.bankBranch}</p>`:""}
    </div>
    `:""}
    
    <div class="terms">
      <strong>Terms & Conditions:</strong><br>
      1. Subject to local jurisdiction only.<br>
      2. Once order is placed or invoice generated, no changes are permitted.<br>
      3. Goods once sold will not be taken back or exchanged.
    </div>
    
    <div class="signature-section">
      <div class="signature-box">
        <p style="border-top: 1px solid #000; padding-top: 5px; margin-top: 40px;">Receiver's Signature</p>
      </div>
      <div class="signature-box">
        <p style="border-top: 1px solid #000; padding-top: 5px; margin-top: 40px;">For ${e.storeName||"Store"}</p>
        <p style="margin-top: 10px;">Authorised Signatory</p>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment Method: ${e.paymentMethod}</p>
      <p>${t.footerText}</p>
      <p style="margin-top: 10px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `}getFormat2Template(e,i){let t=i||{headerColor:"#28a745",accentColor:"#0c9349",fontFamily:"Segoe UI, Tahoma, Geneva, Verdana, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank you for your purchase! We appreciate your business.",showTaxBreakdown:!0,headerText:"INVOICE"};return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${t.fontFamily}; padding: 30px; font-size: 13px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 40px; box-shadow: 0 0 20px rgba(0,0,0,0.1); }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${t.headerColor}; padding-bottom: 20px; margin-bottom: 30px; }
    .header-left h1 { font-size: 32px; color: ${t.headerColor}; margin-bottom: 5px; }
    .header-left p { color: #666; font-size: 14px; }
    .header-right { text-align: right; }
    .invoice-number { font-size: 18px; font-weight: bold; color: #333; }
    .invoice-date { color: #666; margin-top: 5px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
    .info-box { background: #f8f9fa; padding: 15px; border-radius: 5px; }
    .info-box h3 { font-size: 14px; color: #28a745; margin-bottom: 10px; text-transform: uppercase; }
    .info-box p { margin: 5px 0; color: #333; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table thead { background: ${t.accentColor}; color: white; }
    table th, table td { padding: 12px; text-align: left; }
    table th { font-weight: 600; }
    table tbody tr:nth-child(even) { background: #f8f9fa; }
    table tbody tr:hover { background: #e9ecef; }
    .text-right { text-align: right; }
    .totals-box { background: #f8f9fa; padding: 20px; border-radius: 5px; margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #dee2e6; }
    .total-row.final { border-top: 2px solid ${t.accentColor}; border-bottom: none; font-weight: bold; font-size: 18px; color: ${t.accentColor}; margin-top: 10px; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 2px solid #dee2e6; text-align: center; color: #666; }
    .payment-badge { display: inline-block; background: ${t.accentColor}; color: white; padding: 5px 15px; border-radius: 20px; font-size: 12px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <div class="header-left">
        ${t.showLogo&&e.storeLogo?`<img src="${e.storeLogo}" alt="${e.storeName||"Store"}" style="max-width: 180px; max-height: 70px; margin-bottom: 10px; background: white; padding: 10px; border-radius: 6px;" />`:""}
        <h1>${t.headerText}</h1>
        <p>${e.storeName||"Store Name"}</p>
        ${t.showStoreAddress&&e.storeAddress?`<p style="font-size: 12px;">${e.storeAddress}</p>`:""}
      </div>
      <div class="header-right">
        <div class="invoice-number">Invoice #${e.orderNumber||e.orderId}</div>
        <div class="invoice-date">Date: ${this.formatDate(e.date)}</div>
      </div>
    </div>
    
    <div class="info-grid">
      <div class="info-box">
        <h3>Bill To</h3>
        <p><strong>${e.customer.name}</strong></p>
        ${e.customer.phone?`<p>\u{1F4DE} ${e.customer.phone}</p>`:""}
        ${e.customer.email?`<p>\u2709\uFE0F ${e.customer.email}</p>`:""}
        ${e.customer.address?`<p>\u{1F4CD} ${e.customer.address}</p>`:""}
        ${e.customer.city?`<p>${e.customer.city}, ${e.customer.state||""} ${e.customer.pin||""}</p>`:""}
      </div>
      ${t.showStoreAddress&&e.storeAddress?`
      <div class="info-box">
        <h3>Store Information</h3>
        <p><strong>${e.storeName||"Store"}</strong></p>
        <p>${e.storeAddress}</p>
        ${e.storePhone?`<p>\u{1F4DE} ${e.storePhone}</p>`:""}
        ${e.storeEmail?`<p>\u2709\uFE0F ${e.storeEmail}</p>`:""}
      </div>
      `:""}
    </div>
    
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Product Name</th>
          <th>SKU</th>
          <th>Size</th>
          <th class="text-right">Quantity</th>
          <th class="text-right">Unit Price</th>
          <th class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${e.items.map((o,s)=>`
          <tr>
            <td>${s+1}</td>
            <td>${o.name}</td>
            <td>${o.sku||"-"}</td>
            <td>${o.size||"-"}</td>
            <td class="text-right">${o.quantity}</td>
            <td class="text-right">\u20B9${o.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${o.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    
    <div class="totals-box">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${e.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping Charges:</span>
        <span>\u20B9${e.shipping.toFixed(2)}</span>
      </div>
      ${t.showTaxBreakdown?`
      <div class="total-row">
        <span>Tax (GST):</span>
        <span>\u20B9${e.tax.toFixed(2)}</span>
      </div>
      `:""}
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <div class="payment-badge">Paid via ${e.paymentMethod}</div>
      <p style="margin-top: 20px;">${t.footerText}</p>
      <p style="font-size: 11px; margin-top: 10px;">This is a computer-generated invoice. No signature required.</p>
    </div>
  </div>
</body>
</html>
    `}getFormat3Template(e,i){let t=i||{headerColor:"#0c9349",accentColor:"#dc3545",fontFamily:"Arial, sans-serif",showLogo:!0,showStoreAddress:!0,footerText:"Thank You! For Purchase",showTaxBreakdown:!0,headerText:"INVOICE"},o=e.storeState&&e.customer.state&&e.storeState.toLowerCase()===e.customer.state.toLowerCase();return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${t.fontFamily}; padding: 12px; font-size: 10px; background: white; }
    .invoice-container { max-width: 100%; width: 100%; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 12px; }
    .company-logo { margin-bottom: 8px; }
    .company-logo img { max-width: 70px; max-height: 70px; border-radius: 50%; }
    .company-name { font-size: 18px; font-weight: bold; color: ${t.headerColor}; margin-bottom: 4px; }
    .company-details { font-size: 9px; color: #333; line-height: 1.4; margin-bottom: 8px; }
    .invoice-title { font-size: 16px; font-weight: bold; color: ${t.headerColor}; margin: 8px 0; text-decoration: underline; text-decoration-color: ${t.headerColor}; }
    .invoice-info { display: flex; justify-content: space-between; font-size: 9px; margin-top: 6px; }
    .bill-to-section { margin-bottom: 12px; }
    .bill-to-title { font-size: 11px; font-weight: bold; color: ${t.accentColor}; margin-bottom: 4px; }
    .bill-to-details { font-size: 9px; color: #333; line-height: 1.4; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
    table th { background: ${t.accentColor}; color: white; padding: 6px 4px; text-align: left; font-weight: bold; border: 1px solid #ddd; font-size: 9px; }
    table td { padding: 5px 4px; border: 1px solid #ddd; font-size: 9px; }
    table tbody tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 12px; }
    .total-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 10px; color: ${t.headerColor}; }
    .total-row.final { border-top: 2px solid ${t.accentColor}; font-weight: bold; font-size: 13px; margin-top: 6px; padding-top: 6px; color: ${t.accentColor}; }
    .tax-summary { margin-top: 8px; }
    .tax-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 10px; color: ${t.headerColor}; }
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
      ${t.showLogo&&e.storeLogo?`<div class="company-logo"><img src="${e.storeLogo}" alt="${e.storeName||"Store"}" /></div>`:""}
      <div class="company-name">${e.storeName||"Store"}</div>
      <div class="company-details">
        ${e.storeAddress||""}<br>
        ${e.storePhone?`Ph: ${e.storePhone}`:""} ${e.storeEmail?`${e.storeEmail}`:""}
      </div>
      <div class="invoice-title">${t.headerText}</div>
      <div class="invoice-info">
        <div><strong>Invoice No:</strong> ${e.orderNumber||e.orderId}</div>
        <div><strong>Date:</strong> ${this.formatDateShort(e.date)}</div>
      </div>
    </div>
    
    <div class="bill-to-section">
      <div class="bill-to-title">Bill To:</div>
      <div class="bill-to-details">
        <strong>${e.customer.name}</strong><br>
        ${e.customer.address?`${e.customer.address},<br>`:""}
        ${e.customer.city?`${e.customer.city}, ${e.customer.state||""} ${e.customer.pin||""}<br>`:""}
        ${e.customer.phone?`Ph: ${e.customer.phone}`:""}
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
        ${e.items.map((s,c)=>`
          <tr>
            <td class="text-center">${c+1}</td>
            <td>${s.name}${s.size?` (${s.size})`:""}${s.sku?` [${s.sku}]`:""}<br>
              <small style="color: #666; font-size: 8px;">HSN: ${s.hsn||"621142"}</small>
            </td>
            <td class="text-center">${s.quantity}</td>
            <td class="text-right">\u20B9${s.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${s.total.toFixed(2)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    
    <div class="totals-section">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${e.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>\u20B9${e.shipping.toFixed(2)}</span>
      </div>
      ${t.showTaxBreakdown?`
      <div class="tax-summary">
        ${o?`
        <div class="tax-row">
          <span>CGST:</span>
          <span>\u20B9${(e.cgst||0).toFixed(2)}</span>
        </div>
        <div class="tax-row">
          <span>SGST:</span>
          <span>\u20B9${(e.sgst||0).toFixed(2)}</span>
        </div>
        `:`
        <div class="tax-row">
          <span>IGST:</span>
          <span>\u20B9${(e.igst||0).toFixed(2)}</span>
        </div>
        `}
        <div class="tax-row">
          <span>Total Tax:</span>
          <span>\u20B9${e.tax.toFixed(2)}</span>
        </div>
      </div>
      `:""}
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
      <div class="amount-words">
        Amount in words: <strong>INR ${this.amountInWords(e.total)}</strong>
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
        <div style="border-top: 1px solid #000; padding-top: 4px; margin-top: 25px;">For ${e.storeName||"Store"}</div>
        <div style="margin-top: 4px; font-size: 8px;">Authorised Signatory</div>
      </div>
    </div>
    
    <div class="footer">
      <p><strong>Payment:</strong> ${e.paymentMethod}</p>
      <p>${t.footerText}</p>
      <p style="margin-top: 6px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `}formatDate(e){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(e)}formatDateShort(e){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"short",day:"numeric"}).format(e)}numberToWords(e){let i=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],t=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];return e===0?"Zero":e<20?i[e]:e<100?t[Math.floor(e/10)]+(e%10!==0?" "+i[e%10]:""):e<1e3?i[Math.floor(e/100)]+" Hundred"+(e%100!==0?" "+this.numberToWords(e%100):""):e<1e5?this.numberToWords(Math.floor(e/1e3))+" Thousand"+(e%1e3!==0?" "+this.numberToWords(e%1e3):""):e<1e7?this.numberToWords(Math.floor(e/1e5))+" Lakh"+(e%1e5!==0?" "+this.numberToWords(e%1e5):""):this.numberToWords(Math.floor(e/1e7))+" Crore"+(e%1e7!==0?" "+this.numberToWords(e%1e7):"")}amountInWords(e){let i=Math.floor(e),t=Math.round((e-i)*100),o=this.numberToWords(i)+" Rupees";return t>0&&(o+=" and "+this.numberToWords(t)+" Paise"),o+" Only"}static \u0275fac=function(i){return new(i||a)(ue(de))};static \u0275prov=me({token:a,factory:a.\u0275fac,providedIn:"root"})}return a})();var ot=["productSearchInput"],ie=(a,g)=>g.id,nt=(a,g)=>g.productId+g.selectedOptionId,rt=(a,g)=>g.method;function st(a,g){if(a&1){let e=A();n(0,"div",47),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.addProductFromSearch(t))}),S(1,"img",48),n(2,"div",49)(3,"div",50),d(4),r(),n(5,"div",51),d(6),r(),n(7,"div",52),d(8),r()()()}if(a&2){let e=g.$implicit;l(),$("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",le),l(3),B(e.name),l(2),C("SKU: ",e.sku,""),l(2),C("\u20B9",e.price,"")}}function at(a,g){if(a&1&&(n(0,"div",9),G(1,st,9,4,"div",46,ie),r()),a&2){let e=p();l(),X(e.searchResults)}}function lt(a,g){if(a&1){let e=A();n(0,"div",54),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.selectCustomer(t))}),n(1,"div",55),d(2),r(),n(3,"div",56),d(4),r()()}if(a&2){let e=g.$implicit;l(2),B(e.fullName),l(2),pe("",e.phone," | ",e.email,"")}}function dt(a,g){if(a&1&&(n(0,"div",16),G(1,lt,5,3,"div",53,ie),r()),a&2){let e=p();l(),X(e.customers)}}function ct(a,g){a&1&&(n(0,"tr")(1,"td",57),d(2,"No items in cart"),r()())}function pt(a,g){if(a&1&&(n(0,"option",63),d(1),r()),a&2){let e=g.$implicit;$("value",e.id),l(),B(e.label)}}function mt(a,g){if(a&1){let e=A();n(0,"tr")(1,"td")(2,"div",58),S(3,"img",59),n(4,"div")(5,"div",60),d(6),r(),n(7,"div",61),d(8),r()()()(),n(9,"td")(10,"select",62),N("ngModelChange",function(t){let o=m(e).$implicit;return k(o.selectedOptionId,t)||(o.selectedOptionId=t),u(t)}),b("change",function(){let t=m(e).$implicit,o=p(2);return u(o.onSizeOptionChange(t))}),G(11,pt,2,2,"option",63,ie),r()(),n(13,"td")(14,"div",64)(15,"button",65),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.updateQuantity(t,-1))}),d(16,"-"),r(),n(17,"span"),d(18),r(),n(19,"button",65),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.updateQuantity(t,1))}),d(20,"+"),r()()(),n(21,"td"),d(22),M(23,"number"),r(),n(24,"td"),d(25),M(26,"number"),r(),n(27,"td")(28,"button",66),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.removeItem(t))}),S(29,"i",67),r()()()}if(a&2){let e=g.$implicit;l(3),$("src",e.photo||"/assets/placeholder.png",le),l(3),B(e.name),l(2),B(e.sku),l(2),I("ngModel",e.selectedOptionId),l(),X(e.sizeOptions),l(7),B(e.qty),l(4),C("\u20B9",z(23,7,e.price,"1.2-2"),""),l(3),C("\u20B9",z(26,10,e.total,"1.2-2"),"")}}function ut(a,g){if(a&1&&G(0,mt,30,13,"tr",null,nt),a&2){let e=p();X(e.orderItems)}}function ht(a,g){if(a&1&&(n(0,"div",73),d(1),r()),a&2){let e=p(2);l(),B(e.creditNoteError)}}function gt(a,g){if(a&1){let e=A();n(0,"div",75)(1,"div",76)(2,"span",77),d(3),r(),n(4,"span",78),d(5),M(6,"number"),r()(),n(7,"button",79),b("click",function(){let t=m(e).$index,o=p(3);return u(o.removeCreditNote(t))}),S(8,"i",67),r()()}if(a&2){let e=g.$implicit;l(3),B(e.id),l(2),C("\u20B9",z(6,2,e.deductionAmount||0,"1.2-2"),"")}}function ft(a,g){if(a&1&&(n(0,"div",74),G(1,gt,9,5,"div",75,ie),r()),a&2){let e=p(2);l(),X(e.appliedCreditNotes)}}function xt(a,g){if(a&1){let e=A();n(0,"div",68)(1,"label",69),d(2,"Credit Note"),r(),n(3,"div",70)(4,"input",71),N("ngModelChange",function(t){m(e);let o=p();return k(o.creditNoteInput,t)||(o.creditNoteInput=t),u(t)}),b("keyup.enter",function(){m(e);let t=p();return u(t.applyCreditNote())}),r(),n(5,"button",72),b("click",function(){m(e);let t=p();return u(t.applyCreditNote())}),d(6),r()(),F(7,ht,2,1,"div",73)(8,ft,3,0,"div",74),r()}if(a&2){let e=p();l(4),I("ngModel",e.creditNoteInput),$("disabled",e.creditNoteLookupLoading),l(),$("disabled",e.creditNoteLookupLoading),l(),C(" ",e.creditNoteLookupLoading?"Checking...":"Apply"," "),l(),v(e.creditNoteError?7:-1),l(),v(e.appliedCreditNotes.length>0?8:-1)}}function bt(a,g){if(a&1&&(n(0,"div",31)(1,"span"),d(2,"Credit Note:"),r(),n(3,"span"),d(4),M(5,"number"),r()()),a&2){let e=p();l(4),C("- \u20B9",z(5,1,e.creditNoteDeduction,"1.2-2"),"")}}function _t(a,g){a&1&&(n(0,"div",44)(1,"p"),d(2,"No products available"),r()())}function yt(a,g){if(a&1){let e=A();n(0,"button",87),b("click",function(t){let o=m(e).$implicit,s=p(2).$implicit,c=p(2);return u(c.addProductWithOption(t,s,o))}),d(1),r()}if(a&2){let e=g.$implicit;j("set",e.type==="set"),l(),C(" ",e.label," ")}}function Ct(a,g){if(a&1&&(n(0,"div",85),G(1,yt,2,3,"button",86,ie),r()),a&2){let e=p().$implicit;l(),X(e._sizeOptions)}}function wt(a,g){if(a&1){let e=A();n(0,"div",81),b("click",function(){let t=m(e).$implicit,o=p(2);return u(o.addProductToOrder(t))}),S(1,"img",82),n(2,"div",83),d(3),r(),n(4,"div",84),d(5),r(),F(6,Ct,3,0,"div",85),r()}if(a&2){let e=g.$implicit,i=p(2);l(),$("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",le),l(2),B(e.sku),l(2),B(i.getTruncatedTitle(e.name)),l(),v(e._sizeOptions!=null&&e._sizeOptions.length?6:-1)}}function vt(a,g){if(a&1&&G(0,wt,7,4,"div",80,ie),a&2){let e=p();X(e.filteredProducts)}}function St(a,g){if(a&1){let e=A();n(0,"div",88),b("click",function(){m(e);let t=p();return u(t.closeAddCustomerModal())}),n(1,"div",89),b("click",function(t){return m(e),u(t.stopPropagation())}),n(2,"div",90)(3,"h5"),d(4,"Add New Customer"),r(),n(5,"button",91),b("click",function(){m(e);let t=p();return u(t.closeAddCustomerModal())}),d(6,"\xD7"),r()(),n(7,"div",92)(8,"form",93),b("ngSubmit",function(){m(e);let t=p();return u(t.saveNewCustomer())}),n(9,"div",94)(10,"div",95)(11,"label",69),d(12,"First Name *"),r(),n(13,"input",96),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.firstName,t)||(o.newCustomer.firstName=t),u(t)}),r()(),n(14,"div",95)(15,"label",69),d(16,"Last Name"),r(),n(17,"input",97),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.lastName,t)||(o.newCustomer.lastName=t),u(t)}),r()(),n(18,"div",95)(19,"label",69),d(20,"Phone *"),r(),n(21,"input",98),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.phone,t)||(o.newCustomer.phone=t),u(t)}),r()(),n(22,"div",95)(23,"label",69),d(24,"Email *"),r(),n(25,"input",99),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.email,t)||(o.newCustomer.email=t),u(t)}),r()(),n(26,"div",100)(27,"label",69),d(28,"Address"),r(),n(29,"input",101),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.address,t)||(o.newCustomer.address=t),u(t)}),r()(),n(30,"div",102)(31,"label",69),d(32,"City"),r(),n(33,"input",103),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.city,t)||(o.newCustomer.city=t),u(t)}),r()(),n(34,"div",102)(35,"label",69),d(36,"State"),r(),n(37,"input",104),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.state,t)||(o.newCustomer.state=t),u(t)}),r()(),n(38,"div",102)(39,"label",69),d(40,"PIN"),r(),n(41,"input",105),N("ngModelChange",function(t){m(e);let o=p();return k(o.newCustomer.pin,t)||(o.newCustomer.pin=t),u(t)}),r()()(),n(42,"div",106)(43,"button",107),b("click",function(){m(e);let t=p();return u(t.closeAddCustomerModal())}),d(44,"Cancel"),r(),n(45,"button",108),d(46),r()()()()()()}if(a&2){let e=p();l(13),I("ngModel",e.newCustomer.firstName),l(4),I("ngModel",e.newCustomer.lastName),l(4),I("ngModel",e.newCustomer.phone),l(4),I("ngModel",e.newCustomer.email),l(4),I("ngModel",e.newCustomer.address),l(4),I("ngModel",e.newCustomer.city),l(4),I("ngModel",e.newCustomer.state),l(4),I("ngModel",e.newCustomer.pin),l(4),$("disabled",e.loading),l(),C(" ",e.loading?"Saving...":"Save Customer"," ")}}function Pt(a,g){if(a&1&&(n(0,"div",111),d(1),M(2,"number"),M(3,"number"),r()),a&2){let e=p(2);l(),pe(" Original \u20B9",z(2,2,e.totals.total,"1.2-2")," \u2212 Credit Note \u20B9",z(3,5,e.creditNoteDeduction,"1.2-2")," ")}}function Tt(a,g){if(a&1&&(n(0,"div",122)(1,"strong"),d(2),M(3,"number"),r()()),a&2){let e=p(3);l(2),C("Change: \u20B9",z(3,1,e.change,"1.2-2"),"")}}function $t(a,g){if(a&1){let e=A();n(0,"div",117)(1,"label",69),d(2,"Cash Received"),r(),n(3,"input",121),N("ngModelChange",function(t){m(e);let o=p(2);return k(o.cashAmount,t)||(o.cashAmount=t),u(t)}),b("input",function(){m(e);let t=p(2);return u(t.calculateChange())}),r(),F(4,Tt,4,4,"div",122),r()}if(a&2){let e=p(2);l(3),I("ngModel",e.cashAmount),l(),v(e.change>0?4:-1)}}function Mt(a,g){a&1&&(S(0,"i",114),d(1," Cash "))}function Et(a,g){a&1&&(S(0,"i",37),d(1," Card "))}function It(a,g){a&1&&(S(0,"i",115),d(1," UPI "))}function kt(a,g){a&1&&(S(0,"i",116),d(1," Wallet "))}function Nt(a,g){if(a&1){let e=A();n(0,"div",131)(1,"input",132),N("ngModelChange",function(t){m(e);let o=p().$implicit;return k(o.amount,t)||(o.amount=t),u(t)}),b("input",function(){m(e);let t=p().$implicit,o=p(3);return u(o.onMultiplePaymentAmountChange(t.method))})("blur",function(){m(e);let t=p().$implicit,o=p(3);return u(o.roundPaymentAmount(t))}),r()()}if(a&2){let e=p().$implicit;l(),I("ngModel",e.amount)}}function zt(a,g){if(a&1){let e=A();n(0,"div",124)(1,"div",128)(2,"input",129),b("change",function(){let t=m(e).$implicit,o=p(3);return u(o.toggleMultiplePayment(t.method))}),r(),n(3,"label",130),F(4,Mt,2,0)(5,Et,2,0)(6,It,2,0)(7,kt,2,0),r()(),F(8,Nt,2,1,"div",131),r()}if(a&2){let e=g.$implicit;l(2),$("id","payment-"+e.method)("checked",e.enabled),l(),$("for","payment-"+e.method),l(),v(e.method==="cash"?4:-1),l(),v(e.method==="card"?5:-1),l(),v(e.method==="upi"?6:-1),l(),v(e.method==="wallet"?7:-1),l(),v(e.enabled?8:-1)}}function Vt(a,g){if(a&1&&(n(0,"div",126)(1,"span"),d(2,"Change:"),r(),n(3,"strong"),d(4),M(5,"number"),r()()),a&2){let e=p(3);l(4),C("\u20B9",z(5,1,e.getMultiplePaymentChange(),"1.2-2"),"")}}function Ft(a,g){if(a&1&&(n(0,"div",127)(1,"span"),d(2,"Remaining:"),r(),n(3,"strong"),d(4),M(5,"number"),r()()),a&2){let e=p(3);l(4),C("\u20B9",z(5,1,e.getRemainingMultiplePayment(),"1.2-2"),"")}}function At(a,g){if(a&1&&(n(0,"div",118)(1,"label",69),d(2,"Select Payment Methods"),r(),n(3,"div",123),G(4,zt,9,8,"div",124,rt),r(),n(6,"div",125)(7,"div",29)(8,"span"),d(9,"Total Paid:"),r(),n(10,"strong"),d(11),M(12,"number"),r()(),n(13,"div",29)(14,"span"),d(15,"Order Total:"),r(),n(16,"strong"),d(17),M(18,"number"),r()(),F(19,Vt,6,4,"div",126)(20,Ft,6,4,"div",127),r()()),a&2){let e=p(2);l(4),X(e.multiplePayments),l(7),C("\u20B9",z(12,4,e.calculateMultiplePaymentTotal(),"1.2-2"),""),l(6),C("\u20B9",z(18,7,e.getPayableTotal(),"1.2-2"),""),l(2),v(e.getMultiplePaymentChange()>0?19:-1),l(),v(e.getRemainingMultiplePayment()>0?20:-1)}}function Lt(a,g){if(a&1){let e=A();n(0,"div",88),b("click",function(){m(e);let t=p();return u(t.showPaymentModal=!1)}),n(1,"div",109),b("click",function(t){return m(e),u(t.stopPropagation())}),n(2,"div",90)(3,"h5"),d(4,"Process Payment"),r(),n(5,"button",91),b("click",function(){m(e);let t=p();return u(t.showPaymentModal=!1)}),d(6,"\xD7"),r()(),n(7,"div",92)(8,"div",110)(9,"h3"),d(10),M(11,"number"),r(),F(12,Pt,4,8,"div",111),r(),n(13,"div",112)(14,"label",69),d(15,"Payment Method"),r(),n(16,"div",113)(17,"button",72),b("click",function(){m(e);let t=p();return t.paymentMethod="cash",u(t.calculateChange())}),S(18,"i",114),d(19," Cash "),r(),n(20,"button",72),b("click",function(){m(e);let t=p();return t.paymentMethod="card",u(t.calculateChange())}),S(21,"i",37),d(22," Card "),r(),n(23,"button",72),b("click",function(){m(e);let t=p();return t.paymentMethod="upi",u(t.calculateChange())}),S(24,"i",115),d(25," UPI "),r(),n(26,"button",72),b("click",function(){m(e);let t=p();return t.paymentMethod="wallet",u(t.calculateChange())}),S(27,"i",116),d(28," Wallet "),r()()(),F(29,$t,5,2,"div",117)(30,At,21,10,"div",118),n(31,"div",119)(32,"button",120),b("click",function(){m(e);let t=p();return u(t.showPaymentModal=!1)}),d(33,"Cancel"),r(),n(34,"button",34),b("click",function(){m(e);let t=p();return u(t.processPayment())}),S(35,"i",35),d(36),r()()()()()}if(a&2){let e=p();l(10),C("Total: \u20B9",z(11,26,e.getPayableTotal(),"1.2-2"),""),l(2),v(e.creditNoteDeduction>0?12:-1),l(5),j("active",e.paymentMethod==="cash")("disabled",e.paymentMethod==="multiple"),$("disabled",e.paymentMethod==="multiple"),l(3),j("active",e.paymentMethod==="card")("disabled",e.paymentMethod==="multiple"),$("disabled",e.paymentMethod==="multiple"),l(3),j("active",e.paymentMethod==="upi")("disabled",e.paymentMethod==="multiple"),$("disabled",e.paymentMethod==="multiple"),l(3),j("active",e.paymentMethod==="wallet")("disabled",e.paymentMethod==="multiple"),$("disabled",e.paymentMethod==="multiple"),l(3),v(e.paymentMethod==="cash"?29:-1),l(),v(e.paymentMethod==="multiple"?30:-1),l(4),$("disabled",e.loading||e.paymentMethod==="cash"&&e.cashAmount<e.getPayableTotal()||e.paymentMethod==="multiple"&&!e.isMultiplePaymentValid()),l(2),C(" ",e.loading?"Processing...":"Complete Payment"," ")}}var Ye=(()=>{class a{route;firestore;toast;authService;router;invoiceService;productSearchInput;storeId="";loading=!1;productSearch="";searchResults=[];showSearchResults=!1;customers=[];selectedCustomer=null;customerSearch="";showCustomerDropdown=!1;showAddCustomerModal=!1;status="publish";invoiceFormat="format1";orderItems=[];totals={subtotal:0,shipping:0,tax:0,total:0};creditNoteInput="";appliedCreditNotes=[];creditNoteError="";creditNoteDeduction=0;creditNoteLookupLoading=!1;allProducts=[];filteredProducts=[];selectedFilter="all";categories=[];collections=[];shippingSettings=null;taxSettings=null;pricingMode="inclusive";storeInfo=null;storeCustomisation=null;storeProfile=null;showPaymentModal=!1;paymentMethod="cash";cashAmount=0;change=0;multiplePayments=[{method:"cash",amount:0,enabled:!1},{method:"card",amount:0,enabled:!1},{method:"upi",amount:0,enabled:!1},{method:"wallet",amount:0,enabled:!1}];newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""};sizePriority=["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","FREE","FREESIZE"];normalizeSizeLabel(e){if(!e)return"";let i=e.replace(/\s+/g,"").toUpperCase();return{XXL:"2XL","2X":"2XL",XXXL:"3XL","3X":"3XL",XXXXL:"4XL","4X":"4XL",XXXXXL:"5XL","5X":"5XL",ONESIZE:"FREE",ONESIZEFITSALL:"FREE","FREE SIZE":"FREE",FREESIZE:"FREE",EXTRASMALL:"XS",SMALL:"S",MEDIUM:"M",LARGE:"L",EXTRALARGE:"XL"}[i]||i}getSizeIndex(e){if(!e)return Number.MAX_SAFE_INTEGER;let i=this.normalizeSizeLabel(e),t=this.sizePriority.indexOf(i);return t===-1?Number.MAX_SAFE_INTEGER:t}attachSizeOptions(e){return e&&(Array.isArray(e._sizeOptions)||(e._sizeOptions=this.buildSizeOptions(e)),e)}constructor(e,i,t,o,s,c){this.route=e,this.firestore=i,this.toast=t,this.authService=o,this.router=s,this.invoiceService=c}ngOnInit(){return T(this,null,function*(){let e=this.route.parent?.parent?.snapshot.paramMap.get("slug");if(!e){this.router.navigate(["/not-found"]);return}this.storeId=e,yield Promise.all([this.loadCustomers(),this.loadProducts(),this.loadCategories(),this.loadCollections(),this.loadSettings(),this.loadStoreInfo(),this.loadStoreProfile()])})}handleClickOutside(e){let i=e.target;!i.closest(".customer-dropdown")&&!i.closest(".search-results")&&(this.showCustomerDropdown=!1,this.showSearchResults=!1)}loadSettings(){return T(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/settings/shipping`),i=yield U(e);i.exists()&&(this.shippingSettings=i.data());let t=R(this.firestore,`stores/${this.storeId}/settings/customisation`),o=yield U(t);if(o.exists()){let s=o.data();this.pricingMode=s.pricingMode||"inclusive",this.storeCustomisation=s}}catch(e){console.error("Error loading settings:",e)}})}loadStoreInfo(){return T(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}`),i=yield U(e);i.exists()&&(this.storeInfo=i.data())}catch(e){console.error("Error loading store info:",e)}})}loadStoreProfile(){return T(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/settings/profile`),i=yield U(e);i.exists()&&(this.storeProfile=i.data())}catch(e){console.error("Error loading store profile:",e)}})}generateOrderNumber(){let e=Date.now(),i=Math.floor(Math.random()*1e3);return`ORD-${e}-${i}`}loadCustomers(){return T(this,null,function*(){try{let e=q(this.firestore,`stores/${this.storeId}/customers`),i=yield H(e);this.customers=i.docs.map(t=>K(L({id:t.id},t.data()),{fullName:`${t.data().firstName||""} ${t.data().lastName||""}`.trim()}))}catch(e){console.error("Error loading customers:",e)}})}filterCustomers(){if(!this.customerSearch){this.showCustomerDropdown=!1;return}this.showCustomerDropdown=!0}selectCustomer(e){this.selectedCustomer=e,this.customerSearch=e.fullName,this.showCustomerDropdown=!1,this.resetCreditNote(!0)}openAddCustomerModal(){this.showAddCustomerModal=!0}closeAddCustomerModal(){this.showAddCustomerModal=!1,this.newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""}}saveNewCustomer(){return T(this,null,function*(){if(!this.newCustomer.firstName||!this.newCustomer.phone||!this.newCustomer.email){this.toast.show("Please fill all required fields","error");return}this.loading=!0;try{let e=q(this.firestore,`stores/${this.storeId}/customers`);yield $e(e,K(L({},this.newCustomer),{createdAt:ee.now()})),this.toast.show("Customer added successfully","success"),yield this.loadCustomers(),this.closeAddCustomerModal()}catch(e){console.error("Error saving customer:",e),this.toast.show("Failed to save customer","error")}finally{this.loading=!1}})}loadProducts(){return T(this,null,function*(){try{let e=q(this.firestore,`stores/${this.storeId}/products`),i=re(e,se("activeStatus","==",!0)),t=yield H(i);this.allProducts=t.docs.map(o=>this.attachSizeOptions(L({id:o.id},o.data()))),this.filteredProducts=this.allProducts}catch(e){console.error("Error loading products:",e)}})}searchProducts(){return T(this,null,function*(){let e=this.productSearch.trim().toLowerCase();if(e.length<2){this.searchResults=[],this.showSearchResults=!1;return}try{let i=q(this.firestore,`stores/${this.storeId}/products`),t=re(i,se("nameKeywords","array-contains",e),ce(10)),o=yield H(t),s=re(i,se("sku","==",this.productSearch.toUpperCase()),ce(5)),c=yield H(s),x=new Map;o.docs.forEach(_=>{let P=_.data();x.set(_.id,this.attachSizeOptions(L({id:_.id},P)))}),c.docs.forEach(_=>{let P=_.data();x.set(_.id,this.attachSizeOptions(L({id:_.id},P)))}),this.searchResults=Array.from(x.values()),this.showSearchResults=this.searchResults.length>0}catch(i){console.error("Search error:",i),this.searchResults=[],this.showSearchResults=!1}})}addProductFromSearch(e){this.addProductToOrder(e),this.productSearch="",this.showSearchResults=!1,this.productSearchInput?.nativeElement?.focus()}buildSizeOptions(e){let i=Array.isArray(e.sizes)?e.sizes:[],t=Number(e.price??0),o=i.filter(f=>Number(f?.inventory??0)>0);o.length||(o=i);let s=[...o].sort((f,y)=>this.getSizeIndex(f.label)-this.getSizeIndex(y.label)),c=3,x=[];if(e.setConfig?.enabled&&Array.isArray(e.setConfig.setLabels)&&e.setConfig.setLabels.length>0){let f=e.setConfig.setLabels.filter(y=>s.some(h=>h.label===y));f.length>0&&x.push(f)}else{let f=[];for(let y=0;y<s.length;y++){let h=s[y].label;if(!h)continue;let V=this.getSizeIndex(h),E=f.length?this.getSizeIndex(f[f.length-1]):null;!f.length||V!==Number.MAX_SAFE_INTEGER&&E!==null&&V===E+1?f.push(h):(f.length>=c&&x.push([...f]),f=[h])}f.length>=c&&x.push([...f])}let _=new Set(x.flat()),P=[],Z=f=>{let y=i.find(h=>h.label===f);return Number(y?.price??t)};return x.forEach((f,y)=>{let h=f.reduce((V,E)=>V+Z(E),0);e.setConfig?.enabled&&e.setConfig?.pricePerSet>0&&(h=Number(e.setConfig.pricePerSet)),P.push({id:`set-${f.join("|")}-${y}`,label:f.length>1?`${f[0]}-${f[f.length-1]}`:f[0],type:"set",sizes:f,price:h})}),s.forEach((f,y)=>{let h=f.label;!h||_.has(h)||P.push({id:`single-${h}-${y}`,label:h,type:"single",sizes:[h],price:Number(f.price??t)})}),P.length||i.forEach((f,y)=>{let h=f?.label||`Size-${y+1}`;P.push({id:`single-${h}-${y}`,label:h,type:"single",sizes:[h],price:Number(f?.price??t)})}),P}getSelectedOption(e){return e.sizeOptions.find(i=>i.id===e.selectedOptionId)}onSizeOptionChange(e){let i=this.getSelectedOption(e);i&&(e.price=i.price,e.total=e.price*e.qty,this.calculateTotals())}addProductWithOption(e,i,t){e.stopPropagation(),this.addProductToOrder(i,t)}addProductToOrder(e,i){let o=this.attachSizeOptions(e)._sizeOptions||[];if(!o.length){this.toast.show("Product out of stock","error");return}let s=i&&o.find(_=>_.id===i.id)||o[0],c=s.price??e.price??0,x=this.orderItems.find(_=>_.productId===e.id&&_.selectedOptionId===s.id);x?(x.qty+=1,x.total=x.price*x.qty):this.orderItems.push({productId:e.id,name:e.name||"Unknown",sku:e.sku||"",sizeOptions:o,selectedOptionId:s.id,qty:1,price:c,total:c,photo:e.photos?.[0]||""}),this.calculateTotals()}updateQuantity(e,i){e.qty=Math.max(1,e.qty+i),e.total=e.price*e.qty,this.calculateTotals()}removeItem(e){this.orderItems=this.orderItems.filter(i=>i!==e),this.calculateTotals()}loadCategories(){return T(this,null,function*(){try{let e=q(this.firestore,`stores/${this.storeId}/category`),i=yield H(e);this.categories=i.docs.map(t=>L({id:t.id},t.data()))}catch(e){console.error("Error loading categories:",e)}})}loadCollections(){return T(this,null,function*(){try{let e=q(this.firestore,`stores/${this.storeId}/collections`),i=yield H(e);this.collections=i.docs.map(t=>L({id:t.id},t.data()))}catch(e){console.error("Error loading collections:",e)}})}filterByCategories(){this.selectedFilter="categories",this.filteredProducts=this.allProducts}filterByCollections(){this.selectedFilter="collections",this.filteredProducts=this.allProducts}calculateTotals(){let e=0,i=0,t=0;for(let o of this.orderItems){let s=this.getSelectedOption(o),c=s?.type==="set"&&s?.sizes?.length?s.sizes.length:1,x=Ue(o.total,o.price,this.pricingMode,c);this.pricingMode==="inclusive"?(e+=x.baseAmount,i+=x.gstAmount,t+=o.total):(e+=o.total,i+=x.gstAmount,t+=x.totalWithGst||o.total)}if(this.totals.subtotal=Math.round(e*100)/100,this.totals.tax=Math.round(i*100)/100,this.shippingSettings?.enabled){let o=this.shippingSettings.tiers||[],s=0,c=this.pricingMode==="inclusive"?t:this.totals.subtotal;for(let x of o)if(c>=x.min&&(!x.max||c<=x.max)){s=x.rate||0;break}s===0&&this.shippingSettings.applyDefaultIfNoTier&&(s=this.shippingSettings.defaultRate||0),this.totals.shipping=s}else this.totals.shipping=0;this.totals.total=Math.round((e+i+this.totals.shipping)*100)/100,this.recalculateCreditNoteAdjustment(),this.showPaymentModal&&this.calculateChange()}calculateCGST(){let e=this.storeProfile?.state||this.storeInfo?.state||"",i=this.selectedCustomer?.state||"";return e&&i&&e.toLowerCase()===i.toLowerCase()?this.totals.tax/2:0}calculateSGST(){let e=this.storeProfile?.state||this.storeInfo?.state||"",i=this.selectedCustomer?.state||"";return e&&i&&e.toLowerCase()===i.toLowerCase()?this.totals.tax/2:0}calculateIGST(){let e=this.storeProfile?.state||this.storeInfo?.state||"",i=this.selectedCustomer?.state||"";return e&&i&&e.toLowerCase()!==i.toLowerCase()?this.totals.tax:0}getPayableTotal(){return Math.max(0,this.totals.total-this.creditNoteDeduction)}recalculateCreditNoteAdjustment(){if(this.appliedCreditNotes.length===0){this.creditNoteDeduction=0;return}let e=this.totals.total,i=0;for(let t of this.appliedCreditNotes){let o=Number(t.amount||0),s=Math.min(o,e);t.deductionAmount=s,i+=s,e=Math.max(0,e-s)}this.creditNoteDeduction=i,this.appliedCreditNotes=this.appliedCreditNotes.filter(t=>t.deductionAmount>0)}applyCreditNote(){return T(this,null,function*(){if(!this.selectedCustomer){this.toast.show("Select a customer first","error");return}let e=this.creditNoteInput.trim().toUpperCase();if(!e){this.creditNoteError="Enter credit note number";return}if(this.appliedCreditNotes.some(i=>i.id===e)){this.creditNoteError="Credit note already applied";return}try{this.creditNoteLookupLoading=!0,this.creditNoteError="";let i=yield this.fetchCreditNoteDetails(e);if(!i){this.creditNoteError="Credit note not found";return}let{noteData:t,noteRef:o}=i,s=L({id:e,refPath:o.path,deductionAmount:0},t);this.appliedCreditNotes.push(s),this.creditNoteInput="",this.recalculateCreditNoteAdjustment(),this.calculateChange(),this.toast.show(`Credit note ${e} applied`,"success")}catch(i){console.error("Credit note lookup failed:",i),this.creditNoteError="Unable to apply credit note"}finally{this.creditNoteLookupLoading=!1}})}removeCreditNote(e){e!==void 0&&e>=0&&e<this.appliedCreditNotes.length?this.appliedCreditNotes.splice(e,1):this.appliedCreditNotes=[],this.creditNoteInput="",this.recalculateCreditNoteAdjustment(),this.creditNoteError="",this.calculateChange()}resetCreditNote(e=!1){if(e){this.removeCreditNote();return}this.appliedCreditNotes.length>0&&this.recalculateCreditNoteAdjustment()}fetchCreditNoteDetails(e){return T(this,null,function*(){let i=R(this.firestore,`stores/${this.storeId}/creditNotes/${e}`),t=yield U(i);if(!t.exists()){let c=yield this.findLegacyCreditNote(e);if(!c)return null;yield Ie(i,K(L({},c),{status:"issued",redeemedAmount:0,redeemedAt:null,redeemedOrderId:null,redeemedOrderNumber:null,redeemedBy:null}),{merge:!0}),t=yield U(i)}let o=t.data();if(o.status&&o.status!=="issued")return this.creditNoteError="Credit note already used or invalid",null;let s=o.customerId||o.customer?.id||null;return s&&this.selectedCustomer&&s!==this.selectedCustomer.id?(this.creditNoteError="Credit note belongs to another customer",null):{noteRef:i,noteData:o}})}findLegacyCreditNote(e){return T(this,null,function*(){if(!this.selectedCustomer)return null;let i=q(this.firestore,`stores/${this.storeId}/orders`),t=re(i,se("customerId","==",this.selectedCustomer.id),Me("createdAt","desc"),ce(25)),o=yield H(t);for(let s of o.docs){let c=s.data(),_=(c.creditNotes||[]).find(P=>P.id===e);if(_)return K(L({},_),{orderId:s.id,orderNumber:c.orderNumber||s.id,storeId:this.storeId,customerId:c.customerId||this.selectedCustomer.id,amount:_.amount||_.returnTotal||0,subtotal:_.subtotal||_.returnSubtotal||0,tax:_.tax||{cgst:0,sgst:0,igst:0,total:0},items:_.items||[],notes:_.notes||"",issuedBy:_.issuedBy||"system",createdAt:_.createdAt||ee.now()})}return null})}openPaymentModal(){if(this.orderItems.length===0){this.toast.show("Please add products to order","error");return}this.showPaymentModal=!0,this.cashAmount=this.getPayableTotal(),this.calculateChange()}calculateChange(){let e=this.getPayableTotal();this.paymentMethod==="cash"&&this.cashAmount>=e?this.change=Math.round((this.cashAmount-e)*100)/100:this.change=0,this.cashAmount&&(this.cashAmount=Math.round(this.cashAmount*100)/100)}toggleMultiplePayment(e){let i=this.multiplePayments.find(t=>t.method===e);if(i)if(i.enabled=!i.enabled,!i.enabled)i.amount=0;else{let t=this.multiplePayments.filter(c=>c.enabled).length,o=this.calculateMultiplePaymentTotal(),s=this.getPayableTotal()-o;t===1?i.amount=this.getPayableTotal():(t===2&&s>0,i.amount=0)}}calculateMultiplePaymentTotal(){return this.multiplePayments.filter(e=>e.enabled).reduce((e,i)=>e+(i.amount||0),0)}getMaxAmountForPayment(e){let i=this.multiplePayments.find(o=>o.method===e);if(!i||!i.enabled)return 0;let t=this.multiplePayments.filter(o=>o.enabled&&o.method!==e).reduce((o,s)=>o+(s.amount||0),0);return Math.max(0,this.getPayableTotal()-t)}roundPaymentAmount(e){e.amount!==null&&e.amount!==void 0?e.amount=Math.round(e.amount*100)/100:e.amount=0}onMultiplePaymentAmountChange(e){let i=this.multiplePayments.find(s=>s.method===e);if(!i||!i.enabled)return;i.amount!==null&&i.amount!==void 0&&(i.amount=Math.round(i.amount*100)/100);let t=this.multiplePayments.filter(s=>s.enabled&&s.method!==e);if(t.length===0)return;let o=i.amount||0;if(t.length===1){let s=t[0];if(s.amount>=this.getPayableTotal()-.01)s.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let c=Math.max(0,this.getPayableTotal()-o);s.amount=Math.round(c*100)/100}}else{let s=t[0];if(s.amount>=this.getPayableTotal()-.01)s.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let c=Math.max(0,this.getPayableTotal()-o);s.amount=Math.round(c*100)/100}for(let c=1;c<t.length;c++)t[c].amount=0}}getRemainingMultiplePayment(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,this.getPayableTotal()-e)}getMultiplePaymentChange(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,e-this.getPayableTotal())}isMultiplePaymentValid(){let e=this.calculateMultiplePaymentTotal();return this.multiplePayments.some(t=>t.enabled)&&e>=this.getPayableTotal()}getMultiplePaymentMethodString(){return`Multiple (${this.multiplePayments.filter(i=>i.enabled&&i.amount>0).map(i=>`${i.method.charAt(0).toUpperCase()+i.method.slice(1)}: \u20B9${i.amount.toFixed(2)}`).join(", ")})`}processPayment(){return T(this,null,function*(){if(this.paymentMethod==="multiple"&&!this.isMultiplePaymentValid()){this.toast.show("Total payment amount must equal or exceed the order total","error");return}let e=this.getPayableTotal();if(this.paymentMethod==="cash"&&this.cashAmount<e){this.toast.show("Insufficient cash amount","error");return}if(!this.selectedCustomer){this.toast.show("Please select a customer","error");return}this.loading=!0;let i=this.appliedCreditNotes,t=this.creditNoteDeduction;try{let o=yield this.authService.getCurrentUserId();if(!o)throw new Error("User not authenticated");let s=Math.round(this.totals.total*100)/100,c={channel:"POS",paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,pricingMode:this.pricingMode,status:this.status==="publish"?"Completed":"Draft",createdAt:ee.now(),firstName:this.selectedCustomer.firstName||"",lastName:this.selectedCustomer.lastName||"",email:this.selectedCustomer.email||"",phone:this.selectedCustomer.phone||"",address:this.selectedCustomer.address||"",apartment:this.selectedCustomer.apartment||"",landmark:this.selectedCustomer.landmark||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||"",customerId:this.selectedCustomer.id,items:this.orderItems.map(h=>{let V=this.getSelectedOption(h),E=V?.type==="set"&&V?.sizes?.length?V.sizes.length:1;return{id:h.productId,productId:h.productId,name:h.name,quantity:h.qty,unitPrice:h.price,total:h.total,selectedSize:V?.label||"",selectedSizes:V?.sizes||[],isSet:V?.type==="set",pieceCount:E,photos:[h.photo].filter(Boolean)}}),subtotal:this.totals.subtotal,discount:0,shipping:this.totals.shipping,tax:{cgst:0,sgst:0,igst:this.totals.tax,total:this.totals.tax},total:s,originalTotal:s,balance:e,invoiceFormat:this.invoiceFormat,payments:[]};if(i.length>0){c.creditNoteAdjustment={creditNoteIds:i.map(h=>h.id),creditNoteAmount:t,originalTotal:s,appliedAt:ee.now()};for(let h of i)h.deductionAmount>0&&c.payments.push({amount:h.deductionAmount,mode:"credit-note",creditNoteId:h.id,createdAt:ee.now()})}let x=this.generateOrderNumber();c.orderNumber=x;let _="",P=i.map(h=>R(this.firestore,h.refPath||`stores/${this.storeId}/creditNotes/${h.id}`)),Z=[],f=[],y=[];yield Ee(this.firestore,h=>T(this,null,function*(){let V=[],E=[];for(let w of this.orderItems){let D=R(this.firestore,`stores/${this.storeId}/products/${w.productId}`);V.push(D);let O=yield h.get(D);E.push({ref:D,snap:O,item:w})}for(let w=0;w<P.length;w++){let D=P[w],O=yield h.get(D);if(!O.exists())throw new Error(`Credit note ${i[w].id} not found`);let W=O.data();if(W.status&&W.status!=="issued")throw new Error(`Credit note ${i[w].id} already used or void`);let ne=W.customerId||W.customer?.id||null;if(ne&&ne!==this.selectedCustomer.id)throw new Error(`Credit note ${i[w].id} belongs to another customer`);if(Z.push(O),W.orderId){let te=R(this.firestore,`stores/${this.storeId}/orders/${W.orderId}`);f.push(te);let Y=yield h.get(te);y.push(Y)}else f.push(null),y.push(null)}let Q=R(q(this.firestore,`stores/${this.storeId}/orders`));_=Q.id,h.set(Q,c);for(let{ref:w,snap:D,item:O}of E)if(D.exists()){let ne=D.data()?.sizes||[],te=this.getSelectedOption(O),Y=ne.map(ae=>te?.sizes?.includes(ae.label)?K(L({},ae),{inventory:Math.max(0,(ae.inventory||0)-O.qty)}):ae);h.update(w,{sizes:Y})}let oe=ee.now();for(let w=0;w<P.length;w++){let D=P[w],O=i[w],W=O.deductionAmount||0;if(h.update(D,{status:"redeemed",redeemedAt:oe,redeemedOrderId:_,redeemedOrderNumber:x,redeemedAmount:W,redeemedBy:o}),f[w]&&y[w]?.exists()){let te=(y[w].data().creditNotes||[]).map(Y=>Y.id===O.id?K(L({},Y),{status:"redeemed",redeemedAt:oe,redeemedOrderId:_,redeemedOrderNumber:x,redeemedAmount:W,redeemedBy:o}):Y);h.update(f[w],{creditNotes:te})}}})),this.toast.show("Order saved successfully!","success");try{let h={name:`${this.selectedCustomer.firstName||""} ${this.selectedCustomer.lastName||""}`.trim(),phone:this.selectedCustomer.phone||"",email:this.selectedCustomer.email||"",address:this.selectedCustomer.address||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||"",gstin:this.selectedCustomer.gstin||""},V={orderId:_,orderNumber:x,date:new Date,customer:h,items:this.orderItems.map(E=>{let Q=this.getSelectedOption(E),oe=Q?.type==="set"&&Q?.sizes?.length?Q.sizes.length:1,w=qe(E.price,oe)*100;return{name:E.name,sku:E.sku,size:Q?.label||"",hsn:"621142",quantity:E.qty,unitPrice:E.price,total:E.total,taxRate:w,pieceCount:oe,isSet:Q?.type==="set"}}),subtotal:this.totals.subtotal,shipping:this.totals.shipping,tax:this.totals.tax,total:s,paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,storeName:this.storeInfo?.name||this.storeProfile?.brandName||"Store",storeAddress:this.storeInfo?.address||this.storeProfile?.address||"",storePhone:this.storeInfo?.phone||this.storeProfile?.contactNo||"",storeEmail:this.storeInfo?.email||this.storeProfile?.email||"",storeLogo:this.storeCustomisation?.logo||"",storeGstin:this.storeProfile?.gstNo||"",storeState:this.storeProfile?.state||this.storeInfo?.state||"",storeStateCode:this.storeProfile?.stateCode||"",bankName:this.storeProfile?.bankName||"",bankAccount:this.storeProfile?.bankAccount||"",bankIfsc:this.storeProfile?.bankIfsc||"",bankBranch:this.storeProfile?.bankBranch||"",cgst:this.calculateCGST(),sgst:this.calculateSGST(),igst:this.calculateIGST()};V.customer.gstin=this.selectedCustomer.gstin||"",yield this.invoiceService.downloadInvoice(V,this.invoiceFormat,this.storeId)}catch(h){console.error("Invoice download error:",h),this.toast.show("Order saved but invoice download failed","error")}this.orderItems=[],this.selectedCustomer=null,this.customerSearch="",this.removeCreditNote(),this.calculateTotals(),this.showPaymentModal=!1}catch(o){console.error("Payment error:",o);let s="Failed to process payment";o.message?s=o.message:o.code&&(s=`Error: ${o.code}`),this.toast.show(s,"error")}finally{this.loading=!1}})}saveAndPrint(){this.status="publish",this.openPaymentModal()}multiplePay(){this.paymentMethod="multiple",this.multiplePayments.forEach(e=>{e.enabled=!1,e.amount=0}),this.openPaymentModal()}cashPay(){this.paymentMethod="cash",this.openPaymentModal()}getTruncatedTitle(e){if(!e)return"";let i=e.trim().split(/\s+/);return i.length<=2?e:i.slice(0,2).join(" ")+"..."}static \u0275fac=function(i){return new(i||a)(J(Pe),J(de),J(Xe),J(Ge),J(Te),J(Ze))};static \u0275cmp=he({type:a,selectors:[["app-pos"]],viewQuery:function(i,t){if(i&1&&fe(ot,5),i&2){let o;xe(o=be())&&(t.productSearchInput=o.first)}},hostBindings:function(i,t){i&1&&b("click",function(s){return t.handleClickOutside(s)},!1,ge)},standalone:!0,features:[_e],decls:111,vars:43,consts:[["productSearchInput",""],[1,"pos-container"],[1,"pos-layout"],[1,"pos-left-panel"],[1,"add-product-section"],[1,"search-box"],[1,"bi","bi-search"],["type","text","placeholder","Search product name / SKU / scan bar code",1,"form-control",3,"ngModelChange","input","ngModel"],[1,"bi","bi-upc-scan","barcode-icon"],[1,"search-results"],[1,"form-row"],[1,"form-group"],[1,"customer-dropdown"],["type","text","placeholder","Select customer",1,"form-control",3,"ngModelChange","input","focus","ngModel"],[1,"btn","btn-success","btn-sm",3,"click"],[1,"bi","bi-plus-lg"],[1,"customer-dropdown-menu"],[1,"form-control",3,"ngModelChange","ngModel"],["value","draft"],["value","publish"],["value","format1"],["value","format2"],["value","format3"],[1,"order-summary"],[1,"order-table"],[1,"payment-summary"],[1,"d-flex","justify-content-between","align-items-center","mb-2"],[1,"m-0"],[1,"badge"],[1,"summary-row"],["class","credit-note-section",4,"ngIf"],[1,"summary-row","credit-note-row"],[1,"summary-row","total-row"],[1,"action-buttons"],[1,"btn","btn-success","btn-lg",3,"click","disabled"],[1,"bi","bi-check-circle"],[1,"btn","btn-primary","btn-lg",3,"click","disabled"],[1,"bi","bi-credit-card"],[1,"btn","btn-secondary","btn-lg",3,"click","disabled"],[1,"bi","bi-cash-coin"],[1,"pos-right-panel"],[1,"filter-buttons"],[1,"btn","btn-success",3,"click"],[1,"products-grid"],[1,"empty-state"],[1,"modal-overlay"],[1,"search-result-item"],[1,"search-result-item",3,"click"],["alt","",1,"result-image",3,"src"],[1,"result-info"],[1,"result-name"],[1,"result-sku"],[1,"result-price"],[1,"customer-item"],[1,"customer-item",3,"click"],[1,"customer-name"],[1,"customer-contact"],["colspan","6",1,"text-center","text-muted"],[1,"product-cell"],["alt","",1,"product-thumb",3,"src"],[1,"product-name"],[1,"product-sku"],[1,"form-control","form-control-sm",3,"ngModelChange","change","ngModel"],[3,"value"],[1,"quantity-controls"],[1,"btn","btn-sm",3,"click"],[1,"btn","btn-sm","btn-danger",3,"click"],[1,"bi","bi-x"],[1,"credit-note-section"],[1,"form-label"],[1,"credit-note-input"],["type","text","placeholder","Enter credit note number",1,"form-control",3,"ngModelChange","keyup.enter","ngModel","disabled"],[1,"btn","btn-outline-primary",3,"click","disabled"],[1,"text-danger","small","mt-1"],[1,"applied-credit-notes","mt-2"],[1,"applied-note-item","d-flex","justify-content-between","align-items-center","mb-1","p-2","bg-light","rounded"],[1,"small"],[1,"text-success","fw-semibold"],[1,"text-muted","ms-2"],["title","Remove credit note",1,"btn","btn-sm","btn-outline-danger",3,"click"],[1,"product-card"],[1,"product-card",3,"click"],["alt","",1,"product-image",3,"src"],[1,"product-code"],[1,"product-description"],[1,"size-chip-row"],[1,"size-chip",3,"set"],[1,"size-chip",3,"click"],[1,"modal-overlay",3,"click"],[1,"modal-content",3,"click"],[1,"modal-header"],[1,"btn-close",3,"click"],[1,"modal-body"],[3,"ngSubmit"],[1,"row","g-3"],[1,"col-md-6"],["type","text","name","firstName","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","lastName",1,"form-control",3,"ngModelChange","ngModel"],["type","tel","name","phone","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","email","name","email","required","",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-12"],["type","text","name","address",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-md-4"],["type","text","name","city",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","state",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","pin",1,"form-control",3,"ngModelChange","ngModel"],[1,"modal-actions","mt-3"],["type","button",1,"btn","btn-secondary",3,"click"],["type","submit",1,"btn","btn-success",3,"disabled"],[1,"modal-content","payment-modal",3,"click"],[1,"payment-total"],[1,"small","text-muted"],[1,"payment-methods"],[1,"payment-options"],[1,"bi","bi-cash"],[1,"bi","bi-phone"],[1,"bi","bi-wallet"],[1,"cash-payment"],[1,"multiple-payment"],[1,"modal-actions"],[1,"btn","btn-secondary",3,"click"],["type","number","placeholder","Enter amount",1,"form-control","form-control-lg",3,"ngModelChange","input","ngModel"],[1,"change-amount"],[1,"multiple-payment-methods"],[1,"multiple-payment-item"],[1,"multiple-payment-summary"],[1,"summary-row","change-row"],[1,"summary-row","remaining-row"],[1,"payment-checkbox"],["type","checkbox",3,"change","id","checked"],[1,"payment-method-label",3,"for"],[1,"payment-amount-input"],["type","number","placeholder","Enter amount","min","0","step","0.01",1,"form-control",3,"ngModelChange","input","blur","ngModel"]],template:function(i,t){if(i&1){let o=A();n(0,"div",1)(1,"div",2)(2,"div",3)(3,"div",4)(4,"div",5),S(5,"i",6),n(6,"input",7,0),N("ngModelChange",function(c){return m(o),k(t.productSearch,c)||(t.productSearch=c),u(c)}),b("input",function(){return m(o),u(t.searchProducts())}),r(),S(8,"i",8),r(),F(9,at,3,0,"div",9),r(),n(10,"div",10)(11,"div",11)(12,"label"),d(13,"Customer"),r(),n(14,"div",12)(15,"input",13),N("ngModelChange",function(c){return m(o),k(t.customerSearch,c)||(t.customerSearch=c),u(c)}),b("input",function(){return m(o),u(t.filterCustomers())})("focus",function(){return m(o),u(t.filterCustomers())}),r(),n(16,"button",14),b("click",function(){return m(o),u(t.openAddCustomerModal())}),S(17,"i",15),r(),F(18,dt,3,0,"div",16),r()(),n(19,"div",11)(20,"label"),d(21,"Status"),r(),n(22,"select",17),N("ngModelChange",function(c){return m(o),k(t.status,c)||(t.status=c),u(c)}),n(23,"option",18),d(24,"Draft"),r(),n(25,"option",19),d(26,"Publish"),r()()(),n(27,"div",11)(28,"label"),d(29,"Invoice Format"),r(),n(30,"select",17),N("ngModelChange",function(c){return m(o),k(t.invoiceFormat,c)||(t.invoiceFormat=c),u(c)}),n(31,"option",20),d(32,"Format 1 (Classic) \u2B50 Default"),r(),n(33,"option",21),d(34,"Format 2 (Modern)"),r(),n(35,"option",22),d(36,"Format 3 (Compact)"),r()()()(),n(37,"div",23)(38,"h6"),d(39,"Order Summary"),r(),n(40,"table",24)(41,"thead")(42,"tr")(43,"th"),d(44,"PRODUCT"),r(),n(45,"th"),d(46,"SIZES"),r(),n(47,"th"),d(48,"QTY"),r(),n(49,"th"),d(50,"PRICE"),r(),n(51,"th"),d(52,"TOTAL"),r(),S(53,"th"),r()(),n(54,"tbody"),F(55,ct,3,0,"tr")(56,ut,2,0),r()()(),n(57,"div",25)(58,"div",26)(59,"h6",27),d(60,"Payment Summary"),r(),n(61,"span",28),d(62),M(63,"titlecase"),r()(),n(64,"div",29)(65,"span"),d(66),r(),n(67,"span"),d(68),M(69,"number"),r()(),n(70,"div",29)(71,"span"),d(72,"Shipping:"),r(),n(73,"span"),d(74),M(75,"number"),r()(),n(76,"div",29)(77,"span"),d(78,"Tax:"),r(),n(79,"span"),d(80),M(81,"number"),r()(),F(82,xt,9,6,"div",30)(83,bt,6,4,"div",31),n(84,"div",32)(85,"span"),d(86,"Payable Total:"),r(),n(87,"span"),d(88),M(89,"number"),r()()(),n(90,"div",33)(91,"button",34),b("click",function(){return m(o),u(t.saveAndPrint())}),S(92,"i",35),d(93," Save & Print "),r(),n(94,"button",36),b("click",function(){return m(o),u(t.multiplePay())}),S(95,"i",37),d(96," Multiple Pay "),r(),n(97,"button",38),b("click",function(){return m(o),u(t.cashPay())}),S(98,"i",39),d(99," Cash "),r()()(),n(100,"div",40)(101,"div",41)(102,"button",42),b("click",function(){return m(o),u(t.filterByCategories())}),d(103," All Categories "),r(),n(104,"button",42),b("click",function(){return m(o),u(t.filterByCollections())}),d(105," All Collections "),r()(),n(106,"div",43),F(107,_t,3,0,"div",44)(108,vt,2,0),r()()()(),F(109,St,47,10,"div",45)(110,Lt,37,29,"div",45)}i&2&&(l(6),I("ngModel",t.productSearch),l(3),v(t.showSearchResults&&t.searchResults.length>0?9:-1),l(6),I("ngModel",t.customerSearch),l(3),v(t.showCustomerDropdown&&t.customers.length>0?18:-1),l(4),I("ngModel",t.status),l(8),I("ngModel",t.invoiceFormat),l(25),v(t.orderItems.length===0?55:56),l(6),j("bg-success",t.pricingMode==="inclusive")("bg-primary",t.pricingMode==="exclusive"),l(),C(" GST ",ye(63,29,t.pricingMode)," "),l(4),C("Subtotal (",t.pricingMode==="inclusive"?"Tax Incl.":"Tax Excl.","):"),l(2),C("\u20B9",z(69,31,t.totals.subtotal,"1.2-2"),""),l(6),C("\u20B9",z(75,34,t.totals.shipping,"1.2-2"),""),l(6),C("\u20B9",z(81,37,t.totals.tax,"1.2-2"),""),l(2),$("ngIf",t.selectedCustomer),l(),v(t.creditNoteDeduction>0?83:-1),l(5),C("\u20B9",z(89,40,t.getPayableTotal(),"1.2-2"),""),l(3),$("disabled",t.orderItems.length===0||t.loading),l(3),$("disabled",t.orderItems.length===0||t.loading),l(3),$("disabled",t.orderItems.length===0||t.loading),l(5),j("active",t.selectedFilter==="categories"),l(2),j("active",t.selectedFilter==="collections"),l(3),v(t.filteredProducts.length===0?107:108),l(2),v(t.showAddCustomerModal?109:-1),l(),v(t.showPaymentModal?110:-1))},dependencies:[Se,Ce,ve,we,je,Ae,Oe,Be,ke,Le,Re,Ne,ze,We,De,Fe,Ve],styles:[`.pos-container{height:calc(100vh - 60px);background:#f5f5f5;padding:1rem;overflow:hidden}.pos-layout{display:grid;grid-template-columns:1.5fr 1fr;gap:1rem;height:100%}.pos-left-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.add-product-section{margin-bottom:1.5rem;position:relative}.search-box{display:flex;gap:.5rem;align-items:center;position:relative}.search-box i:first-child{position:absolute;left:12px;color:#666;z-index:1}.search-box .barcode-icon{position:absolute;right:12px;color:#666;z-index:1;font-size:1.1rem;cursor:pointer}.search-box .barcode-icon:hover{color:#28a745}.search-box input{flex:1;padding-left:35px;padding-right:40px}.search-results{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:300px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.search-result-item{display:flex;align-items:center;padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.search-result-item:hover{background:#f8f9fa}.search-result-item:last-child{border-bottom:none}.result-image{width:50px;height:50px;object-fit:cover;border-radius:4px;margin-right:.75rem}.result-info{flex:1}.result-name{font-weight:500;margin-bottom:.25rem}.result-sku{font-size:.85rem;color:#666;margin-bottom:.25rem}.result-price{font-weight:600;color:#28a745}.form-row{display:grid;grid-template-columns:2fr 1fr 1fr;gap:1rem;margin-bottom:1.5rem}.form-group{position:relative}.form-group label{font-size:.85rem;font-weight:500;margin-bottom:.25rem;display:block;color:#333}.customer-dropdown{position:relative;display:flex;gap:.25rem}.customer-dropdown-menu{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:200px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.customer-item{padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.customer-item:hover{background:#f8f9fa}.customer-item:last-child{border-bottom:none}.customer-name{font-weight:500;margin-bottom:.25rem}.customer-contact{font-size:.85rem;color:#666}.order-summary{flex:1;margin-bottom:1.5rem;overflow-y:auto;overflow-x:hidden;min-width:0;min-height:200px}.order-summary h6{font-weight:600;margin-bottom:1rem;color:#333}.order-table{width:100%;border-collapse:collapse;font-size:.9rem;table-layout:fixed;min-width:0}.order-table thead{background:#f8f9fa;position:sticky;top:0}.order-table th{padding:.5rem;text-align:left;font-weight:600;font-size:.8rem;color:#666;border-bottom:2px solid #dee2e6;white-space:nowrap}.order-table th:nth-child(1){width:35%}.order-table th:nth-child(2){width:15%}.order-table th:nth-child(3){width:12%}.order-table th:nth-child(4){width:13%}.order-table th:nth-child(5){width:15%}.order-table th:nth-child(6){width:10%}.order-table td{padding:.5rem;border-bottom:1px solid #f0f0f0;vertical-align:middle;word-wrap:break-word;overflow:hidden;text-overflow:ellipsis;max-width:0}.order-table td:nth-child(1){overflow:hidden;max-width:0}.order-table td select{width:100%;max-width:100%;font-size:.8rem;padding:.25rem}.product-cell{display:flex;align-items:center;gap:.5rem;min-width:0;max-width:100%}.product-cell>div{flex:1;min-width:0;max-width:100%;overflow:hidden}.product-thumb{width:40px;height:40px;object-fit:cover;border-radius:4px;flex-shrink:0}.product-name{font-weight:500;font-size:.85rem;margin-bottom:.25rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:100%;display:block}.product-sku{font-size:.75rem;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;max-width:100%}.quantity-controls{display:flex;align-items:center;gap:.5rem}.quantity-controls button{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center}.payment-summary{background:#f8f9fa;padding:1rem;border-radius:4px;margin-bottom:1.5rem}.payment-summary h6{font-weight:600;margin-bottom:.75rem;color:#333}.summary-row{display:flex;justify-content:space-between;padding:.5rem 0;font-size:.9rem}.total-row{border-top:2px solid #dee2e6;margin-top:.5rem;padding-top:.75rem;font-weight:700;font-size:1.1rem;color:#28a745}.action-buttons{display:flex;gap:.75rem}.action-buttons .btn{flex:1;padding:.75rem;font-weight:600}.pos-right-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.filter-buttons{display:flex;gap:.75rem;margin-bottom:1.5rem}.filter-buttons .btn{flex:1;padding:.75rem;font-weight:600}.filter-buttons .btn.active{background:#28a745;border-color:#28a745;color:#fff}.products-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:1rem;flex:1}.product-card{cursor:pointer;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;transition:transform .2s,box-shadow .2s}.product-card:hover{transform:translateY(-2px);box-shadow:0 4px 12px #00000026}.product-image{width:100%;height:120px;object-fit:cover}.product-code{padding:.5rem;font-size:.85rem;font-weight:600;color:#333;background:#f8f9fa}.product-description{padding:.5rem;font-size:.85rem;color:#666;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.size-chip-row{display:flex;flex-wrap:wrap;gap:6px;padding:.5rem;padding-top:0}.size-chip{border:1px solid #d0d7de;background:#fff;border-radius:999px;font-size:12px;padding:2px 10px;cursor:pointer;transition:all .2s ease;line-height:1.4}.size-chip.set{font-size:8px;border-color:#0d6efd;color:#0d6efd;font-weight:600;background:#e7f1ff}.size-chip:hover{border-color:#0d6efd;color:#0d6efd}.empty-state{text-align:center;padding:3rem;color:#999}.modal-overlay{position:fixed;inset:0;background:#00000080;display:flex;align-items:center;justify-content:center;z-index:2000}.modal-content{background:#fff;border-radius:8px;width:90%;max-width:600px;max-height:90vh;overflow-y:auto;box-shadow:0 4px 20px #0000004d}.modal-header{display:flex;justify-content:space-between;align-items:center;padding:1.5rem;border-bottom:1px solid #e0e0e0}.modal-header h5{margin:0;font-weight:600}.btn-close{background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;width:30px;height:30px;display:flex;align-items:center;justify-content:center;padding:0}.btn-close:hover{color:#333}.modal-body{padding:1.5rem}.payment-modal{max-width:500px}.payment-total{text-align:center;padding:1.5rem;background:#f8f9fa;border-radius:4px;margin-bottom:1.5rem}.payment-total h3{margin:0;color:#28a745;font-size:2rem}.payment-methods{margin-bottom:1.5rem}.payment-options{display:grid;grid-template-columns:repeat(2,1fr);gap:.75rem;margin-top:.75rem}.payment-options button{padding:1rem;font-size:1rem;display:flex;flex-direction:column;align-items:center;gap:.5rem}.payment-options button.active{background:#007bff;color:#fff;border-color:#007bff}.payment-options button.disabled{opacity:.5;cursor:not-allowed;pointer-events:none}.cash-payment{margin-bottom:1.5rem}.change-amount{margin-top:.75rem;padding:.75rem;background:#d4edda;border-radius:4px;text-align:center;color:#155724}.multiple-payment{margin-bottom:1.5rem}.multiple-payment-methods{display:flex;flex-direction:column;gap:1rem;margin-top:.75rem}.multiple-payment-item{display:flex;align-items:center;gap:1rem;padding:.75rem;border:1px solid #e0e0e0;border-radius:8px;background:#f8f9fa}.payment-checkbox{display:flex;align-items:center;flex:1;min-width:150px}.payment-checkbox input[type=checkbox]{width:18px;height:18px;margin-right:.75rem;cursor:pointer}.payment-method-label{display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:500;-webkit-user-select:none;user-select:none}.payment-amount-input{flex:1;max-width:200px;position:relative}.payment-amount-input input{width:100%}.payment-amount-input input.is-invalid{border-color:#dc3545;background-color:#fff5f5}.payment-amount-input .invalid-feedback{position:absolute;top:100%;left:0;width:100%;margin-top:.25rem;font-size:.875rem;color:#dc3545;background:#fff;padding:.25rem .5rem;border-radius:4px;box-shadow:0 2px 4px #0000001a;z-index:10}.multiple-payment-summary{margin-top:1.5rem;padding:1rem;background:#f8f9fa;border-radius:8px;border:1px solid #e0e0e0}.summary-row{display:flex;justify-content:space-between;align-items:center;padding:.5rem 0;font-size:.95rem}.summary-row:not(:last-child){border-bottom:1px solid #e0e0e0}.summary-row strong{font-size:1.1rem;color:#333}.change-row{color:#155724;background:#d4edda;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.remaining-row{color:#856404;background:#fff3cd;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.modal-actions{display:flex;gap:.75rem;justify-content:flex-end}@media (max-width: 1200px){.pos-layout{grid-template-columns:1fr;grid-template-rows:auto 1fr}.pos-right-panel{max-height:400px}}@media (max-width: 768px){.form-row{grid-template-columns:1fr}.action-buttons{flex-direction:column}.products-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}
`],encapsulation:2})}return a})();var Jt=[{path:"",component:Ye,data:{title:"Point of Sale",breadcrumb:[{label:"POS",link:""}]}}];export{Jt as posRoutes};
