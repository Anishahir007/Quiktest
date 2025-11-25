import{a as Re}from"./chunk-JE4SLKSH.js";import{a as De}from"./chunk-2BA5NIYY.js";import{a as Qe}from"./chunk-P6KQUN7B.js";import"./chunk-FK6H3RFT.js";import{a as We}from"./chunk-K4ZXUVCT.js";import{A as ee,B as de,C as l,D as O,Da as ge,Gb as U,H as k,Hb as ye,J as C,Ja as fe,Kb as Ce,L,La as xe,Lb as A,N as x,Nb as B,Ob as H,P as ce,Pa as _e,Pb as W,Q as j,R as q,Ra as be,Rb as ie,S as n,T as r,Tb as we,U as b,Ub as K,Vb as ve,X as $,Xb as Pe,Y as g,Z as c,_b as Z,aa as me,ba as pe,bc as Se,ca as ue,cc as Me,dc as Te,ea as s,ec as Ee,fa as z,fc as Ie,ga as w,gc as ke,ha as te,hc as Ne,j as se,jc as Ve,ka as P,kc as $e,la as S,lc as Fe,ma as M,na as he,nc as ze,o as le,oc as Ae,s as m,sc as Be,t as p,ua as T,wa as E}from"./chunk-O5S42MUH.js";import{a as V,b as R,e as Ue,g as v}from"./chunk-RA2WU32H.js";var Oe=Ue(Qe());var Le=(()=>{class a{downloadInvoice(e,i){return v(this,null,function*(){let t=this.getInvoiceTemplate(e,i),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=t,document.body.appendChild(o);try{yield new Promise(Q=>setTimeout(Q,100));let d=yield(0,Oe.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),u=new Re("p","mm","a4"),I=u.internal.pageSize.getWidth(),f=d.height*I/d.width,_=d.toDataURL("image/png");u.addImage(_,"PNG",0,0,I,f,"","FAST");let Y=`Invoice-${e.orderNumber||e.orderId}-${new Date().getTime()}.pdf`;u.save(Y),document.body.removeChild(o)}catch(d){console.error("Error generating PDF:",d),this.printInvoice(e,i),document.body.removeChild(o)}})}printInvoice(e,i){let t=this.getInvoiceTemplate(e,i),o=window.open("","_blank");if(!o){alert("Please allow popups to print invoice");return}o.document.write(t),o.document.close(),o.onload=()=>{setTimeout(()=>{o.print()},250)}}getInvoiceTemplate(e,i){switch(i){case"format1":return this.getFormat1Template(e);case"format2":return this.getFormat2Template(e);case"format3":return this.getFormat3Template(e);default:return this.getFormat1Template(e)}}getFormat1Template(e){return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; }
    .invoice-container { max-width: 800px; margin: 0 auto; background: white; }
    .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 20px; margin-bottom: 20px; }
    .header h1 { font-size: 24px; margin-bottom: 10px; }
    .header p { color: #666; }
    .info-section { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .info-box { flex: 1; }
    .info-box h3 { font-size: 14px; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
    .info-box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table th, table td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
    table th { background: #f5f5f5; font-weight: bold; }
    .text-right { text-align: right; }
    .totals { margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 8px 0; }
    .total-row.final { border-top: 2px solid #333; font-weight: bold; font-size: 16px; margin-top: 10px; }
    .footer { margin-top: 30px; text-align: center; color: #666; font-size: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <h1>INVOICE</h1>
      <p>${e.storeName||"Store"}</p>
      <p>Invoice #: ${e.orderNumber||e.orderId}</p>
      <p>Date: ${this.formatDate(e.date)}</p>
    </div>
    
    <div class="info-section">
      <div class="info-box">
        <h3>Bill To:</h3>
        <p><strong>${e.customer.name}</strong></p>
        ${e.customer.phone?`<p>Phone: ${e.customer.phone}</p>`:""}
        ${e.customer.email?`<p>Email: ${e.customer.email}</p>`:""}
        ${e.customer.address?`<p>${e.customer.address}</p>`:""}
        ${e.customer.city?`<p>${e.customer.city}, ${e.customer.state||""} ${e.customer.pin||""}</p>`:""}
      </div>
      ${e.storeAddress?`
      <div class="info-box">
        <h3>From:</h3>
        <p><strong>${e.storeName||"Store"}</strong></p>
        <p>${e.storeAddress}</p>
        ${e.storePhone?`<p>Phone: ${e.storePhone}</p>`:""}
        ${e.storeEmail?`<p>Email: ${e.storeEmail}</p>`:""}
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
        ${e.items.map(i=>`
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
    
    <div class="totals">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${e.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>\u20B9${e.shipping.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Tax:</span>
        <span>\u20B9${e.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>Total:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment Method: ${e.paymentMethod}</p>
      <p>Thank you for your business!</p>
    </div>
  </div>
</body>
</html>
    `}getFormat2Template(e){return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 30px; font-size: 13px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 40px; box-shadow: 0 0 20px rgba(0,0,0,0.1); }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #28a745; padding-bottom: 20px; margin-bottom: 30px; }
    .header-left h1 { font-size: 32px; color: #28a745; margin-bottom: 5px; }
    .header-left p { color: #666; font-size: 14px; }
    .header-right { text-align: right; }
    .invoice-number { font-size: 18px; font-weight: bold; color: #333; }
    .invoice-date { color: #666; margin-top: 5px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
    .info-box { background: #f8f9fa; padding: 15px; border-radius: 5px; }
    .info-box h3 { font-size: 14px; color: #28a745; margin-bottom: 10px; text-transform: uppercase; }
    .info-box p { margin: 5px 0; color: #333; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table thead { background: #28a745; color: white; }
    table th, table td { padding: 12px; text-align: left; }
    table th { font-weight: 600; }
    table tbody tr:nth-child(even) { background: #f8f9fa; }
    table tbody tr:hover { background: #e9ecef; }
    .text-right { text-align: right; }
    .totals-box { background: #f8f9fa; padding: 20px; border-radius: 5px; margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #dee2e6; }
    .total-row.final { border-top: 2px solid #28a745; border-bottom: none; font-weight: bold; font-size: 18px; color: #28a745; margin-top: 10px; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 2px solid #dee2e6; text-align: center; color: #666; }
    .payment-badge { display: inline-block; background: #28a745; color: white; padding: 5px 15px; border-radius: 20px; font-size: 12px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <div class="header-left">
        <h1>INVOICE</h1>
        <p>${e.storeName||"Store Name"}</p>
        ${e.storeAddress?`<p style="font-size: 12px;">${e.storeAddress}</p>`:""}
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
      ${e.storeAddress?`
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
        ${e.items.map((i,t)=>`
          <tr>
            <td>${t+1}</td>
            <td>${i.name}</td>
            <td>${i.sku||"-"}</td>
            <td>${i.size||"-"}</td>
            <td class="text-right">${i.quantity}</td>
            <td class="text-right">\u20B9${i.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>\u20B9${i.total.toFixed(2)}</strong></td>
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
      <div class="total-row">
        <span>Tax (GST):</span>
        <span>\u20B9${e.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <div class="payment-badge">Paid via ${e.paymentMethod}</div>
      <p style="margin-top: 20px;">Thank you for your purchase! We appreciate your business.</p>
      <p style="font-size: 11px; margin-top: 10px;">This is a computer-generated invoice. No signature required.</p>
    </div>
  </div>
</body>
</html>
    `}getFormat3Template(e){return`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${e.orderNumber||e.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Courier New', monospace; padding: 15px; font-size: 11px; }
    .invoice-container { max-width: 300px; margin: 0 auto; }
    .header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px; }
    .header h1 { font-size: 16px; margin-bottom: 5px; }
    .header p { font-size: 9px; }
    .info { margin-bottom: 10px; }
    .info p { margin: 2px 0; font-size: 10px; }
    .divider { border-top: 1px dashed #000; margin: 10px 0; }
    table { width: 100%; font-size: 10px; }
    table td { padding: 3px 0; }
    .item-row { border-bottom: 1px dotted #ccc; }
    .text-right { text-align: right; }
    .totals { margin-top: 10px; }
    .total-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 10px; }
    .total-row.final { border-top: 1px solid #000; font-weight: bold; margin-top: 5px; padding-top: 5px; }
    .footer { margin-top: 15px; text-align: center; font-size: 9px; border-top: 1px dashed #000; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <h1>${e.storeName||"STORE"}</h1>
      <p>INVOICE</p>
      <p>#${e.orderNumber||e.orderId}</p>
      <p>${this.formatDate(e.date)}</p>
    </div>
    
    <div class="info">
      <p><strong>Customer:</strong> ${e.customer.name}</p>
      ${e.customer.phone?`<p>Phone: ${e.customer.phone}</p>`:""}
      ${e.customer.address?`<p>${e.customer.address}</p>`:""}
      ${e.customer.city?`<p>${e.customer.city}, ${e.customer.state||""}</p>`:""}
    </div>
    
    <div class="divider"></div>
    
    <table>
      <tbody>
        ${e.items.map(i=>`
          <tr class="item-row">
            <td>
              ${i.name}<br>
              <small>${i.sku||""} ${i.size?"| Size: "+i.size:""}</small>
            </td>
            <td class="text-right">
              ${i.quantity} x \u20B9${i.unitPrice.toFixed(2)}<br>
              <strong>\u20B9${i.total.toFixed(2)}</strong>
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    
    <div class="divider"></div>
    
    <div class="totals">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>\u20B9${e.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>\u20B9${e.shipping.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Tax:</span>
        <span>\u20B9${e.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>TOTAL:</span>
        <span>\u20B9${e.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment: ${e.paymentMethod}</p>
      <p>Thank You!</p>
    </div>
  </div>
</body>
</html>
    `}formatDate(e){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(e)}static \u0275fac=function(i){return new(i||a)};static \u0275prov=se({token:a,factory:a.\u0275fac,providedIn:"root"})}return a})();var Ye=["productSearchInput"],ne=(a,h)=>h.id,Ke=(a,h)=>h.productId+h.selectedSize,Ze=(a,h)=>h.method;function Je(a,h){if(a&1){let e=$();n(0,"div",44),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.addProductFromSearch(t))}),b(1,"img",45),n(2,"div",46)(3,"div",47),s(4),r(),n(5,"div",48),s(6),r(),n(7,"div",49),s(8),r()()()}if(a&2){let e=h.$implicit;l(),C("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",ee),l(3),z(e.name),l(2),w("SKU: ",e.sku,""),l(2),w("\u20B9",e.price,"")}}function Xe(a,h){if(a&1&&(n(0,"div",9),j(1,Je,9,4,"div",43,ne),r()),a&2){let e=c();l(),q(e.searchResults)}}function et(a,h){if(a&1){let e=$();n(0,"div",51),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.selectCustomer(t))}),n(1,"div",52),s(2),r(),n(3,"div",53),s(4),r()()}if(a&2){let e=h.$implicit;l(2),z(e.fullName),l(2),te("",e.phone," | ",e.email,"")}}function tt(a,h){if(a&1&&(n(0,"div",16),j(1,et,5,3,"div",50,ne),r()),a&2){let e=c();l(),q(e.customers)}}function it(a,h){a&1&&(n(0,"tr")(1,"td",54),s(2,"No items in cart"),r()())}function ot(a,h){if(a&1&&(n(0,"option",60),s(1),r()),a&2){let e=h.$implicit;C("value",e),l(),z(e)}}function nt(a,h){if(a&1){let e=$();n(0,"tr")(1,"td")(2,"div",55),b(3,"img",56),n(4,"div")(5,"div",57),s(6),r(),n(7,"div",58),s(8),r()()()(),n(9,"td")(10,"select",59),M("ngModelChange",function(t){let o=m(e).$implicit;return S(o.selectedSize,t)||(o.selectedSize=t),p(t)}),g("change",function(){m(e);let t=c(2);return p(t.calculateTotals())}),j(11,ot,2,2,"option",60,ce),r()(),n(13,"td")(14,"div",61)(15,"button",62),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.updateQuantity(t,-1))}),s(16,"-"),r(),n(17,"span"),s(18),r(),n(19,"button",62),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.updateQuantity(t,1))}),s(20,"+"),r()()(),n(21,"td"),s(22),T(23,"number"),r(),n(24,"td"),s(25),T(26,"number"),r(),n(27,"td")(28,"button",63),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.removeItem(t))}),b(29,"i",64),r()()()}if(a&2){let e=h.$implicit;l(3),C("src",e.photo||"/assets/placeholder.png",ee),l(3),z(e.name),l(2),z(e.sku),l(2),P("ngModel",e.selectedSize),l(),q(e.sizes),l(7),z(e.qty),l(4),w("\u20B9",E(23,7,e.price,"1.2-2"),""),l(3),w("\u20B9",E(26,10,e.total,"1.2-2"),"")}}function rt(a,h){if(a&1&&j(0,nt,30,13,"tr",null,Ke),a&2){let e=c();q(e.orderItems)}}function at(a,h){if(a&1){let e=$();n(0,"button",73),g("click",function(){m(e);let t=c(2);return p(t.removeCreditNote())}),s(1,"Remove"),r()}}function st(a,h){if(a&1&&(n(0,"div",71),s(1),r()),a&2){let e=c(2);l(),z(e.creditNoteError)}}function lt(a,h){if(a&1&&(n(0,"div",72),s(1),T(2,"number"),r()),a&2){let e=c(2);l(),te(" Applied ",e.appliedCreditNote.id," (\u20B9",E(2,2,e.creditNoteDeduction,"1.2-2"),") ")}}function dt(a,h){if(a&1){let e=$();n(0,"div",65)(1,"label",66),s(2,"Credit Note"),r(),n(3,"div",67)(4,"input",68),M("ngModelChange",function(t){m(e);let o=c();return S(o.creditNoteInput,t)||(o.creditNoteInput=t),p(t)}),r(),n(5,"button",69),g("click",function(){m(e);let t=c();return p(t.applyCreditNote())}),s(6),r(),k(7,at,2,0,"button",70),r(),k(8,st,2,1,"div",71)(9,lt,3,5,"div",72),r()}if(a&2){let e=c();l(4),P("ngModel",e.creditNoteInput),C("disabled",e.creditNoteLookupLoading),l(),C("disabled",e.creditNoteLookupLoading),l(),w(" ",e.creditNoteLookupLoading?"Checking...":"Apply"," "),l(),x(e.appliedCreditNote?7:-1),l(),x(e.creditNoteError?8:-1),l(),x(e.appliedCreditNote&&!e.creditNoteError?9:-1)}}function ct(a,h){if(a&1&&(n(0,"div",28)(1,"span"),s(2,"Credit Note:"),r(),n(3,"span"),s(4),T(5,"number"),r()()),a&2){let e=c();l(4),w("- \u20B9",E(5,1,e.creditNoteDeduction,"1.2-2"),"")}}function mt(a,h){a&1&&(n(0,"div",41)(1,"p"),s(2,"No products available"),r()())}function pt(a,h){if(a&1){let e=$();n(0,"div",75),g("click",function(){let t=m(e).$implicit,o=c(2);return p(o.addProductToOrder(t))}),b(1,"img",76),n(2,"div",77),s(3),r(),n(4,"div",78),s(5),r()()}if(a&2){let e=h.$implicit;l(),C("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",ee),l(2),z(e.sku),l(2),z(e.name)}}function ut(a,h){if(a&1&&j(0,pt,6,3,"div",74,ne),a&2){let e=c();q(e.filteredProducts)}}function ht(a,h){if(a&1){let e=$();n(0,"div",79),g("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),n(1,"div",80),g("click",function(t){return m(e),p(t.stopPropagation())}),n(2,"div",81)(3,"h5"),s(4,"Add New Customer"),r(),n(5,"button",82),g("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),s(6,"\xD7"),r()(),n(7,"div",83)(8,"form",84),g("ngSubmit",function(){m(e);let t=c();return p(t.saveNewCustomer())}),n(9,"div",85)(10,"div",86)(11,"label",66),s(12,"First Name *"),r(),n(13,"input",87),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.firstName,t)||(o.newCustomer.firstName=t),p(t)}),r()(),n(14,"div",86)(15,"label",66),s(16,"Last Name"),r(),n(17,"input",88),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.lastName,t)||(o.newCustomer.lastName=t),p(t)}),r()(),n(18,"div",86)(19,"label",66),s(20,"Phone *"),r(),n(21,"input",89),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.phone,t)||(o.newCustomer.phone=t),p(t)}),r()(),n(22,"div",86)(23,"label",66),s(24,"Email *"),r(),n(25,"input",90),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.email,t)||(o.newCustomer.email=t),p(t)}),r()(),n(26,"div",91)(27,"label",66),s(28,"Address"),r(),n(29,"input",92),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.address,t)||(o.newCustomer.address=t),p(t)}),r()(),n(30,"div",93)(31,"label",66),s(32,"City"),r(),n(33,"input",94),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.city,t)||(o.newCustomer.city=t),p(t)}),r()(),n(34,"div",93)(35,"label",66),s(36,"State"),r(),n(37,"input",95),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.state,t)||(o.newCustomer.state=t),p(t)}),r()(),n(38,"div",93)(39,"label",66),s(40,"PIN"),r(),n(41,"input",96),M("ngModelChange",function(t){m(e);let o=c();return S(o.newCustomer.pin,t)||(o.newCustomer.pin=t),p(t)}),r()()(),n(42,"div",97)(43,"button",98),g("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),s(44,"Cancel"),r(),n(45,"button",99),s(46),r()()()()()()}if(a&2){let e=c();l(13),P("ngModel",e.newCustomer.firstName),l(4),P("ngModel",e.newCustomer.lastName),l(4),P("ngModel",e.newCustomer.phone),l(4),P("ngModel",e.newCustomer.email),l(4),P("ngModel",e.newCustomer.address),l(4),P("ngModel",e.newCustomer.city),l(4),P("ngModel",e.newCustomer.state),l(4),P("ngModel",e.newCustomer.pin),l(4),C("disabled",e.loading),l(),w(" ",e.loading?"Saving...":"Save Customer"," ")}}function gt(a,h){if(a&1&&(n(0,"div",102),s(1),T(2,"number"),T(3,"number"),r()),a&2){let e=c(2);l(),te(" Original \u20B9",E(2,2,e.totals.total,"1.2-2")," \u2212 Credit Note \u20B9",E(3,5,e.creditNoteDeduction,"1.2-2")," ")}}function ft(a,h){if(a&1&&(n(0,"div",113)(1,"strong"),s(2),T(3,"number"),r()()),a&2){let e=c(3);l(2),w("Change: \u20B9",E(3,1,e.change,"1.2-2"),"")}}function xt(a,h){if(a&1){let e=$();n(0,"div",108)(1,"label",66),s(2,"Cash Received"),r(),n(3,"input",112),M("ngModelChange",function(t){m(e);let o=c(2);return S(o.cashAmount,t)||(o.cashAmount=t),p(t)}),g("input",function(){m(e);let t=c(2);return p(t.calculateChange())}),r(),k(4,ft,4,4,"div",113),r()}if(a&2){let e=c(2);l(3),P("ngModel",e.cashAmount),l(),x(e.change>0?4:-1)}}function _t(a,h){a&1&&(b(0,"i",105),s(1," Cash "))}function bt(a,h){a&1&&(b(0,"i",34),s(1," Card "))}function yt(a,h){a&1&&(b(0,"i",106),s(1," UPI "))}function Ct(a,h){a&1&&(b(0,"i",107),s(1," Wallet "))}function wt(a,h){if(a&1){let e=$();n(0,"div",122)(1,"input",123),M("ngModelChange",function(t){m(e);let o=c().$implicit;return S(o.amount,t)||(o.amount=t),p(t)}),g("input",function(){m(e);let t=c().$implicit,o=c(3);return p(o.onMultiplePaymentAmountChange(t.method))})("blur",function(){m(e);let t=c().$implicit,o=c(3);return p(o.roundPaymentAmount(t))}),r()()}if(a&2){let e=c().$implicit;l(),P("ngModel",e.amount)}}function vt(a,h){if(a&1){let e=$();n(0,"div",115)(1,"div",119)(2,"input",120),g("change",function(){let t=m(e).$implicit,o=c(3);return p(o.toggleMultiplePayment(t.method))}),r(),n(3,"label",121),k(4,_t,2,0)(5,bt,2,0)(6,yt,2,0)(7,Ct,2,0),r()(),k(8,wt,2,1,"div",122),r()}if(a&2){let e=h.$implicit;l(2),C("id","payment-"+e.method)("checked",e.enabled),l(),C("for","payment-"+e.method),l(),x(e.method==="cash"?4:-1),l(),x(e.method==="card"?5:-1),l(),x(e.method==="upi"?6:-1),l(),x(e.method==="wallet"?7:-1),l(),x(e.enabled?8:-1)}}function Pt(a,h){if(a&1&&(n(0,"div",117)(1,"span"),s(2,"Change:"),r(),n(3,"strong"),s(4),T(5,"number"),r()()),a&2){let e=c(3);l(4),w("\u20B9",E(5,1,e.getMultiplePaymentChange(),"1.2-2"),"")}}function St(a,h){if(a&1&&(n(0,"div",118)(1,"span"),s(2,"Remaining:"),r(),n(3,"strong"),s(4),T(5,"number"),r()()),a&2){let e=c(3);l(4),w("\u20B9",E(5,1,e.getRemainingMultiplePayment(),"1.2-2"),"")}}function Mt(a,h){if(a&1&&(n(0,"div",109)(1,"label",66),s(2,"Select Payment Methods"),r(),n(3,"div",114),j(4,vt,9,8,"div",115,Ze),r(),n(6,"div",116)(7,"div",26)(8,"span"),s(9,"Total Paid:"),r(),n(10,"strong"),s(11),T(12,"number"),r()(),n(13,"div",26)(14,"span"),s(15,"Order Total:"),r(),n(16,"strong"),s(17),T(18,"number"),r()(),k(19,Pt,6,4,"div",117)(20,St,6,4,"div",118),r()()),a&2){let e=c(2);l(4),q(e.multiplePayments),l(7),w("\u20B9",E(12,4,e.calculateMultiplePaymentTotal(),"1.2-2"),""),l(6),w("\u20B9",E(18,7,e.getPayableTotal(),"1.2-2"),""),l(2),x(e.getMultiplePaymentChange()>0?19:-1),l(),x(e.getRemainingMultiplePayment()>0?20:-1)}}function Tt(a,h){if(a&1){let e=$();n(0,"div",79),g("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),n(1,"div",100),g("click",function(t){return m(e),p(t.stopPropagation())}),n(2,"div",81)(3,"h5"),s(4,"Process Payment"),r(),n(5,"button",82),g("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),s(6,"\xD7"),r()(),n(7,"div",83)(8,"div",101)(9,"h3"),s(10),T(11,"number"),r(),k(12,gt,4,8,"div",102),r(),n(13,"div",103)(14,"label",66),s(15,"Payment Method"),r(),n(16,"div",104)(17,"button",69),g("click",function(){m(e);let t=c();return t.paymentMethod="cash",p(t.calculateChange())}),b(18,"i",105),s(19," Cash "),r(),n(20,"button",69),g("click",function(){m(e);let t=c();return t.paymentMethod="card",p(t.calculateChange())}),b(21,"i",34),s(22," Card "),r(),n(23,"button",69),g("click",function(){m(e);let t=c();return t.paymentMethod="upi",p(t.calculateChange())}),b(24,"i",106),s(25," UPI "),r(),n(26,"button",69),g("click",function(){m(e);let t=c();return t.paymentMethod="wallet",p(t.calculateChange())}),b(27,"i",107),s(28," Wallet "),r()()(),k(29,xt,5,2,"div",108)(30,Mt,21,10,"div",109),n(31,"div",110)(32,"button",111),g("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),s(33,"Cancel"),r(),n(34,"button",31),g("click",function(){m(e);let t=c();return p(t.processPayment())}),b(35,"i",32),s(36),r()()()()()}if(a&2){let e=c();l(10),w("Total: \u20B9",E(11,26,e.getPayableTotal(),"1.2-2"),""),l(2),x(e.creditNoteDeduction>0?12:-1),l(5),L("active",e.paymentMethod==="cash")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),L("active",e.paymentMethod==="card")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),L("active",e.paymentMethod==="upi")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),L("active",e.paymentMethod==="wallet")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),x(e.paymentMethod==="cash"?29:-1),l(),x(e.paymentMethod==="multiple"?30:-1),l(4),C("disabled",e.loading||e.paymentMethod==="cash"&&e.cashAmount<e.getPayableTotal()||e.paymentMethod==="multiple"&&!e.isMultiplePaymentValid()),l(2),w(" ",e.loading?"Processing...":"Complete Payment"," ")}}var je=(()=>{class a{route;firestore;toast;authService;router;invoiceService;productSearchInput;storeId="";loading=!1;productSearch="";searchResults=[];showSearchResults=!1;customers=[];selectedCustomer=null;customerSearch="";showCustomerDropdown=!1;showAddCustomerModal=!1;status="publish";invoiceFormat="format1";orderItems=[];totals={subtotal:0,shipping:0,tax:0,total:0};creditNoteInput="";appliedCreditNote=null;creditNoteError="";creditNoteDeduction=0;creditNoteLookupLoading=!1;allProducts=[];filteredProducts=[];selectedFilter="all";categories=[];collections=[];shippingSettings=null;taxSettings=null;pricingMode="inclusive";storeInfo=null;showPaymentModal=!1;paymentMethod="cash";cashAmount=0;change=0;multiplePayments=[{method:"cash",amount:0,enabled:!1},{method:"card",amount:0,enabled:!1},{method:"upi",amount:0,enabled:!1},{method:"wallet",amount:0,enabled:!1}];newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""};constructor(e,i,t,o,d,u){this.route=e,this.firestore=i,this.toast=t,this.authService=o,this.router=d,this.invoiceService=u}ngOnInit(){return v(this,null,function*(){let e=this.route.parent?.parent?.snapshot.paramMap.get("slug");if(!e){this.router.navigate(["/not-found"]);return}this.storeId=e,yield Promise.all([this.loadCustomers(),this.loadProducts(),this.loadCategories(),this.loadCollections(),this.loadSettings(),this.loadStoreInfo()])})}handleClickOutside(e){let i=e.target;!i.closest(".customer-dropdown")&&!i.closest(".search-results")&&(this.showCustomerDropdown=!1,this.showSearchResults=!1)}loadSettings(){return v(this,null,function*(){try{let e=B(this.firestore,`stores/${this.storeId}/settings/shipping`),i=yield H(e);i.exists()&&(this.shippingSettings=i.data());let t=B(this.firestore,`stores/${this.storeId}/settings/customisation`),o=yield H(t);if(o.exists()){let d=o.data();this.pricingMode=d.pricingMode||"inclusive"}}catch(e){console.error("Error loading settings:",e)}})}loadStoreInfo(){return v(this,null,function*(){try{let e=B(this.firestore,`stores/${this.storeId}`),i=yield H(e);i.exists()&&(this.storeInfo=i.data())}catch(e){console.error("Error loading store info:",e)}})}generateOrderNumber(){let e=Date.now(),i=Math.floor(Math.random()*1e3);return`ORD-${e}-${i}`}loadCustomers(){return v(this,null,function*(){try{let e=A(this.firestore,`stores/${this.storeId}/customers`),i=yield W(e);this.customers=i.docs.map(t=>R(V({id:t.id},t.data()),{fullName:`${t.data().firstName||""} ${t.data().lastName||""}`.trim()}))}catch(e){console.error("Error loading customers:",e)}})}filterCustomers(){if(!this.customerSearch){this.showCustomerDropdown=!1;return}this.showCustomerDropdown=!0}selectCustomer(e){this.selectedCustomer=e,this.customerSearch=e.fullName,this.showCustomerDropdown=!1,this.resetCreditNote(!0)}openAddCustomerModal(){this.showAddCustomerModal=!0}closeAddCustomerModal(){this.showAddCustomerModal=!1,this.newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""}}saveNewCustomer(){return v(this,null,function*(){if(!this.newCustomer.firstName||!this.newCustomer.phone||!this.newCustomer.email){this.toast.show("Please fill all required fields","error");return}this.loading=!0;try{let e=A(this.firestore,`stores/${this.storeId}/customers`);yield Ce(e,R(V({},this.newCustomer),{createdAt:U.now()})),this.toast.show("Customer added successfully","success"),yield this.loadCustomers(),this.closeAddCustomerModal()}catch(e){console.error("Error saving customer:",e),this.toast.show("Failed to save customer","error")}finally{this.loading=!1}})}loadProducts(){return v(this,null,function*(){try{let e=A(this.firestore,`stores/${this.storeId}/products`),i=K(e,Z("activeStatus","==",!0)),t=yield W(i);this.allProducts=t.docs.map(o=>V({id:o.id},o.data())),this.filteredProducts=this.allProducts}catch(e){console.error("Error loading products:",e)}})}searchProducts(){return v(this,null,function*(){let e=this.productSearch.trim().toLowerCase();if(e.length<2){this.searchResults=[],this.showSearchResults=!1;return}try{let i=A(this.firestore,`stores/${this.storeId}/products`),t=K(i,Z("nameKeywords","array-contains",e),ie(10)),o=yield W(t),d=K(i,Z("sku","==",this.productSearch.toUpperCase()),ie(5)),u=yield W(d),I=new Map;o.docs.forEach(f=>{let _=f.data();I.set(f.id,V({id:f.id},_))}),u.docs.forEach(f=>{let _=f.data();I.set(f.id,V({id:f.id},_))}),this.searchResults=Array.from(I.values()),this.showSearchResults=this.searchResults.length>0}catch(i){console.error("Search error:",i),this.searchResults=[],this.showSearchResults=!1}})}addProductFromSearch(e){this.addProductToOrder(e),this.productSearch="",this.showSearchResults=!1,this.productSearchInput?.nativeElement?.focus()}addProductToOrder(e,i){let o=(e.sizes||[]).filter(_=>(_.inventory||0)>0);if(o.length===0){this.toast.show("Product out of stock","error");return}let d=i||o[0].label,u=o.find(_=>_.label===d);if(!u||(u.inventory||0)<=0){this.toast.show("Selected size out of stock","error");return}let I=u.price??e.price??0,f=this.orderItems.find(_=>_.productId===e.id&&_.selectedSize===d);f?(f.qty+=1,f.total=f.price*f.qty):this.orderItems.push({productId:e.id,name:e.name||"Unknown",sku:e.sku||"",sizes:o.map(_=>_.label),selectedSize:d,qty:1,price:I,total:I,photo:e.photos?.[0]||""}),this.calculateTotals()}updateQuantity(e,i){e.qty=Math.max(1,e.qty+i),e.total=e.price*e.qty,this.calculateTotals()}removeItem(e){this.orderItems=this.orderItems.filter(i=>i!==e),this.calculateTotals()}loadCategories(){return v(this,null,function*(){try{let e=A(this.firestore,`stores/${this.storeId}/category`),i=yield W(e);this.categories=i.docs.map(t=>V({id:t.id},t.data()))}catch(e){console.error("Error loading categories:",e)}})}loadCollections(){return v(this,null,function*(){try{let e=A(this.firestore,`stores/${this.storeId}/collections`),i=yield W(e);this.collections=i.docs.map(t=>V({id:t.id},t.data()))}catch(e){console.error("Error loading collections:",e)}})}filterByCategories(){this.selectedFilter="categories",this.filteredProducts=this.allProducts}filterByCollections(){this.selectedFilter="collections",this.filteredProducts=this.allProducts}calculateTotals(){if(this.totals.subtotal=this.orderItems.reduce((e,i)=>e+i.total,0),this.shippingSettings?.enabled){let e=this.shippingSettings.tiers||[],i=0;for(let t of e)if(this.totals.subtotal>=t.min&&(!t.max||this.totals.subtotal<=t.max)){i=t.rate||0;break}i===0&&this.shippingSettings.applyDefaultIfNoTier&&(i=this.shippingSettings.defaultRate||0),this.totals.shipping=i}else this.totals.shipping=0;this.totals.tax=this.totals.subtotal*.18,this.totals.total=this.totals.subtotal+this.totals.shipping+this.totals.tax,this.recalculateCreditNoteAdjustment(),this.showPaymentModal&&this.calculateChange()}getPayableTotal(){return Math.max(0,this.totals.total-this.creditNoteDeduction)}recalculateCreditNoteAdjustment(){if(!this.appliedCreditNote){this.creditNoteDeduction=0;return}let e=Number(this.appliedCreditNote.amount||0),i=Math.min(e,this.totals.total);this.creditNoteDeduction=Math.max(0,i),this.creditNoteDeduction===0&&(this.appliedCreditNote=null,this.creditNoteInput="")}applyCreditNote(){return v(this,null,function*(){if(!this.selectedCustomer){this.toast.show("Select a customer first","error");return}let e=this.creditNoteInput.trim().toUpperCase();if(!e){this.creditNoteError="Enter credit note number";return}try{this.creditNoteLookupLoading=!0,this.creditNoteError="";let i=yield this.fetchCreditNoteDetails(e);if(!i){this.creditNoteError="Credit note not found";return}let{noteData:t,noteRef:o}=i;this.appliedCreditNote=V({id:e,refPath:o.path},t),this.recalculateCreditNoteAdjustment(),this.calculateChange(),this.toast.show(`Credit note ${e} applied`,"success")}catch(i){console.error("Credit note lookup failed:",i),this.creditNoteError="Unable to apply credit note"}finally{this.creditNoteLookupLoading=!1}})}removeCreditNote(){this.appliedCreditNote=null,this.creditNoteInput="",this.creditNoteDeduction=0,this.creditNoteError="",this.calculateChange()}resetCreditNote(e=!1){if(e){this.removeCreditNote();return}this.appliedCreditNote&&this.recalculateCreditNoteAdjustment()}fetchCreditNoteDetails(e){return v(this,null,function*(){let i=B(this.firestore,`stores/${this.storeId}/creditNotes/${e}`),t=yield H(i);if(!t.exists()){let u=yield this.findLegacyCreditNote(e);if(!u)return null;yield Pe(i,R(V({},u),{status:"issued",redeemedAmount:0,redeemedAt:null,redeemedOrderId:null,redeemedOrderNumber:null,redeemedBy:null}),{merge:!0}),t=yield H(i)}let o=t.data();if(o.status&&o.status!=="issued")return this.creditNoteError="Credit note already used or invalid",null;let d=o.customerId||o.customer?.id||null;return d&&this.selectedCustomer&&d!==this.selectedCustomer.id?(this.creditNoteError="Credit note belongs to another customer",null):{noteRef:i,noteData:o}})}findLegacyCreditNote(e){return v(this,null,function*(){if(!this.selectedCustomer)return null;let i=A(this.firestore,`stores/${this.storeId}/orders`),t=K(i,Z("customerId","==",this.selectedCustomer.id),we("createdAt","desc"),ie(25)),o=yield W(t);for(let d of o.docs){let u=d.data(),f=(u.creditNotes||[]).find(_=>_.id===e);if(f)return R(V({},f),{orderId:d.id,orderNumber:u.orderNumber||d.id,storeId:this.storeId,customerId:u.customerId||this.selectedCustomer.id,amount:f.amount||f.returnTotal||0,subtotal:f.subtotal||f.returnSubtotal||0,tax:f.tax||{cgst:0,sgst:0,igst:0,total:0},items:f.items||[],notes:f.notes||"",issuedBy:f.issuedBy||"system",createdAt:f.createdAt||U.now()})}return null})}openPaymentModal(){if(this.orderItems.length===0){this.toast.show("Please add products to order","error");return}this.showPaymentModal=!0,this.cashAmount=this.getPayableTotal(),this.calculateChange()}calculateChange(){let e=this.getPayableTotal();this.paymentMethod==="cash"&&this.cashAmount>=e?this.change=Math.round((this.cashAmount-e)*100)/100:this.change=0,this.cashAmount&&(this.cashAmount=Math.round(this.cashAmount*100)/100)}toggleMultiplePayment(e){let i=this.multiplePayments.find(t=>t.method===e);if(i)if(i.enabled=!i.enabled,!i.enabled)i.amount=0;else{let t=this.multiplePayments.filter(u=>u.enabled).length,o=this.calculateMultiplePaymentTotal(),d=this.getPayableTotal()-o;t===1?i.amount=this.getPayableTotal():(t===2&&d>0,i.amount=0)}}calculateMultiplePaymentTotal(){return this.multiplePayments.filter(e=>e.enabled).reduce((e,i)=>e+(i.amount||0),0)}getMaxAmountForPayment(e){let i=this.multiplePayments.find(o=>o.method===e);if(!i||!i.enabled)return 0;let t=this.multiplePayments.filter(o=>o.enabled&&o.method!==e).reduce((o,d)=>o+(d.amount||0),0);return Math.max(0,this.getPayableTotal()-t)}roundPaymentAmount(e){e.amount!==null&&e.amount!==void 0?e.amount=Math.round(e.amount*100)/100:e.amount=0}onMultiplePaymentAmountChange(e){let i=this.multiplePayments.find(d=>d.method===e);if(!i||!i.enabled)return;i.amount!==null&&i.amount!==void 0&&(i.amount=Math.round(i.amount*100)/100);let t=this.multiplePayments.filter(d=>d.enabled&&d.method!==e);if(t.length===0)return;let o=i.amount||0;if(t.length===1){let d=t[0];if(d.amount>=this.getPayableTotal()-.01)d.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let u=Math.max(0,this.getPayableTotal()-o);d.amount=Math.round(u*100)/100}}else{let d=t[0];if(d.amount>=this.getPayableTotal()-.01)d.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let u=Math.max(0,this.getPayableTotal()-o);d.amount=Math.round(u*100)/100}for(let u=1;u<t.length;u++)t[u].amount=0}}getRemainingMultiplePayment(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,this.getPayableTotal()-e)}getMultiplePaymentChange(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,e-this.getPayableTotal())}isMultiplePaymentValid(){let e=this.calculateMultiplePaymentTotal();return this.multiplePayments.some(t=>t.enabled)&&e>=this.getPayableTotal()}getMultiplePaymentMethodString(){return`Multiple (${this.multiplePayments.filter(i=>i.enabled&&i.amount>0).map(i=>`${i.method.charAt(0).toUpperCase()+i.method.slice(1)}: \u20B9${i.amount.toFixed(2)}`).join(", ")})`}processPayment(){return v(this,null,function*(){if(this.paymentMethod==="multiple"&&!this.isMultiplePaymentValid()){this.toast.show("Total payment amount must equal or exceed the order total","error");return}let e=this.getPayableTotal();if(this.paymentMethod==="cash"&&this.cashAmount<e){this.toast.show("Insufficient cash amount","error");return}if(!this.selectedCustomer){this.toast.show("Please select a customer","error");return}this.loading=!0;let i=this.appliedCreditNote,t=this.creditNoteDeduction;try{let o=yield this.authService.getCurrentUserId();if(!o)throw new Error("User not authenticated");let d=Math.round(this.totals.total*100)/100,u={channel:"POS",paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,pricingMode:this.pricingMode,status:this.status==="publish"?"Completed":"Draft",createdAt:U.now(),firstName:this.selectedCustomer.firstName||"",lastName:this.selectedCustomer.lastName||"",email:this.selectedCustomer.email||"",phone:this.selectedCustomer.phone||"",address:this.selectedCustomer.address||"",apartment:this.selectedCustomer.apartment||"",landmark:this.selectedCustomer.landmark||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||"",customerId:this.selectedCustomer.id,items:this.orderItems.map(y=>({id:y.productId,productId:y.productId,name:y.name,quantity:y.qty,unitPrice:y.price,total:y.total,selectedSize:y.selectedSize,photos:[y.photo].filter(Boolean)})),subtotal:this.totals.subtotal,discount:0,shipping:this.totals.shipping,tax:{cgst:0,sgst:0,igst:this.totals.tax,total:this.totals.tax},total:d,originalTotal:d,balance:e,invoiceFormat:this.invoiceFormat,payments:[]};i&&(u.creditNoteAdjustment={creditNoteId:i.id,creditNoteAmount:t,originalTotal:d,appliedAt:U.now()},u.payments.push({amount:t,mode:"credit-note",creditNoteId:i.id,createdAt:U.now()}));let I=this.generateOrderNumber();u.orderNumber=I;let f="",_=i?B(this.firestore,i.refPath||`stores/${this.storeId}/creditNotes/${i.id}`):null,Y=null,Q=null,oe=null;yield ve(this.firestore,y=>v(this,null,function*(){let D=[],re=[];for(let N of this.orderItems){let F=B(this.firestore,`stores/${this.storeId}/products/${N.productId}`);D.push(F);let G=yield y.get(F);re.push({ref:F,snap:G,item:N})}if(_){if(Y=yield y.get(_),!Y.exists())throw new Error("Credit note not found");let N=Y.data();if(N.status&&N.status!=="issued")throw new Error("Credit note already used or void");let F=N.customerId||N.customer?.id||null;if(F&&F!==this.selectedCustomer.id)throw new Error("Credit note belongs to another customer");Q=B(this.firestore,`stores/${this.storeId}/orders/${N.orderId}`),oe=yield y.get(Q)}let ae=B(A(this.firestore,`stores/${this.storeId}/orders`));f=ae.id,y.set(ae,u);for(let{ref:N,snap:F,item:G}of re)if(F.exists()){let qe=(F.data()?.sizes||[]).map(X=>X.label===G.selectedSize?R(V({},X),{inventory:Math.max(0,(X.inventory||0)-G.qty)}):X);y.update(N,{sizes:qe})}if(_){let N=U.now();if(y.update(_,{status:"redeemed",redeemedAt:N,redeemedOrderId:f,redeemedOrderNumber:I,redeemedAmount:t,redeemedBy:o}),Q&&oe?.exists()){let G=(oe.data().creditNotes||[]).map(J=>J.id===i.id?R(V({},J),{status:"redeemed",redeemedAt:N,redeemedOrderId:f,redeemedOrderNumber:I,redeemedAmount:t,redeemedBy:o}):J);y.update(Q,{creditNotes:G})}}})),this.toast.show("Order saved successfully!","success");try{let y={orderId:f,orderNumber:I,date:new Date,customer:{name:`${this.selectedCustomer.firstName||""} ${this.selectedCustomer.lastName||""}`.trim(),phone:this.selectedCustomer.phone||"",email:this.selectedCustomer.email||"",address:this.selectedCustomer.address||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||""},items:this.orderItems.map(D=>({name:D.name,sku:D.sku,size:D.selectedSize,quantity:D.qty,unitPrice:D.price,total:D.total})),subtotal:this.totals.subtotal,shipping:this.totals.shipping,tax:this.totals.tax,total:d,paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,storeName:this.storeInfo?.name||"Store",storeAddress:this.storeInfo?.address||"",storePhone:this.storeInfo?.phone||"",storeEmail:this.storeInfo?.email||""};yield this.invoiceService.downloadInvoice(y,this.invoiceFormat)}catch(y){console.error("Invoice download error:",y),this.toast.show("Order saved but invoice download failed","error")}this.orderItems=[],this.selectedCustomer=null,this.customerSearch="",this.removeCreditNote(),this.calculateTotals(),this.showPaymentModal=!1}catch(o){console.error("Payment error:",o);let d="Failed to process payment";o.message?d=o.message:o.code&&(d=`Error: ${o.code}`),this.toast.show(d,"error")}finally{this.loading=!1}})}saveAndPrint(){this.status="publish",this.openPaymentModal()}multiplePay(){this.paymentMethod="multiple",this.multiplePayments.forEach(e=>{e.enabled=!1,e.amount=0}),this.openPaymentModal()}cashPay(){this.paymentMethod="cash",this.openPaymentModal()}static \u0275fac=function(i){return new(i||a)(O(_e),O(ye),O(We),O(De),O(be),O(Le))};static \u0275cmp=le({type:a,selectors:[["app-pos"]],viewQuery:function(i,t){if(i&1&&me(Ye,5),i&2){let o;pe(o=ue())&&(t.productSearchInput=o.first)}},hostBindings:function(i,t){i&1&&g("click",function(d){return t.handleClickOutside(d)},!1,de)},standalone:!0,features:[he],decls:107,vars:35,consts:[["productSearchInput",""],[1,"pos-container"],[1,"pos-layout"],[1,"pos-left-panel"],[1,"add-product-section"],[1,"search-box"],[1,"bi","bi-search"],["type","text","placeholder","Search product name / SKU / scan bar code",1,"form-control",3,"ngModelChange","input","ngModel"],[1,"bi","bi-upc-scan","barcode-icon"],[1,"search-results"],[1,"form-row"],[1,"form-group"],[1,"customer-dropdown"],["type","text","placeholder","Select customer",1,"form-control",3,"ngModelChange","input","focus","ngModel"],[1,"btn","btn-success","btn-sm",3,"click"],[1,"bi","bi-plus-lg"],[1,"customer-dropdown-menu"],[1,"form-control",3,"ngModelChange","ngModel"],["value","draft"],["value","publish"],["value","format1"],["value","format2"],["value","format3"],[1,"order-summary"],[1,"order-table"],[1,"payment-summary"],[1,"summary-row"],["class","credit-note-section",4,"ngIf"],[1,"summary-row","credit-note-row"],[1,"summary-row","total-row"],[1,"action-buttons"],[1,"btn","btn-success","btn-lg",3,"click","disabled"],[1,"bi","bi-check-circle"],[1,"btn","btn-primary","btn-lg",3,"click","disabled"],[1,"bi","bi-credit-card"],[1,"btn","btn-secondary","btn-lg",3,"click","disabled"],[1,"bi","bi-cash-coin"],[1,"pos-right-panel"],[1,"filter-buttons"],[1,"btn","btn-success",3,"click"],[1,"products-grid"],[1,"empty-state"],[1,"modal-overlay"],[1,"search-result-item"],[1,"search-result-item",3,"click"],["alt","",1,"result-image",3,"src"],[1,"result-info"],[1,"result-name"],[1,"result-sku"],[1,"result-price"],[1,"customer-item"],[1,"customer-item",3,"click"],[1,"customer-name"],[1,"customer-contact"],["colspan","6",1,"text-center","text-muted"],[1,"product-cell"],["alt","",1,"product-thumb",3,"src"],[1,"product-name"],[1,"product-sku"],[1,"form-control","form-control-sm",3,"ngModelChange","change","ngModel"],[3,"value"],[1,"quantity-controls"],[1,"btn","btn-sm",3,"click"],[1,"btn","btn-sm","btn-danger",3,"click"],[1,"bi","bi-x"],[1,"credit-note-section"],[1,"form-label"],[1,"credit-note-input"],["type","text","placeholder","Enter credit note number",1,"form-control",3,"ngModelChange","ngModel","disabled"],[1,"btn","btn-outline-primary",3,"click","disabled"],[1,"btn","btn-outline-secondary"],[1,"text-danger","small","mt-1"],[1,"text-success","small","mt-1"],[1,"btn","btn-outline-secondary",3,"click"],[1,"product-card"],[1,"product-card",3,"click"],["alt","",1,"product-image",3,"src"],[1,"product-code"],[1,"product-description"],[1,"modal-overlay",3,"click"],[1,"modal-content",3,"click"],[1,"modal-header"],[1,"btn-close",3,"click"],[1,"modal-body"],[3,"ngSubmit"],[1,"row","g-3"],[1,"col-md-6"],["type","text","name","firstName","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","lastName",1,"form-control",3,"ngModelChange","ngModel"],["type","tel","name","phone","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","email","name","email","required","",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-12"],["type","text","name","address",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-md-4"],["type","text","name","city",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","state",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","pin",1,"form-control",3,"ngModelChange","ngModel"],[1,"modal-actions","mt-3"],["type","button",1,"btn","btn-secondary",3,"click"],["type","submit",1,"btn","btn-success",3,"disabled"],[1,"modal-content","payment-modal",3,"click"],[1,"payment-total"],[1,"small","text-muted"],[1,"payment-methods"],[1,"payment-options"],[1,"bi","bi-cash"],[1,"bi","bi-phone"],[1,"bi","bi-wallet"],[1,"cash-payment"],[1,"multiple-payment"],[1,"modal-actions"],[1,"btn","btn-secondary",3,"click"],["type","number","placeholder","Enter amount",1,"form-control","form-control-lg",3,"ngModelChange","input","ngModel"],[1,"change-amount"],[1,"multiple-payment-methods"],[1,"multiple-payment-item"],[1,"multiple-payment-summary"],[1,"summary-row","change-row"],[1,"summary-row","remaining-row"],[1,"payment-checkbox"],["type","checkbox",3,"change","id","checked"],[1,"payment-method-label",3,"for"],[1,"payment-amount-input"],["type","number","placeholder","Enter amount","min","0","step","0.01",1,"form-control",3,"ngModelChange","input","blur","ngModel"]],template:function(i,t){if(i&1){let o=$();n(0,"div",1)(1,"div",2)(2,"div",3)(3,"div",4)(4,"div",5),b(5,"i",6),n(6,"input",7,0),M("ngModelChange",function(u){return m(o),S(t.productSearch,u)||(t.productSearch=u),p(u)}),g("input",function(){return m(o),p(t.searchProducts())}),r(),b(8,"i",8),r(),k(9,Xe,3,0,"div",9),r(),n(10,"div",10)(11,"div",11)(12,"label"),s(13,"Customer"),r(),n(14,"div",12)(15,"input",13),M("ngModelChange",function(u){return m(o),S(t.customerSearch,u)||(t.customerSearch=u),p(u)}),g("input",function(){return m(o),p(t.filterCustomers())})("focus",function(){return m(o),p(t.filterCustomers())}),r(),n(16,"button",14),g("click",function(){return m(o),p(t.openAddCustomerModal())}),b(17,"i",15),r(),k(18,tt,3,0,"div",16),r()(),n(19,"div",11)(20,"label"),s(21,"Status"),r(),n(22,"select",17),M("ngModelChange",function(u){return m(o),S(t.status,u)||(t.status=u),p(u)}),n(23,"option",18),s(24,"Draft"),r(),n(25,"option",19),s(26,"Publish"),r()()(),n(27,"div",11)(28,"label"),s(29,"Invoice Format"),r(),n(30,"select",17),M("ngModelChange",function(u){return m(o),S(t.invoiceFormat,u)||(t.invoiceFormat=u),p(u)}),n(31,"option",20),s(32,"Format 1 (Classic) \u2B50 Default"),r(),n(33,"option",21),s(34,"Format 2 (Modern)"),r(),n(35,"option",22),s(36,"Format 3 (Compact)"),r()()()(),n(37,"div",23)(38,"h6"),s(39,"Order Summary"),r(),n(40,"table",24)(41,"thead")(42,"tr")(43,"th"),s(44,"PRODUCT"),r(),n(45,"th"),s(46,"SIZES"),r(),n(47,"th"),s(48,"QTY"),r(),n(49,"th"),s(50,"PRICE"),r(),n(51,"th"),s(52,"TOTAL"),r(),b(53,"th"),r()(),n(54,"tbody"),k(55,it,3,0,"tr")(56,rt,2,0),r()()(),n(57,"div",25)(58,"h6"),s(59,"Payment Summary"),r(),n(60,"div",26)(61,"span"),s(62,"Subtotal (Gross Base):"),r(),n(63,"span"),s(64),T(65,"number"),r()(),n(66,"div",26)(67,"span"),s(68,"Shipping:"),r(),n(69,"span"),s(70),T(71,"number"),r()(),n(72,"div",26)(73,"span"),s(74,"Tax:"),r(),n(75,"span"),s(76),T(77,"number"),r()(),k(78,dt,10,7,"div",27)(79,ct,6,4,"div",28),n(80,"div",29)(81,"span"),s(82,"Payable Total:"),r(),n(83,"span"),s(84),T(85,"number"),r()()(),n(86,"div",30)(87,"button",31),g("click",function(){return m(o),p(t.saveAndPrint())}),b(88,"i",32),s(89," Save & Print "),r(),n(90,"button",33),g("click",function(){return m(o),p(t.multiplePay())}),b(91,"i",34),s(92," Multiple Pay "),r(),n(93,"button",35),g("click",function(){return m(o),p(t.cashPay())}),b(94,"i",36),s(95," Cash "),r()()(),n(96,"div",37)(97,"div",38)(98,"button",39),g("click",function(){return m(o),p(t.filterByCategories())}),s(99," All Categories "),r(),n(100,"button",39),g("click",function(){return m(o),p(t.filterByCollections())}),s(101," All Collections "),r()(),n(102,"div",40),k(103,mt,3,0,"div",41)(104,ut,2,0),r()()()(),k(105,ht,47,10,"div",42)(106,Tt,37,29,"div",42)}i&2&&(l(6),P("ngModel",t.productSearch),l(3),x(t.showSearchResults&&t.searchResults.length>0?9:-1),l(6),P("ngModel",t.customerSearch),l(3),x(t.showCustomerDropdown&&t.customers.length>0?18:-1),l(4),P("ngModel",t.status),l(8),P("ngModel",t.invoiceFormat),l(25),x(t.orderItems.length===0?55:56),l(9),w("\u20B9",E(65,23,t.totals.subtotal,"1.2-2"),""),l(6),w("\u20B9",E(71,26,t.totals.shipping,"1.2-2"),""),l(6),w("\u20B9",E(77,29,t.totals.tax,"1.2-2"),""),l(2),C("ngIf",t.selectedCustomer),l(),x(t.creditNoteDeduction>0?79:-1),l(5),w("\u20B9",E(85,32,t.getPayableTotal(),"1.2-2"),""),l(3),C("disabled",t.orderItems.length===0||t.loading),l(3),C("disabled",t.orderItems.length===0||t.loading),l(3),C("disabled",t.orderItems.length===0||t.loading),l(5),L("active",t.selectedFilter==="categories"),l(2),L("active",t.selectedFilter==="collections"),l(3),x(t.filteredProducts.length===0?103:104),l(2),x(t.showAddCustomerModal?105:-1),l(),x(t.showPaymentModal?106:-1))},dependencies:[xe,ge,fe,Be,ke,$e,Fe,Se,Ne,Ve,Me,Te,Ae,ze,Ie,Ee],styles:[`.pos-container{height:calc(100vh - 60px);background:#f5f5f5;padding:1rem;overflow:hidden}.pos-layout{display:grid;grid-template-columns:1fr 1fr;gap:1rem;height:100%}.pos-left-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.add-product-section{margin-bottom:1.5rem;position:relative}.search-box{display:flex;gap:.5rem;align-items:center;position:relative}.search-box i:first-child{position:absolute;left:12px;color:#666;z-index:1}.search-box .barcode-icon{position:absolute;right:12px;color:#666;z-index:1;font-size:1.1rem;cursor:pointer}.search-box .barcode-icon:hover{color:#28a745}.search-box input{flex:1;padding-left:35px;padding-right:40px}.search-results{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:300px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.search-result-item{display:flex;align-items:center;padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.search-result-item:hover{background:#f8f9fa}.search-result-item:last-child{border-bottom:none}.result-image{width:50px;height:50px;object-fit:cover;border-radius:4px;margin-right:.75rem}.result-info{flex:1}.result-name{font-weight:500;margin-bottom:.25rem}.result-sku{font-size:.85rem;color:#666;margin-bottom:.25rem}.result-price{font-weight:600;color:#28a745}.form-row{display:grid;grid-template-columns:2fr 1fr 1fr;gap:1rem;margin-bottom:1.5rem}.form-group{position:relative}.form-group label{font-size:.85rem;font-weight:500;margin-bottom:.25rem;display:block;color:#333}.customer-dropdown{position:relative;display:flex;gap:.25rem}.customer-dropdown-menu{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:200px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.customer-item{padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.customer-item:hover{background:#f8f9fa}.customer-item:last-child{border-bottom:none}.customer-name{font-weight:500;margin-bottom:.25rem}.customer-contact{font-size:.85rem;color:#666}.order-summary{flex:1;margin-bottom:1.5rem;overflow-y:auto}.order-summary h6{font-weight:600;margin-bottom:1rem;color:#333}.order-table{width:100%;border-collapse:collapse;font-size:.9rem}.order-table thead{background:#f8f9fa;position:sticky;top:0}.order-table th{padding:.75rem;text-align:left;font-weight:600;font-size:.85rem;color:#666;border-bottom:2px solid #dee2e6}.order-table td{padding:.75rem;border-bottom:1px solid #f0f0f0;vertical-align:middle}.product-cell{display:flex;align-items:center;gap:.75rem}.product-thumb{width:50px;height:50px;object-fit:cover;border-radius:4px}.product-name{font-weight:500;margin-bottom:.25rem}.product-sku{font-size:.85rem;color:#666}.quantity-controls{display:flex;align-items:center;gap:.5rem}.quantity-controls button{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center}.payment-summary{background:#f8f9fa;padding:1rem;border-radius:4px;margin-bottom:1.5rem}.payment-summary h6{font-weight:600;margin-bottom:.75rem;color:#333}.summary-row{display:flex;justify-content:space-between;padding:.5rem 0;font-size:.9rem}.total-row{border-top:2px solid #dee2e6;margin-top:.5rem;padding-top:.75rem;font-weight:700;font-size:1.1rem;color:#28a745}.action-buttons{display:flex;gap:.75rem}.action-buttons .btn{flex:1;padding:.75rem;font-weight:600}.pos-right-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.filter-buttons{display:flex;gap:.75rem;margin-bottom:1.5rem}.filter-buttons .btn{flex:1;padding:.75rem;font-weight:600}.filter-buttons .btn.active{background:#28a745;border-color:#28a745;color:#fff}.products-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1rem;flex:1}.product-card{cursor:pointer;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;transition:transform .2s,box-shadow .2s}.product-card:hover{transform:translateY(-2px);box-shadow:0 4px 12px #00000026}.product-image{width:100%;height:180px;object-fit:cover}.product-code{padding:.5rem;font-size:.85rem;font-weight:600;color:#333;background:#f8f9fa}.product-description{padding:.5rem;font-size:.85rem;color:#666;line-height:1.4}.empty-state{text-align:center;padding:3rem;color:#999}.modal-overlay{position:fixed;inset:0;background:#00000080;display:flex;align-items:center;justify-content:center;z-index:2000}.modal-content{background:#fff;border-radius:8px;width:90%;max-width:600px;max-height:90vh;overflow-y:auto;box-shadow:0 4px 20px #0000004d}.modal-header{display:flex;justify-content:space-between;align-items:center;padding:1.5rem;border-bottom:1px solid #e0e0e0}.modal-header h5{margin:0;font-weight:600}.btn-close{background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;width:30px;height:30px;display:flex;align-items:center;justify-content:center;padding:0}.btn-close:hover{color:#333}.modal-body{padding:1.5rem}.payment-modal{max-width:500px}.payment-total{text-align:center;padding:1.5rem;background:#f8f9fa;border-radius:4px;margin-bottom:1.5rem}.payment-total h3{margin:0;color:#28a745;font-size:2rem}.payment-methods{margin-bottom:1.5rem}.payment-options{display:grid;grid-template-columns:repeat(2,1fr);gap:.75rem;margin-top:.75rem}.payment-options button{padding:1rem;font-size:1rem;display:flex;flex-direction:column;align-items:center;gap:.5rem}.payment-options button.active{background:#007bff;color:#fff;border-color:#007bff}.payment-options button.disabled{opacity:.5;cursor:not-allowed;pointer-events:none}.cash-payment{margin-bottom:1.5rem}.change-amount{margin-top:.75rem;padding:.75rem;background:#d4edda;border-radius:4px;text-align:center;color:#155724}.multiple-payment{margin-bottom:1.5rem}.multiple-payment-methods{display:flex;flex-direction:column;gap:1rem;margin-top:.75rem}.multiple-payment-item{display:flex;align-items:center;gap:1rem;padding:.75rem;border:1px solid #e0e0e0;border-radius:8px;background:#f8f9fa}.payment-checkbox{display:flex;align-items:center;flex:1;min-width:150px}.payment-checkbox input[type=checkbox]{width:18px;height:18px;margin-right:.75rem;cursor:pointer}.payment-method-label{display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:500;-webkit-user-select:none;user-select:none}.payment-amount-input{flex:1;max-width:200px;position:relative}.payment-amount-input input{width:100%}.payment-amount-input input.is-invalid{border-color:#dc3545;background-color:#fff5f5}.payment-amount-input .invalid-feedback{position:absolute;top:100%;left:0;width:100%;margin-top:.25rem;font-size:.875rem;color:#dc3545;background:#fff;padding:.25rem .5rem;border-radius:4px;box-shadow:0 2px 4px #0000001a;z-index:10}.multiple-payment-summary{margin-top:1.5rem;padding:1rem;background:#f8f9fa;border-radius:8px;border:1px solid #e0e0e0}.summary-row{display:flex;justify-content:space-between;align-items:center;padding:.5rem 0;font-size:.95rem}.summary-row:not(:last-child){border-bottom:1px solid #e0e0e0}.summary-row strong{font-size:1.1rem;color:#333}.change-row{color:#155724;background:#d4edda;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.remaining-row{color:#856404;background:#fff3cd;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.modal-actions{display:flex;gap:.75rem;justify-content:flex-end}@media (max-width: 1200px){.pos-layout{grid-template-columns:1fr;grid-template-rows:auto 1fr}.pos-right-panel{max-height:400px}}@media (max-width: 768px){.form-row{grid-template-columns:1fr}.action-buttons{flex-direction:column}.products-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}
`],encapsulation:2})}return a})();var jt=[{path:"",component:je,data:{title:"Point of Sale",breadcrumb:[{label:"POS",link:""}]}}];export{jt as posRoutes};
