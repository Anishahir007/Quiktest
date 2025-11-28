import{a as Be}from"./chunk-JE4SLKSH.js";import{a as Oe}from"./chunk-2BA5NIYY.js";import{a as Qe}from"./chunk-P6KQUN7B.js";import"./chunk-FK6H3RFT.js";import{a as Le}from"./chunk-K4ZXUVCT.js";import{A as ne,B as de,C as s,D as G,Da as he,Gb as H,H as N,Hb as be,J as S,Ja as ge,Kb as ye,L as X,La as fe,Lb as R,N as C,Nb as D,Ob as Z,Pa as xe,Pb as U,Q as j,R as q,Ra as _e,Rb as ae,S as n,T as r,Tb as Ce,U as w,Ub as K,Vb as we,X as $,Xb as ve,Y as f,Z as c,_b as J,aa as ce,ba as me,bc as Se,ca as pe,cc as Pe,dc as Ee,ea as l,ec as Me,fa as L,fc as Te,ga as v,gc as Ie,ha as re,hc as ke,j as se,jc as Ne,ka as E,kc as Ve,la as M,lc as $e,ma as T,na as ue,nc as ze,o as le,oc as Fe,s as m,sc as Ae,t as p,ua as I,wa as k}from"./chunk-O5S42MUH.js";import{a as F,b as Q,e as Ue,g as P}from"./chunk-RA2WU32H.js";var Re=Ue(Qe());var De=(()=>{class a{downloadInvoice(e,i){return P(this,null,function*(){let t=this.getInvoiceTemplate(e,i),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=t,document.body.appendChild(o);try{yield new Promise(W=>setTimeout(W,100));let d=yield(0,Re.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),u=new Be("p","mm","a4"),y=u.internal.pageSize.getWidth(),g=d.height*y/d.width,V=d.toDataURL("image/png");u.addImage(V,"PNG",0,0,y,g,"","FAST");let A=`Invoice-${e.orderNumber||e.orderId}-${new Date().getTime()}.pdf`;u.save(A),document.body.removeChild(o)}catch(d){console.error("Error generating PDF:",d),this.printInvoice(e,i),document.body.removeChild(o)}})}printInvoice(e,i){let t=this.getInvoiceTemplate(e,i),o=window.open("","_blank");if(!o){alert("Please allow popups to print invoice");return}o.document.write(t),o.document.close(),o.onload=()=>{setTimeout(()=>{o.print()},250)}}getInvoiceTemplate(e,i){switch(i){case"format1":return this.getFormat1Template(e);case"format2":return this.getFormat2Template(e);case"format3":return this.getFormat3Template(e);default:return this.getFormat1Template(e)}}getFormat1Template(e){return`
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
    `}formatDate(e){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(e)}static \u0275fac=function(i){return new(i||a)};static \u0275prov=se({token:a,factory:a.\u0275fac,providedIn:"root"})}return a})();var Ye=["productSearchInput"],ee=(a,h)=>h.id,Ze=(a,h)=>h.productId+h.selectedOptionId,Ke=(a,h)=>h.method;function Je(a,h){if(a&1){let e=$();n(0,"div",44),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.addProductFromSearch(t))}),w(1,"img",45),n(2,"div",46)(3,"div",47),l(4),r(),n(5,"div",48),l(6),r(),n(7,"div",49),l(8),r()()()}if(a&2){let e=h.$implicit;s(),S("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",ne),s(3),L(e.name),s(2),v("SKU: ",e.sku,""),s(2),v("\u20B9",e.price,"")}}function et(a,h){if(a&1&&(n(0,"div",9),j(1,Je,9,4,"div",43,ee),r()),a&2){let e=c();s(),q(e.searchResults)}}function tt(a,h){if(a&1){let e=$();n(0,"div",51),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.selectCustomer(t))}),n(1,"div",52),l(2),r(),n(3,"div",53),l(4),r()()}if(a&2){let e=h.$implicit;s(2),L(e.fullName),s(2),re("",e.phone," | ",e.email,"")}}function it(a,h){if(a&1&&(n(0,"div",16),j(1,tt,5,3,"div",50,ee),r()),a&2){let e=c();s(),q(e.customers)}}function ot(a,h){a&1&&(n(0,"tr")(1,"td",54),l(2,"No items in cart"),r()())}function nt(a,h){if(a&1&&(n(0,"option",60),l(1),r()),a&2){let e=h.$implicit;S("value",e.id),s(),L(e.label)}}function rt(a,h){if(a&1){let e=$();n(0,"tr")(1,"td")(2,"div",55),w(3,"img",56),n(4,"div")(5,"div",57),l(6),r(),n(7,"div",58),l(8),r()()()(),n(9,"td")(10,"select",59),T("ngModelChange",function(t){let o=m(e).$implicit;return M(o.selectedOptionId,t)||(o.selectedOptionId=t),p(t)}),f("change",function(){let t=m(e).$implicit,o=c(2);return p(o.onSizeOptionChange(t))}),j(11,nt,2,2,"option",60,ee),r()(),n(13,"td")(14,"div",61)(15,"button",62),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.updateQuantity(t,-1))}),l(16,"-"),r(),n(17,"span"),l(18),r(),n(19,"button",62),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.updateQuantity(t,1))}),l(20,"+"),r()()(),n(21,"td"),l(22),I(23,"number"),r(),n(24,"td"),l(25),I(26,"number"),r(),n(27,"td")(28,"button",63),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.removeItem(t))}),w(29,"i",64),r()()()}if(a&2){let e=h.$implicit;s(3),S("src",e.photo||"/assets/placeholder.png",ne),s(3),L(e.name),s(2),L(e.sku),s(2),E("ngModel",e.selectedOptionId),s(),q(e.sizeOptions),s(7),L(e.qty),s(4),v("\u20B9",k(23,7,e.price,"1.2-2"),""),s(3),v("\u20B9",k(26,10,e.total,"1.2-2"),"")}}function at(a,h){if(a&1&&j(0,rt,30,13,"tr",null,Ze),a&2){let e=c();q(e.orderItems)}}function st(a,h){if(a&1){let e=$();n(0,"button",73),f("click",function(){m(e);let t=c(2);return p(t.removeCreditNote())}),l(1,"Remove"),r()}}function lt(a,h){if(a&1&&(n(0,"div",71),l(1),r()),a&2){let e=c(2);s(),L(e.creditNoteError)}}function dt(a,h){if(a&1&&(n(0,"div",72),l(1),I(2,"number"),r()),a&2){let e=c(2);s(),re(" Applied ",e.appliedCreditNote.id," (\u20B9",k(2,2,e.creditNoteDeduction,"1.2-2"),") ")}}function ct(a,h){if(a&1){let e=$();n(0,"div",65)(1,"label",66),l(2,"Credit Note"),r(),n(3,"div",67)(4,"input",68),T("ngModelChange",function(t){m(e);let o=c();return M(o.creditNoteInput,t)||(o.creditNoteInput=t),p(t)}),r(),n(5,"button",69),f("click",function(){m(e);let t=c();return p(t.applyCreditNote())}),l(6),r(),N(7,st,2,0,"button",70),r(),N(8,lt,2,1,"div",71)(9,dt,3,5,"div",72),r()}if(a&2){let e=c();s(4),E("ngModel",e.creditNoteInput),S("disabled",e.creditNoteLookupLoading),s(),S("disabled",e.creditNoteLookupLoading),s(),v(" ",e.creditNoteLookupLoading?"Checking...":"Apply"," "),s(),C(e.appliedCreditNote?7:-1),s(),C(e.creditNoteError?8:-1),s(),C(e.appliedCreditNote&&!e.creditNoteError?9:-1)}}function mt(a,h){if(a&1&&(n(0,"div",28)(1,"span"),l(2,"Credit Note:"),r(),n(3,"span"),l(4),I(5,"number"),r()()),a&2){let e=c();s(4),v("- \u20B9",k(5,1,e.creditNoteDeduction,"1.2-2"),"")}}function pt(a,h){a&1&&(n(0,"div",41)(1,"p"),l(2,"No products available"),r()())}function ut(a,h){if(a&1){let e=$();n(0,"button",81),f("click",function(t){let o=m(e).$implicit,d=c(2).$implicit,u=c(2);return p(u.addProductWithOption(t,d,o))}),l(1),r()}if(a&2){let e=h.$implicit;X("set",e.type==="set"),s(),v(" ",e.label," ")}}function ht(a,h){if(a&1&&(n(0,"div",79),j(1,ut,2,3,"button",80,ee),r()),a&2){let e=c().$implicit;s(),q(e._sizeOptions)}}function gt(a,h){if(a&1){let e=$();n(0,"div",75),f("click",function(){let t=m(e).$implicit,o=c(2);return p(o.addProductToOrder(t))}),w(1,"img",76),n(2,"div",77),l(3),r(),n(4,"div",78),l(5),r(),N(6,ht,3,0,"div",79),r()}if(a&2){let e=h.$implicit,i=c(2);s(),S("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",ne),s(2),L(e.sku),s(2),L(i.getTruncatedTitle(e.name)),s(),C(e._sizeOptions!=null&&e._sizeOptions.length?6:-1)}}function ft(a,h){if(a&1&&j(0,gt,7,4,"div",74,ee),a&2){let e=c();q(e.filteredProducts)}}function xt(a,h){if(a&1){let e=$();n(0,"div",82),f("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),n(1,"div",83),f("click",function(t){return m(e),p(t.stopPropagation())}),n(2,"div",84)(3,"h5"),l(4,"Add New Customer"),r(),n(5,"button",85),f("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),l(6,"\xD7"),r()(),n(7,"div",86)(8,"form",87),f("ngSubmit",function(){m(e);let t=c();return p(t.saveNewCustomer())}),n(9,"div",88)(10,"div",89)(11,"label",66),l(12,"First Name *"),r(),n(13,"input",90),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.firstName,t)||(o.newCustomer.firstName=t),p(t)}),r()(),n(14,"div",89)(15,"label",66),l(16,"Last Name"),r(),n(17,"input",91),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.lastName,t)||(o.newCustomer.lastName=t),p(t)}),r()(),n(18,"div",89)(19,"label",66),l(20,"Phone *"),r(),n(21,"input",92),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.phone,t)||(o.newCustomer.phone=t),p(t)}),r()(),n(22,"div",89)(23,"label",66),l(24,"Email *"),r(),n(25,"input",93),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.email,t)||(o.newCustomer.email=t),p(t)}),r()(),n(26,"div",94)(27,"label",66),l(28,"Address"),r(),n(29,"input",95),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.address,t)||(o.newCustomer.address=t),p(t)}),r()(),n(30,"div",96)(31,"label",66),l(32,"City"),r(),n(33,"input",97),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.city,t)||(o.newCustomer.city=t),p(t)}),r()(),n(34,"div",96)(35,"label",66),l(36,"State"),r(),n(37,"input",98),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.state,t)||(o.newCustomer.state=t),p(t)}),r()(),n(38,"div",96)(39,"label",66),l(40,"PIN"),r(),n(41,"input",99),T("ngModelChange",function(t){m(e);let o=c();return M(o.newCustomer.pin,t)||(o.newCustomer.pin=t),p(t)}),r()()(),n(42,"div",100)(43,"button",101),f("click",function(){m(e);let t=c();return p(t.closeAddCustomerModal())}),l(44,"Cancel"),r(),n(45,"button",102),l(46),r()()()()()()}if(a&2){let e=c();s(13),E("ngModel",e.newCustomer.firstName),s(4),E("ngModel",e.newCustomer.lastName),s(4),E("ngModel",e.newCustomer.phone),s(4),E("ngModel",e.newCustomer.email),s(4),E("ngModel",e.newCustomer.address),s(4),E("ngModel",e.newCustomer.city),s(4),E("ngModel",e.newCustomer.state),s(4),E("ngModel",e.newCustomer.pin),s(4),S("disabled",e.loading),s(),v(" ",e.loading?"Saving...":"Save Customer"," ")}}function _t(a,h){if(a&1&&(n(0,"div",105),l(1),I(2,"number"),I(3,"number"),r()),a&2){let e=c(2);s(),re(" Original \u20B9",k(2,2,e.totals.total,"1.2-2")," \u2212 Credit Note \u20B9",k(3,5,e.creditNoteDeduction,"1.2-2")," ")}}function bt(a,h){if(a&1&&(n(0,"div",116)(1,"strong"),l(2),I(3,"number"),r()()),a&2){let e=c(3);s(2),v("Change: \u20B9",k(3,1,e.change,"1.2-2"),"")}}function yt(a,h){if(a&1){let e=$();n(0,"div",111)(1,"label",66),l(2,"Cash Received"),r(),n(3,"input",115),T("ngModelChange",function(t){m(e);let o=c(2);return M(o.cashAmount,t)||(o.cashAmount=t),p(t)}),f("input",function(){m(e);let t=c(2);return p(t.calculateChange())}),r(),N(4,bt,4,4,"div",116),r()}if(a&2){let e=c(2);s(3),E("ngModel",e.cashAmount),s(),C(e.change>0?4:-1)}}function Ct(a,h){a&1&&(w(0,"i",108),l(1," Cash "))}function wt(a,h){a&1&&(w(0,"i",34),l(1," Card "))}function vt(a,h){a&1&&(w(0,"i",109),l(1," UPI "))}function St(a,h){a&1&&(w(0,"i",110),l(1," Wallet "))}function Pt(a,h){if(a&1){let e=$();n(0,"div",125)(1,"input",126),T("ngModelChange",function(t){m(e);let o=c().$implicit;return M(o.amount,t)||(o.amount=t),p(t)}),f("input",function(){m(e);let t=c().$implicit,o=c(3);return p(o.onMultiplePaymentAmountChange(t.method))})("blur",function(){m(e);let t=c().$implicit,o=c(3);return p(o.roundPaymentAmount(t))}),r()()}if(a&2){let e=c().$implicit;s(),E("ngModel",e.amount)}}function Et(a,h){if(a&1){let e=$();n(0,"div",118)(1,"div",122)(2,"input",123),f("change",function(){let t=m(e).$implicit,o=c(3);return p(o.toggleMultiplePayment(t.method))}),r(),n(3,"label",124),N(4,Ct,2,0)(5,wt,2,0)(6,vt,2,0)(7,St,2,0),r()(),N(8,Pt,2,1,"div",125),r()}if(a&2){let e=h.$implicit;s(2),S("id","payment-"+e.method)("checked",e.enabled),s(),S("for","payment-"+e.method),s(),C(e.method==="cash"?4:-1),s(),C(e.method==="card"?5:-1),s(),C(e.method==="upi"?6:-1),s(),C(e.method==="wallet"?7:-1),s(),C(e.enabled?8:-1)}}function Mt(a,h){if(a&1&&(n(0,"div",120)(1,"span"),l(2,"Change:"),r(),n(3,"strong"),l(4),I(5,"number"),r()()),a&2){let e=c(3);s(4),v("\u20B9",k(5,1,e.getMultiplePaymentChange(),"1.2-2"),"")}}function Tt(a,h){if(a&1&&(n(0,"div",121)(1,"span"),l(2,"Remaining:"),r(),n(3,"strong"),l(4),I(5,"number"),r()()),a&2){let e=c(3);s(4),v("\u20B9",k(5,1,e.getRemainingMultiplePayment(),"1.2-2"),"")}}function It(a,h){if(a&1&&(n(0,"div",112)(1,"label",66),l(2,"Select Payment Methods"),r(),n(3,"div",117),j(4,Et,9,8,"div",118,Ke),r(),n(6,"div",119)(7,"div",26)(8,"span"),l(9,"Total Paid:"),r(),n(10,"strong"),l(11),I(12,"number"),r()(),n(13,"div",26)(14,"span"),l(15,"Order Total:"),r(),n(16,"strong"),l(17),I(18,"number"),r()(),N(19,Mt,6,4,"div",120)(20,Tt,6,4,"div",121),r()()),a&2){let e=c(2);s(4),q(e.multiplePayments),s(7),v("\u20B9",k(12,4,e.calculateMultiplePaymentTotal(),"1.2-2"),""),s(6),v("\u20B9",k(18,7,e.getPayableTotal(),"1.2-2"),""),s(2),C(e.getMultiplePaymentChange()>0?19:-1),s(),C(e.getRemainingMultiplePayment()>0?20:-1)}}function kt(a,h){if(a&1){let e=$();n(0,"div",82),f("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),n(1,"div",103),f("click",function(t){return m(e),p(t.stopPropagation())}),n(2,"div",84)(3,"h5"),l(4,"Process Payment"),r(),n(5,"button",85),f("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),l(6,"\xD7"),r()(),n(7,"div",86)(8,"div",104)(9,"h3"),l(10),I(11,"number"),r(),N(12,_t,4,8,"div",105),r(),n(13,"div",106)(14,"label",66),l(15,"Payment Method"),r(),n(16,"div",107)(17,"button",69),f("click",function(){m(e);let t=c();return t.paymentMethod="cash",p(t.calculateChange())}),w(18,"i",108),l(19," Cash "),r(),n(20,"button",69),f("click",function(){m(e);let t=c();return t.paymentMethod="card",p(t.calculateChange())}),w(21,"i",34),l(22," Card "),r(),n(23,"button",69),f("click",function(){m(e);let t=c();return t.paymentMethod="upi",p(t.calculateChange())}),w(24,"i",109),l(25," UPI "),r(),n(26,"button",69),f("click",function(){m(e);let t=c();return t.paymentMethod="wallet",p(t.calculateChange())}),w(27,"i",110),l(28," Wallet "),r()()(),N(29,yt,5,2,"div",111)(30,It,21,10,"div",112),n(31,"div",113)(32,"button",114),f("click",function(){m(e);let t=c();return p(t.showPaymentModal=!1)}),l(33,"Cancel"),r(),n(34,"button",31),f("click",function(){m(e);let t=c();return p(t.processPayment())}),w(35,"i",32),l(36),r()()()()()}if(a&2){let e=c();s(10),v("Total: \u20B9",k(11,26,e.getPayableTotal(),"1.2-2"),""),s(2),C(e.creditNoteDeduction>0?12:-1),s(5),X("active",e.paymentMethod==="cash")("disabled",e.paymentMethod==="multiple"),S("disabled",e.paymentMethod==="multiple"),s(3),X("active",e.paymentMethod==="card")("disabled",e.paymentMethod==="multiple"),S("disabled",e.paymentMethod==="multiple"),s(3),X("active",e.paymentMethod==="upi")("disabled",e.paymentMethod==="multiple"),S("disabled",e.paymentMethod==="multiple"),s(3),X("active",e.paymentMethod==="wallet")("disabled",e.paymentMethod==="multiple"),S("disabled",e.paymentMethod==="multiple"),s(3),C(e.paymentMethod==="cash"?29:-1),s(),C(e.paymentMethod==="multiple"?30:-1),s(4),S("disabled",e.loading||e.paymentMethod==="cash"&&e.cashAmount<e.getPayableTotal()||e.paymentMethod==="multiple"&&!e.isMultiplePaymentValid()),s(2),v(" ",e.loading?"Processing...":"Complete Payment"," ")}}var We=(()=>{class a{route;firestore;toast;authService;router;invoiceService;productSearchInput;storeId="";loading=!1;productSearch="";searchResults=[];showSearchResults=!1;customers=[];selectedCustomer=null;customerSearch="";showCustomerDropdown=!1;showAddCustomerModal=!1;status="publish";invoiceFormat="format1";orderItems=[];totals={subtotal:0,shipping:0,tax:0,total:0};creditNoteInput="";appliedCreditNote=null;creditNoteError="";creditNoteDeduction=0;creditNoteLookupLoading=!1;allProducts=[];filteredProducts=[];selectedFilter="all";categories=[];collections=[];shippingSettings=null;taxSettings=null;pricingMode="inclusive";storeInfo=null;showPaymentModal=!1;paymentMethod="cash";cashAmount=0;change=0;multiplePayments=[{method:"cash",amount:0,enabled:!1},{method:"card",amount:0,enabled:!1},{method:"upi",amount:0,enabled:!1},{method:"wallet",amount:0,enabled:!1}];newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""};sizePriority=["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","FREE","FREESIZE"];normalizeSizeLabel(e){if(!e)return"";let i=e.replace(/\s+/g,"").toUpperCase();return{XXL:"2XL","2X":"2XL",XXXL:"3XL","3X":"3XL",XXXXL:"4XL","4X":"4XL",XXXXXL:"5XL","5X":"5XL",ONESIZE:"FREE",ONESIZEFITSALL:"FREE","FREE SIZE":"FREE",FREESIZE:"FREE",EXTRASMALL:"XS",SMALL:"S",MEDIUM:"M",LARGE:"L",EXTRALARGE:"XL"}[i]||i}getSizeIndex(e){if(!e)return Number.MAX_SAFE_INTEGER;let i=this.normalizeSizeLabel(e),t=this.sizePriority.indexOf(i);return t===-1?Number.MAX_SAFE_INTEGER:t}attachSizeOptions(e){return e&&(Array.isArray(e._sizeOptions)||(e._sizeOptions=this.buildSizeOptions(e)),e)}constructor(e,i,t,o,d,u){this.route=e,this.firestore=i,this.toast=t,this.authService=o,this.router=d,this.invoiceService=u}ngOnInit(){return P(this,null,function*(){let e=this.route.parent?.parent?.snapshot.paramMap.get("slug");if(!e){this.router.navigate(["/not-found"]);return}this.storeId=e,yield Promise.all([this.loadCustomers(),this.loadProducts(),this.loadCategories(),this.loadCollections(),this.loadSettings(),this.loadStoreInfo()])})}handleClickOutside(e){let i=e.target;!i.closest(".customer-dropdown")&&!i.closest(".search-results")&&(this.showCustomerDropdown=!1,this.showSearchResults=!1)}loadSettings(){return P(this,null,function*(){try{let e=D(this.firestore,`stores/${this.storeId}/settings/shipping`),i=yield Z(e);i.exists()&&(this.shippingSettings=i.data());let t=D(this.firestore,`stores/${this.storeId}/settings/customisation`),o=yield Z(t);if(o.exists()){let d=o.data();this.pricingMode=d.pricingMode||"inclusive"}}catch(e){console.error("Error loading settings:",e)}})}loadStoreInfo(){return P(this,null,function*(){try{let e=D(this.firestore,`stores/${this.storeId}`),i=yield Z(e);i.exists()&&(this.storeInfo=i.data())}catch(e){console.error("Error loading store info:",e)}})}generateOrderNumber(){let e=Date.now(),i=Math.floor(Math.random()*1e3);return`ORD-${e}-${i}`}loadCustomers(){return P(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/customers`),i=yield U(e);this.customers=i.docs.map(t=>Q(F({id:t.id},t.data()),{fullName:`${t.data().firstName||""} ${t.data().lastName||""}`.trim()}))}catch(e){console.error("Error loading customers:",e)}})}filterCustomers(){if(!this.customerSearch){this.showCustomerDropdown=!1;return}this.showCustomerDropdown=!0}selectCustomer(e){this.selectedCustomer=e,this.customerSearch=e.fullName,this.showCustomerDropdown=!1,this.resetCreditNote(!0)}openAddCustomerModal(){this.showAddCustomerModal=!0}closeAddCustomerModal(){this.showAddCustomerModal=!1,this.newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""}}saveNewCustomer(){return P(this,null,function*(){if(!this.newCustomer.firstName||!this.newCustomer.phone||!this.newCustomer.email){this.toast.show("Please fill all required fields","error");return}this.loading=!0;try{let e=R(this.firestore,`stores/${this.storeId}/customers`);yield ye(e,Q(F({},this.newCustomer),{createdAt:H.now()})),this.toast.show("Customer added successfully","success"),yield this.loadCustomers(),this.closeAddCustomerModal()}catch(e){console.error("Error saving customer:",e),this.toast.show("Failed to save customer","error")}finally{this.loading=!1}})}loadProducts(){return P(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/products`),i=K(e,J("activeStatus","==",!0)),t=yield U(i);this.allProducts=t.docs.map(o=>this.attachSizeOptions(F({id:o.id},o.data()))),this.filteredProducts=this.allProducts}catch(e){console.error("Error loading products:",e)}})}searchProducts(){return P(this,null,function*(){let e=this.productSearch.trim().toLowerCase();if(e.length<2){this.searchResults=[],this.showSearchResults=!1;return}try{let i=R(this.firestore,`stores/${this.storeId}/products`),t=K(i,J("nameKeywords","array-contains",e),ae(10)),o=yield U(t),d=K(i,J("sku","==",this.productSearch.toUpperCase()),ae(5)),u=yield U(d),y=new Map;o.docs.forEach(g=>{let V=g.data();y.set(g.id,this.attachSizeOptions(F({id:g.id},V)))}),u.docs.forEach(g=>{let V=g.data();y.set(g.id,this.attachSizeOptions(F({id:g.id},V)))}),this.searchResults=Array.from(y.values()),this.showSearchResults=this.searchResults.length>0}catch(i){console.error("Search error:",i),this.searchResults=[],this.showSearchResults=!1}})}addProductFromSearch(e){this.addProductToOrder(e),this.productSearch="",this.showSearchResults=!1,this.productSearchInput?.nativeElement?.focus()}buildSizeOptions(e){let i=Array.isArray(e.sizes)?e.sizes:[],t=Number(e.price??0),o=i.filter(b=>Number(b?.inventory??0)>0);o.length||(o=i);let d=[...o].sort((b,x)=>this.getSizeIndex(b.label)-this.getSizeIndex(x.label)),u=3,y=[],g=[];for(let b=0;b<d.length;b++){let x=d[b].label;if(!x)continue;let _=this.getSizeIndex(x),B=g.length?this.getSizeIndex(g[g.length-1]):null;!g.length||_!==Number.MAX_SAFE_INTEGER&&B!==null&&_===B+1?g.push(x):(g.length>=u&&y.push([...g]),g=[x])}g.length>=u&&y.push([...g]);let V=new Set(y.flat()),A=[],W=b=>{let x=i.find(_=>_.label===b);return Number(x?.price??t)};return y.forEach((b,x)=>{let _=b.reduce((B,te)=>B+W(te),0);A.push({id:`set-${b.join("|")}-${x}`,label:`${b[0]}-${b[b.length-1]}`,type:"set",sizes:b,price:_})}),d.forEach((b,x)=>{let _=b.label;!_||V.has(_)||A.push({id:`single-${_}-${x}`,label:_,type:"single",sizes:[_],price:Number(b.price??t)})}),A.length||i.forEach((b,x)=>{let _=b?.label||`Size-${x+1}`;A.push({id:`single-${_}-${x}`,label:_,type:"single",sizes:[_],price:Number(b?.price??t)})}),A}getSelectedOption(e){return e.sizeOptions.find(i=>i.id===e.selectedOptionId)}onSizeOptionChange(e){let i=this.getSelectedOption(e);i&&(e.price=i.price,e.total=e.price*e.qty,this.calculateTotals())}addProductWithOption(e,i,t){e.stopPropagation(),this.addProductToOrder(i,t)}addProductToOrder(e,i){let o=this.attachSizeOptions(e)._sizeOptions||[];if(!o.length){this.toast.show("Product out of stock","error");return}let d=i&&o.find(g=>g.id===i.id)||o[0],u=d.price??e.price??0,y=this.orderItems.find(g=>g.productId===e.id&&g.selectedOptionId===d.id);y?(y.qty+=1,y.total=y.price*y.qty):this.orderItems.push({productId:e.id,name:e.name||"Unknown",sku:e.sku||"",sizeOptions:o,selectedOptionId:d.id,qty:1,price:u,total:u,photo:e.photos?.[0]||""}),this.calculateTotals()}updateQuantity(e,i){e.qty=Math.max(1,e.qty+i),e.total=e.price*e.qty,this.calculateTotals()}removeItem(e){this.orderItems=this.orderItems.filter(i=>i!==e),this.calculateTotals()}loadCategories(){return P(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/category`),i=yield U(e);this.categories=i.docs.map(t=>F({id:t.id},t.data()))}catch(e){console.error("Error loading categories:",e)}})}loadCollections(){return P(this,null,function*(){try{let e=R(this.firestore,`stores/${this.storeId}/collections`),i=yield U(e);this.collections=i.docs.map(t=>F({id:t.id},t.data()))}catch(e){console.error("Error loading collections:",e)}})}filterByCategories(){this.selectedFilter="categories",this.filteredProducts=this.allProducts}filterByCollections(){this.selectedFilter="collections",this.filteredProducts=this.allProducts}calculateTotals(){if(this.totals.subtotal=this.orderItems.reduce((e,i)=>e+i.total,0),this.shippingSettings?.enabled){let e=this.shippingSettings.tiers||[],i=0;for(let t of e)if(this.totals.subtotal>=t.min&&(!t.max||this.totals.subtotal<=t.max)){i=t.rate||0;break}i===0&&this.shippingSettings.applyDefaultIfNoTier&&(i=this.shippingSettings.defaultRate||0),this.totals.shipping=i}else this.totals.shipping=0;this.totals.tax=this.totals.subtotal*.18,this.totals.total=this.totals.subtotal+this.totals.shipping+this.totals.tax,this.recalculateCreditNoteAdjustment(),this.showPaymentModal&&this.calculateChange()}getPayableTotal(){return Math.max(0,this.totals.total-this.creditNoteDeduction)}recalculateCreditNoteAdjustment(){if(!this.appliedCreditNote){this.creditNoteDeduction=0;return}let e=Number(this.appliedCreditNote.amount||0),i=Math.min(e,this.totals.total);this.creditNoteDeduction=Math.max(0,i),this.creditNoteDeduction===0&&(this.appliedCreditNote=null,this.creditNoteInput="")}applyCreditNote(){return P(this,null,function*(){if(!this.selectedCustomer){this.toast.show("Select a customer first","error");return}let e=this.creditNoteInput.trim().toUpperCase();if(!e){this.creditNoteError="Enter credit note number";return}try{this.creditNoteLookupLoading=!0,this.creditNoteError="";let i=yield this.fetchCreditNoteDetails(e);if(!i){this.creditNoteError="Credit note not found";return}let{noteData:t,noteRef:o}=i;this.appliedCreditNote=F({id:e,refPath:o.path},t),this.recalculateCreditNoteAdjustment(),this.calculateChange(),this.toast.show(`Credit note ${e} applied`,"success")}catch(i){console.error("Credit note lookup failed:",i),this.creditNoteError="Unable to apply credit note"}finally{this.creditNoteLookupLoading=!1}})}removeCreditNote(){this.appliedCreditNote=null,this.creditNoteInput="",this.creditNoteDeduction=0,this.creditNoteError="",this.calculateChange()}resetCreditNote(e=!1){if(e){this.removeCreditNote();return}this.appliedCreditNote&&this.recalculateCreditNoteAdjustment()}fetchCreditNoteDetails(e){return P(this,null,function*(){let i=D(this.firestore,`stores/${this.storeId}/creditNotes/${e}`),t=yield Z(i);if(!t.exists()){let u=yield this.findLegacyCreditNote(e);if(!u)return null;yield ve(i,Q(F({},u),{status:"issued",redeemedAmount:0,redeemedAt:null,redeemedOrderId:null,redeemedOrderNumber:null,redeemedBy:null}),{merge:!0}),t=yield Z(i)}let o=t.data();if(o.status&&o.status!=="issued")return this.creditNoteError="Credit note already used or invalid",null;let d=o.customerId||o.customer?.id||null;return d&&this.selectedCustomer&&d!==this.selectedCustomer.id?(this.creditNoteError="Credit note belongs to another customer",null):{noteRef:i,noteData:o}})}findLegacyCreditNote(e){return P(this,null,function*(){if(!this.selectedCustomer)return null;let i=R(this.firestore,`stores/${this.storeId}/orders`),t=K(i,J("customerId","==",this.selectedCustomer.id),Ce("createdAt","desc"),ae(25)),o=yield U(t);for(let d of o.docs){let u=d.data(),g=(u.creditNotes||[]).find(V=>V.id===e);if(g)return Q(F({},g),{orderId:d.id,orderNumber:u.orderNumber||d.id,storeId:this.storeId,customerId:u.customerId||this.selectedCustomer.id,amount:g.amount||g.returnTotal||0,subtotal:g.subtotal||g.returnSubtotal||0,tax:g.tax||{cgst:0,sgst:0,igst:0,total:0},items:g.items||[],notes:g.notes||"",issuedBy:g.issuedBy||"system",createdAt:g.createdAt||H.now()})}return null})}openPaymentModal(){if(this.orderItems.length===0){this.toast.show("Please add products to order","error");return}this.showPaymentModal=!0,this.cashAmount=this.getPayableTotal(),this.calculateChange()}calculateChange(){let e=this.getPayableTotal();this.paymentMethod==="cash"&&this.cashAmount>=e?this.change=Math.round((this.cashAmount-e)*100)/100:this.change=0,this.cashAmount&&(this.cashAmount=Math.round(this.cashAmount*100)/100)}toggleMultiplePayment(e){let i=this.multiplePayments.find(t=>t.method===e);if(i)if(i.enabled=!i.enabled,!i.enabled)i.amount=0;else{let t=this.multiplePayments.filter(u=>u.enabled).length,o=this.calculateMultiplePaymentTotal(),d=this.getPayableTotal()-o;t===1?i.amount=this.getPayableTotal():(t===2&&d>0,i.amount=0)}}calculateMultiplePaymentTotal(){return this.multiplePayments.filter(e=>e.enabled).reduce((e,i)=>e+(i.amount||0),0)}getMaxAmountForPayment(e){let i=this.multiplePayments.find(o=>o.method===e);if(!i||!i.enabled)return 0;let t=this.multiplePayments.filter(o=>o.enabled&&o.method!==e).reduce((o,d)=>o+(d.amount||0),0);return Math.max(0,this.getPayableTotal()-t)}roundPaymentAmount(e){e.amount!==null&&e.amount!==void 0?e.amount=Math.round(e.amount*100)/100:e.amount=0}onMultiplePaymentAmountChange(e){let i=this.multiplePayments.find(d=>d.method===e);if(!i||!i.enabled)return;i.amount!==null&&i.amount!==void 0&&(i.amount=Math.round(i.amount*100)/100);let t=this.multiplePayments.filter(d=>d.enabled&&d.method!==e);if(t.length===0)return;let o=i.amount||0;if(t.length===1){let d=t[0];if(d.amount>=this.getPayableTotal()-.01)d.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let u=Math.max(0,this.getPayableTotal()-o);d.amount=Math.round(u*100)/100}}else{let d=t[0];if(d.amount>=this.getPayableTotal()-.01)d.amount=Math.max(0,Math.round((this.getPayableTotal()-o)*100)/100);else{let u=Math.max(0,this.getPayableTotal()-o);d.amount=Math.round(u*100)/100}for(let u=1;u<t.length;u++)t[u].amount=0}}getRemainingMultiplePayment(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,this.getPayableTotal()-e)}getMultiplePaymentChange(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,e-this.getPayableTotal())}isMultiplePaymentValid(){let e=this.calculateMultiplePaymentTotal();return this.multiplePayments.some(t=>t.enabled)&&e>=this.getPayableTotal()}getMultiplePaymentMethodString(){return`Multiple (${this.multiplePayments.filter(i=>i.enabled&&i.amount>0).map(i=>`${i.method.charAt(0).toUpperCase()+i.method.slice(1)}: \u20B9${i.amount.toFixed(2)}`).join(", ")})`}processPayment(){return P(this,null,function*(){if(this.paymentMethod==="multiple"&&!this.isMultiplePaymentValid()){this.toast.show("Total payment amount must equal or exceed the order total","error");return}let e=this.getPayableTotal();if(this.paymentMethod==="cash"&&this.cashAmount<e){this.toast.show("Insufficient cash amount","error");return}if(!this.selectedCustomer){this.toast.show("Please select a customer","error");return}this.loading=!0;let i=this.appliedCreditNote,t=this.creditNoteDeduction;try{let o=yield this.authService.getCurrentUserId();if(!o)throw new Error("User not authenticated");let d=Math.round(this.totals.total*100)/100,u={channel:"POS",paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,pricingMode:this.pricingMode,status:this.status==="publish"?"Completed":"Draft",createdAt:H.now(),firstName:this.selectedCustomer.firstName||"",lastName:this.selectedCustomer.lastName||"",email:this.selectedCustomer.email||"",phone:this.selectedCustomer.phone||"",address:this.selectedCustomer.address||"",apartment:this.selectedCustomer.apartment||"",landmark:this.selectedCustomer.landmark||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||"",customerId:this.selectedCustomer.id,items:this.orderItems.map(x=>{let _=this.getSelectedOption(x);return{id:x.productId,productId:x.productId,name:x.name,quantity:x.qty,unitPrice:x.price,total:x.total,selectedSize:_?.label||"",selectedSizes:_?.sizes||[],isSet:_?.type==="set",photos:[x.photo].filter(Boolean)}}),subtotal:this.totals.subtotal,discount:0,shipping:this.totals.shipping,tax:{cgst:0,sgst:0,igst:this.totals.tax,total:this.totals.tax},total:d,originalTotal:d,balance:e,invoiceFormat:this.invoiceFormat,payments:[]};i&&(u.creditNoteAdjustment={creditNoteId:i.id,creditNoteAmount:t,originalTotal:d,appliedAt:H.now()},u.payments.push({amount:t,mode:"credit-note",creditNoteId:i.id,createdAt:H.now()}));let y=this.generateOrderNumber();u.orderNumber=y;let g="",V=i?D(this.firestore,i.refPath||`stores/${this.storeId}/creditNotes/${i.id}`):null,A=null,W=null,b=null;yield we(this.firestore,x=>P(this,null,function*(){let _=[],B=[];for(let z of this.orderItems){let O=D(this.firestore,`stores/${this.storeId}/products/${z.productId}`);_.push(O);let Y=yield x.get(O);B.push({ref:O,snap:Y,item:z})}if(V){if(A=yield x.get(V),!A.exists())throw new Error("Credit note not found");let z=A.data();if(z.status&&z.status!=="issued")throw new Error("Credit note already used or void");let O=z.customerId||z.customer?.id||null;if(O&&O!==this.selectedCustomer.id)throw new Error("Credit note belongs to another customer");W=D(this.firestore,`stores/${this.storeId}/orders/${z.orderId}`),b=yield x.get(W)}let te=D(R(this.firestore,`stores/${this.storeId}/orders`));g=te.id,x.set(te,u);for(let{ref:z,snap:O,item:Y}of B)if(O.exists()){let Xe=O.data()?.sizes||[],je=this.getSelectedOption(Y),qe=Xe.map(oe=>je?.sizes?.includes(oe.label)?Q(F({},oe),{inventory:Math.max(0,(oe.inventory||0)-Y.qty)}):oe);x.update(z,{sizes:qe})}if(V){let z=H.now();if(x.update(V,{status:"redeemed",redeemedAt:z,redeemedOrderId:g,redeemedOrderNumber:y,redeemedAmount:t,redeemedBy:o}),W&&b?.exists()){let Y=(b.data().creditNotes||[]).map(ie=>ie.id===i.id?Q(F({},ie),{status:"redeemed",redeemedAt:z,redeemedOrderId:g,redeemedOrderNumber:y,redeemedAmount:t,redeemedBy:o}):ie);x.update(W,{creditNotes:Y})}}})),this.toast.show("Order saved successfully!","success");try{let x={orderId:g,orderNumber:y,date:new Date,customer:{name:`${this.selectedCustomer.firstName||""} ${this.selectedCustomer.lastName||""}`.trim(),phone:this.selectedCustomer.phone||"",email:this.selectedCustomer.email||"",address:this.selectedCustomer.address||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||""},items:this.orderItems.map(_=>{let B=this.getSelectedOption(_);return{name:_.name,sku:_.sku,size:B?.label||"",quantity:_.qty,unitPrice:_.price,total:_.total}}),subtotal:this.totals.subtotal,shipping:this.totals.shipping,tax:this.totals.tax,total:d,paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,storeName:this.storeInfo?.name||"Store",storeAddress:this.storeInfo?.address||"",storePhone:this.storeInfo?.phone||"",storeEmail:this.storeInfo?.email||""};yield this.invoiceService.downloadInvoice(x,this.invoiceFormat)}catch(x){console.error("Invoice download error:",x),this.toast.show("Order saved but invoice download failed","error")}this.orderItems=[],this.selectedCustomer=null,this.customerSearch="",this.removeCreditNote(),this.calculateTotals(),this.showPaymentModal=!1}catch(o){console.error("Payment error:",o);let d="Failed to process payment";o.message?d=o.message:o.code&&(d=`Error: ${o.code}`),this.toast.show(d,"error")}finally{this.loading=!1}})}saveAndPrint(){this.status="publish",this.openPaymentModal()}multiplePay(){this.paymentMethod="multiple",this.multiplePayments.forEach(e=>{e.enabled=!1,e.amount=0}),this.openPaymentModal()}cashPay(){this.paymentMethod="cash",this.openPaymentModal()}getTruncatedTitle(e){if(!e)return"";let i=e.trim().split(/\s+/);return i.length<=2?e:i.slice(0,2).join(" ")+"..."}static \u0275fac=function(i){return new(i||a)(G(xe),G(be),G(Le),G(Oe),G(_e),G(De))};static \u0275cmp=le({type:a,selectors:[["app-pos"]],viewQuery:function(i,t){if(i&1&&ce(Ye,5),i&2){let o;me(o=pe())&&(t.productSearchInput=o.first)}},hostBindings:function(i,t){i&1&&f("click",function(d){return t.handleClickOutside(d)},!1,de)},standalone:!0,features:[ue],decls:107,vars:35,consts:[["productSearchInput",""],[1,"pos-container"],[1,"pos-layout"],[1,"pos-left-panel"],[1,"add-product-section"],[1,"search-box"],[1,"bi","bi-search"],["type","text","placeholder","Search product name / SKU / scan bar code",1,"form-control",3,"ngModelChange","input","ngModel"],[1,"bi","bi-upc-scan","barcode-icon"],[1,"search-results"],[1,"form-row"],[1,"form-group"],[1,"customer-dropdown"],["type","text","placeholder","Select customer",1,"form-control",3,"ngModelChange","input","focus","ngModel"],[1,"btn","btn-success","btn-sm",3,"click"],[1,"bi","bi-plus-lg"],[1,"customer-dropdown-menu"],[1,"form-control",3,"ngModelChange","ngModel"],["value","draft"],["value","publish"],["value","format1"],["value","format2"],["value","format3"],[1,"order-summary"],[1,"order-table"],[1,"payment-summary"],[1,"summary-row"],["class","credit-note-section",4,"ngIf"],[1,"summary-row","credit-note-row"],[1,"summary-row","total-row"],[1,"action-buttons"],[1,"btn","btn-success","btn-lg",3,"click","disabled"],[1,"bi","bi-check-circle"],[1,"btn","btn-primary","btn-lg",3,"click","disabled"],[1,"bi","bi-credit-card"],[1,"btn","btn-secondary","btn-lg",3,"click","disabled"],[1,"bi","bi-cash-coin"],[1,"pos-right-panel"],[1,"filter-buttons"],[1,"btn","btn-success",3,"click"],[1,"products-grid"],[1,"empty-state"],[1,"modal-overlay"],[1,"search-result-item"],[1,"search-result-item",3,"click"],["alt","",1,"result-image",3,"src"],[1,"result-info"],[1,"result-name"],[1,"result-sku"],[1,"result-price"],[1,"customer-item"],[1,"customer-item",3,"click"],[1,"customer-name"],[1,"customer-contact"],["colspan","6",1,"text-center","text-muted"],[1,"product-cell"],["alt","",1,"product-thumb",3,"src"],[1,"product-name"],[1,"product-sku"],[1,"form-control","form-control-sm",3,"ngModelChange","change","ngModel"],[3,"value"],[1,"quantity-controls"],[1,"btn","btn-sm",3,"click"],[1,"btn","btn-sm","btn-danger",3,"click"],[1,"bi","bi-x"],[1,"credit-note-section"],[1,"form-label"],[1,"credit-note-input"],["type","text","placeholder","Enter credit note number",1,"form-control",3,"ngModelChange","ngModel","disabled"],[1,"btn","btn-outline-primary",3,"click","disabled"],[1,"btn","btn-outline-secondary"],[1,"text-danger","small","mt-1"],[1,"text-success","small","mt-1"],[1,"btn","btn-outline-secondary",3,"click"],[1,"product-card"],[1,"product-card",3,"click"],["alt","",1,"product-image",3,"src"],[1,"product-code"],[1,"product-description"],[1,"size-chip-row"],[1,"size-chip",3,"set"],[1,"size-chip",3,"click"],[1,"modal-overlay",3,"click"],[1,"modal-content",3,"click"],[1,"modal-header"],[1,"btn-close",3,"click"],[1,"modal-body"],[3,"ngSubmit"],[1,"row","g-3"],[1,"col-md-6"],["type","text","name","firstName","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","lastName",1,"form-control",3,"ngModelChange","ngModel"],["type","tel","name","phone","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","email","name","email","required","",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-12"],["type","text","name","address",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-md-4"],["type","text","name","city",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","state",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","pin",1,"form-control",3,"ngModelChange","ngModel"],[1,"modal-actions","mt-3"],["type","button",1,"btn","btn-secondary",3,"click"],["type","submit",1,"btn","btn-success",3,"disabled"],[1,"modal-content","payment-modal",3,"click"],[1,"payment-total"],[1,"small","text-muted"],[1,"payment-methods"],[1,"payment-options"],[1,"bi","bi-cash"],[1,"bi","bi-phone"],[1,"bi","bi-wallet"],[1,"cash-payment"],[1,"multiple-payment"],[1,"modal-actions"],[1,"btn","btn-secondary",3,"click"],["type","number","placeholder","Enter amount",1,"form-control","form-control-lg",3,"ngModelChange","input","ngModel"],[1,"change-amount"],[1,"multiple-payment-methods"],[1,"multiple-payment-item"],[1,"multiple-payment-summary"],[1,"summary-row","change-row"],[1,"summary-row","remaining-row"],[1,"payment-checkbox"],["type","checkbox",3,"change","id","checked"],[1,"payment-method-label",3,"for"],[1,"payment-amount-input"],["type","number","placeholder","Enter amount","min","0","step","0.01",1,"form-control",3,"ngModelChange","input","blur","ngModel"]],template:function(i,t){if(i&1){let o=$();n(0,"div",1)(1,"div",2)(2,"div",3)(3,"div",4)(4,"div",5),w(5,"i",6),n(6,"input",7,0),T("ngModelChange",function(u){return m(o),M(t.productSearch,u)||(t.productSearch=u),p(u)}),f("input",function(){return m(o),p(t.searchProducts())}),r(),w(8,"i",8),r(),N(9,et,3,0,"div",9),r(),n(10,"div",10)(11,"div",11)(12,"label"),l(13,"Customer"),r(),n(14,"div",12)(15,"input",13),T("ngModelChange",function(u){return m(o),M(t.customerSearch,u)||(t.customerSearch=u),p(u)}),f("input",function(){return m(o),p(t.filterCustomers())})("focus",function(){return m(o),p(t.filterCustomers())}),r(),n(16,"button",14),f("click",function(){return m(o),p(t.openAddCustomerModal())}),w(17,"i",15),r(),N(18,it,3,0,"div",16),r()(),n(19,"div",11)(20,"label"),l(21,"Status"),r(),n(22,"select",17),T("ngModelChange",function(u){return m(o),M(t.status,u)||(t.status=u),p(u)}),n(23,"option",18),l(24,"Draft"),r(),n(25,"option",19),l(26,"Publish"),r()()(),n(27,"div",11)(28,"label"),l(29,"Invoice Format"),r(),n(30,"select",17),T("ngModelChange",function(u){return m(o),M(t.invoiceFormat,u)||(t.invoiceFormat=u),p(u)}),n(31,"option",20),l(32,"Format 1 (Classic) \u2B50 Default"),r(),n(33,"option",21),l(34,"Format 2 (Modern)"),r(),n(35,"option",22),l(36,"Format 3 (Compact)"),r()()()(),n(37,"div",23)(38,"h6"),l(39,"Order Summary"),r(),n(40,"table",24)(41,"thead")(42,"tr")(43,"th"),l(44,"PRODUCT"),r(),n(45,"th"),l(46,"SIZES"),r(),n(47,"th"),l(48,"QTY"),r(),n(49,"th"),l(50,"PRICE"),r(),n(51,"th"),l(52,"TOTAL"),r(),w(53,"th"),r()(),n(54,"tbody"),N(55,ot,3,0,"tr")(56,at,2,0),r()()(),n(57,"div",25)(58,"h6"),l(59,"Payment Summary"),r(),n(60,"div",26)(61,"span"),l(62,"Subtotal (Gross Base):"),r(),n(63,"span"),l(64),I(65,"number"),r()(),n(66,"div",26)(67,"span"),l(68,"Shipping:"),r(),n(69,"span"),l(70),I(71,"number"),r()(),n(72,"div",26)(73,"span"),l(74,"Tax:"),r(),n(75,"span"),l(76),I(77,"number"),r()(),N(78,ct,10,7,"div",27)(79,mt,6,4,"div",28),n(80,"div",29)(81,"span"),l(82,"Payable Total:"),r(),n(83,"span"),l(84),I(85,"number"),r()()(),n(86,"div",30)(87,"button",31),f("click",function(){return m(o),p(t.saveAndPrint())}),w(88,"i",32),l(89," Save & Print "),r(),n(90,"button",33),f("click",function(){return m(o),p(t.multiplePay())}),w(91,"i",34),l(92," Multiple Pay "),r(),n(93,"button",35),f("click",function(){return m(o),p(t.cashPay())}),w(94,"i",36),l(95," Cash "),r()()(),n(96,"div",37)(97,"div",38)(98,"button",39),f("click",function(){return m(o),p(t.filterByCategories())}),l(99," All Categories "),r(),n(100,"button",39),f("click",function(){return m(o),p(t.filterByCollections())}),l(101," All Collections "),r()(),n(102,"div",40),N(103,pt,3,0,"div",41)(104,ft,2,0),r()()()(),N(105,xt,47,10,"div",42)(106,kt,37,29,"div",42)}i&2&&(s(6),E("ngModel",t.productSearch),s(3),C(t.showSearchResults&&t.searchResults.length>0?9:-1),s(6),E("ngModel",t.customerSearch),s(3),C(t.showCustomerDropdown&&t.customers.length>0?18:-1),s(4),E("ngModel",t.status),s(8),E("ngModel",t.invoiceFormat),s(25),C(t.orderItems.length===0?55:56),s(9),v("\u20B9",k(65,23,t.totals.subtotal,"1.2-2"),""),s(6),v("\u20B9",k(71,26,t.totals.shipping,"1.2-2"),""),s(6),v("\u20B9",k(77,29,t.totals.tax,"1.2-2"),""),s(2),S("ngIf",t.selectedCustomer),s(),C(t.creditNoteDeduction>0?79:-1),s(5),v("\u20B9",k(85,32,t.getPayableTotal(),"1.2-2"),""),s(3),S("disabled",t.orderItems.length===0||t.loading),s(3),S("disabled",t.orderItems.length===0||t.loading),s(3),S("disabled",t.orderItems.length===0||t.loading),s(5),X("active",t.selectedFilter==="categories"),s(2),X("active",t.selectedFilter==="collections"),s(3),C(t.filteredProducts.length===0?103:104),s(2),C(t.showAddCustomerModal?105:-1),s(),C(t.showPaymentModal?106:-1))},dependencies:[fe,he,ge,Ae,Ie,Ve,$e,Se,ke,Ne,Pe,Ee,Fe,ze,Te,Me],styles:[`.pos-container{height:calc(100vh - 60px);background:#f5f5f5;padding:1rem;overflow:hidden}.pos-layout{display:grid;grid-template-columns:1.5fr 1fr;gap:1rem;height:100%}.pos-left-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.add-product-section{margin-bottom:1.5rem;position:relative}.search-box{display:flex;gap:.5rem;align-items:center;position:relative}.search-box i:first-child{position:absolute;left:12px;color:#666;z-index:1}.search-box .barcode-icon{position:absolute;right:12px;color:#666;z-index:1;font-size:1.1rem;cursor:pointer}.search-box .barcode-icon:hover{color:#28a745}.search-box input{flex:1;padding-left:35px;padding-right:40px}.search-results{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:300px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.search-result-item{display:flex;align-items:center;padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.search-result-item:hover{background:#f8f9fa}.search-result-item:last-child{border-bottom:none}.result-image{width:50px;height:50px;object-fit:cover;border-radius:4px;margin-right:.75rem}.result-info{flex:1}.result-name{font-weight:500;margin-bottom:.25rem}.result-sku{font-size:.85rem;color:#666;margin-bottom:.25rem}.result-price{font-weight:600;color:#28a745}.form-row{display:grid;grid-template-columns:2fr 1fr 1fr;gap:1rem;margin-bottom:1.5rem}.form-group{position:relative}.form-group label{font-size:.85rem;font-weight:500;margin-bottom:.25rem;display:block;color:#333}.customer-dropdown{position:relative;display:flex;gap:.25rem}.customer-dropdown-menu{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:200px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.customer-item{padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.customer-item:hover{background:#f8f9fa}.customer-item:last-child{border-bottom:none}.customer-name{font-weight:500;margin-bottom:.25rem}.customer-contact{font-size:.85rem;color:#666}.order-summary{flex:1;margin-bottom:1.5rem;overflow-y:auto;overflow-x:hidden;min-width:0;min-height:200px}.order-summary h6{font-weight:600;margin-bottom:1rem;color:#333}.order-table{width:100%;border-collapse:collapse;font-size:.9rem;table-layout:fixed;min-width:0}.order-table thead{background:#f8f9fa;position:sticky;top:0}.order-table th{padding:.5rem;text-align:left;font-weight:600;font-size:.8rem;color:#666;border-bottom:2px solid #dee2e6;white-space:nowrap}.order-table th:nth-child(1){width:35%}.order-table th:nth-child(2){width:15%}.order-table th:nth-child(3){width:12%}.order-table th:nth-child(4){width:13%}.order-table th:nth-child(5){width:15%}.order-table th:nth-child(6){width:10%}.order-table td{padding:.5rem;border-bottom:1px solid #f0f0f0;vertical-align:middle;word-wrap:break-word;overflow:hidden;text-overflow:ellipsis;max-width:0}.order-table td:nth-child(1){overflow:hidden;max-width:0}.order-table td select{width:100%;max-width:100%;font-size:.8rem;padding:.25rem}.product-cell{display:flex;align-items:center;gap:.5rem;min-width:0;max-width:100%}.product-cell>div{flex:1;min-width:0;max-width:100%;overflow:hidden}.product-thumb{width:40px;height:40px;object-fit:cover;border-radius:4px;flex-shrink:0}.product-name{font-weight:500;font-size:.85rem;margin-bottom:.25rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:100%;display:block}.product-sku{font-size:.75rem;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;max-width:100%}.quantity-controls{display:flex;align-items:center;gap:.5rem}.quantity-controls button{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center}.payment-summary{background:#f8f9fa;padding:1rem;border-radius:4px;margin-bottom:1.5rem}.payment-summary h6{font-weight:600;margin-bottom:.75rem;color:#333}.summary-row{display:flex;justify-content:space-between;padding:.5rem 0;font-size:.9rem}.total-row{border-top:2px solid #dee2e6;margin-top:.5rem;padding-top:.75rem;font-weight:700;font-size:1.1rem;color:#28a745}.action-buttons{display:flex;gap:.75rem}.action-buttons .btn{flex:1;padding:.75rem;font-weight:600}.pos-right-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.filter-buttons{display:flex;gap:.75rem;margin-bottom:1.5rem}.filter-buttons .btn{flex:1;padding:.75rem;font-weight:600}.filter-buttons .btn.active{background:#28a745;border-color:#28a745;color:#fff}.products-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:1rem;flex:1}.product-card{cursor:pointer;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;transition:transform .2s,box-shadow .2s}.product-card:hover{transform:translateY(-2px);box-shadow:0 4px 12px #00000026}.product-image{width:100%;height:120px;object-fit:cover}.product-code{padding:.5rem;font-size:.85rem;font-weight:600;color:#333;background:#f8f9fa}.product-description{padding:.5rem;font-size:.85rem;color:#666;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.size-chip-row{display:flex;flex-wrap:wrap;gap:6px;padding:.5rem;padding-top:0}.size-chip{border:1px solid #d0d7de;background:#fff;border-radius:999px;font-size:12px;padding:2px 10px;cursor:pointer;transition:all .2s ease;line-height:1.4}.size-chip.set{font-size:8px;border-color:#0d6efd;color:#0d6efd;font-weight:600;background:#e7f1ff}.size-chip:hover{border-color:#0d6efd;color:#0d6efd}.empty-state{text-align:center;padding:3rem;color:#999}.modal-overlay{position:fixed;inset:0;background:#00000080;display:flex;align-items:center;justify-content:center;z-index:2000}.modal-content{background:#fff;border-radius:8px;width:90%;max-width:600px;max-height:90vh;overflow-y:auto;box-shadow:0 4px 20px #0000004d}.modal-header{display:flex;justify-content:space-between;align-items:center;padding:1.5rem;border-bottom:1px solid #e0e0e0}.modal-header h5{margin:0;font-weight:600}.btn-close{background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;width:30px;height:30px;display:flex;align-items:center;justify-content:center;padding:0}.btn-close:hover{color:#333}.modal-body{padding:1.5rem}.payment-modal{max-width:500px}.payment-total{text-align:center;padding:1.5rem;background:#f8f9fa;border-radius:4px;margin-bottom:1.5rem}.payment-total h3{margin:0;color:#28a745;font-size:2rem}.payment-methods{margin-bottom:1.5rem}.payment-options{display:grid;grid-template-columns:repeat(2,1fr);gap:.75rem;margin-top:.75rem}.payment-options button{padding:1rem;font-size:1rem;display:flex;flex-direction:column;align-items:center;gap:.5rem}.payment-options button.active{background:#007bff;color:#fff;border-color:#007bff}.payment-options button.disabled{opacity:.5;cursor:not-allowed;pointer-events:none}.cash-payment{margin-bottom:1.5rem}.change-amount{margin-top:.75rem;padding:.75rem;background:#d4edda;border-radius:4px;text-align:center;color:#155724}.multiple-payment{margin-bottom:1.5rem}.multiple-payment-methods{display:flex;flex-direction:column;gap:1rem;margin-top:.75rem}.multiple-payment-item{display:flex;align-items:center;gap:1rem;padding:.75rem;border:1px solid #e0e0e0;border-radius:8px;background:#f8f9fa}.payment-checkbox{display:flex;align-items:center;flex:1;min-width:150px}.payment-checkbox input[type=checkbox]{width:18px;height:18px;margin-right:.75rem;cursor:pointer}.payment-method-label{display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:500;-webkit-user-select:none;user-select:none}.payment-amount-input{flex:1;max-width:200px;position:relative}.payment-amount-input input{width:100%}.payment-amount-input input.is-invalid{border-color:#dc3545;background-color:#fff5f5}.payment-amount-input .invalid-feedback{position:absolute;top:100%;left:0;width:100%;margin-top:.25rem;font-size:.875rem;color:#dc3545;background:#fff;padding:.25rem .5rem;border-radius:4px;box-shadow:0 2px 4px #0000001a;z-index:10}.multiple-payment-summary{margin-top:1.5rem;padding:1rem;background:#f8f9fa;border-radius:8px;border:1px solid #e0e0e0}.summary-row{display:flex;justify-content:space-between;align-items:center;padding:.5rem 0;font-size:.95rem}.summary-row:not(:last-child){border-bottom:1px solid #e0e0e0}.summary-row strong{font-size:1.1rem;color:#333}.change-row{color:#155724;background:#d4edda;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.remaining-row{color:#856404;background:#fff3cd;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.modal-actions{display:flex;gap:.75rem;justify-content:flex-end}@media (max-width: 1200px){.pos-layout{grid-template-columns:1fr;grid-template-rows:auto 1fr}.pos-right-panel{max-height:400px}}@media (max-width: 768px){.form-row{grid-template-columns:1fr}.action-buttons{flex-direction:column}.products-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}
`],encapsulation:2})}return a})();var qt=[{path:"",component:We,data:{title:"Point of Sale",breadcrumb:[{label:"POS",link:""}]}}];export{qt as posRoutes};
