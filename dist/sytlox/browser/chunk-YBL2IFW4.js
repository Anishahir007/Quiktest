import{a as Te}from"./chunk-JE4SLKSH.js";import{a as Me}from"./chunk-2BA5NIYY.js";import{a as ze}from"./chunk-P6KQUN7B.js";import"./chunk-FK6H3RFT.js";import{a as ke}from"./chunk-K4ZXUVCT.js";import{A as L,B as X,C as l,D as N,Gb as H,H as E,Hb as me,J as C,Ja as ae,Kb as ce,L as A,La as se,Lb as z,N as b,Nb as O,Ob as U,P as ee,Pa as le,Pb as R,Q as B,R as W,Ra as de,Rb as Y,S as n,T as r,U as f,Ub as Q,Vb as pe,X as I,Y as g,Z as p,_b as G,aa as te,ba as ie,bc as ue,ca as oe,cc as he,dc as ge,ea as a,ec as fe,fa as $,fc as xe,ga as y,gc as _e,ha as ne,hc as be,j as Z,jc as ye,ka as w,kc as Ce,la as v,lc as we,ma as S,na as re,nc as ve,o as J,oc as Se,s as m,sc as Pe,t as c,ua as M,wa as k}from"./chunk-O5S42MUH.js";import{a as V,b as q,e as Fe,g as P}from"./chunk-RA2WU32H.js";var Ee=Fe(ze());var Ie=(()=>{class s{downloadInvoice(e,i){return P(this,null,function*(){let t=this.getInvoiceTemplate(e,i),o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=t,document.body.appendChild(o);try{yield new Promise(D=>setTimeout(D,100));let d=yield(0,Ee.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),u=new Te("p","mm","a4"),T=u.internal.pageSize.getWidth(),_=d.height*T/d.width,x=d.toDataURL("image/png");u.addImage(x,"PNG",0,0,T,_,"","FAST");let F=`Invoice-${e.orderNumber||e.orderId}-${new Date().getTime()}.pdf`;u.save(F),document.body.removeChild(o)}catch(d){console.error("Error generating PDF:",d),this.printInvoice(e,i),document.body.removeChild(o)}})}printInvoice(e,i){let t=this.getInvoiceTemplate(e,i),o=window.open("","_blank");if(!o){alert("Please allow popups to print invoice");return}o.document.write(t),o.document.close(),o.onload=()=>{setTimeout(()=>{o.print()},250)}}getInvoiceTemplate(e,i){switch(i){case"format1":return this.getFormat1Template(e);case"format2":return this.getFormat2Template(e);case"format3":return this.getFormat3Template(e);default:return this.getFormat1Template(e)}}getFormat1Template(e){return`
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
    `}formatDate(e){return new Intl.DateTimeFormat("en-IN",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(e)}static \u0275fac=function(i){return new(i||s)};static \u0275prov=Z({token:s,factory:s.\u0275fac,providedIn:"root"})}return s})();var Be=["productSearchInput"],K=(s,h)=>h.id,We=(s,h)=>h.productId+h.selectedSize,Re=(s,h)=>h.method;function De(s,h){if(s&1){let e=I();n(0,"div",42),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.addProductFromSearch(t))}),f(1,"img",43),n(2,"div",44)(3,"div",45),a(4),r(),n(5,"div",46),a(6),r(),n(7,"div",47),a(8),r()()()}if(s&2){let e=h.$implicit;l(),C("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",L),l(3),$(e.name),l(2),y("SKU: ",e.sku,""),l(2),y("\u20B9",e.price,"")}}function Oe(s,h){if(s&1&&(n(0,"div",9),B(1,De,9,4,"div",41,K),r()),s&2){let e=p();l(),W(e.searchResults)}}function je(s,h){if(s&1){let e=I();n(0,"div",49),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.selectCustomer(t))}),n(1,"div",50),a(2),r(),n(3,"div",51),a(4),r()()}if(s&2){let e=h.$implicit;l(2),$(e.fullName),l(2),ne("",e.phone," | ",e.email,"")}}function qe(s,h){if(s&1&&(n(0,"div",16),B(1,je,5,3,"div",48,K),r()),s&2){let e=p();l(),W(e.customers)}}function Le(s,h){s&1&&(n(0,"tr")(1,"td",52),a(2,"No items in cart"),r()())}function Ue(s,h){if(s&1&&(n(0,"option",58),a(1),r()),s&2){let e=h.$implicit;C("value",e),l(),$(e)}}function Qe(s,h){if(s&1){let e=I();n(0,"tr")(1,"td")(2,"div",53),f(3,"img",54),n(4,"div")(5,"div",55),a(6),r(),n(7,"div",56),a(8),r()()()(),n(9,"td")(10,"select",57),S("ngModelChange",function(t){let o=m(e).$implicit;return v(o.selectedSize,t)||(o.selectedSize=t),c(t)}),g("change",function(){m(e);let t=p(2);return c(t.calculateTotals())}),B(11,Ue,2,2,"option",58,ee),r()(),n(13,"td")(14,"div",59)(15,"button",60),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.updateQuantity(t,-1))}),a(16,"-"),r(),n(17,"span"),a(18),r(),n(19,"button",60),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.updateQuantity(t,1))}),a(20,"+"),r()()(),n(21,"td"),a(22),M(23,"number"),r(),n(24,"td"),a(25),M(26,"number"),r(),n(27,"td")(28,"button",61),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.removeItem(t))}),f(29,"i",62),r()()()}if(s&2){let e=h.$implicit;l(3),C("src",e.photo||"/assets/placeholder.png",L),l(3),$(e.name),l(2),$(e.sku),l(2),w("ngModel",e.selectedSize),l(),W(e.sizes),l(7),$(e.qty),l(4),y("\u20B9",k(23,7,e.price,"1.2-2"),""),l(3),y("\u20B9",k(26,10,e.total,"1.2-2"),"")}}function Ge(s,h){if(s&1&&B(0,Qe,30,13,"tr",null,We),s&2){let e=p();W(e.orderItems)}}function He(s,h){s&1&&(n(0,"div",39)(1,"p"),a(2,"No products available"),r()())}function Ye(s,h){if(s&1){let e=I();n(0,"div",64),g("click",function(){let t=m(e).$implicit,o=p(2);return c(o.addProductToOrder(t))}),f(1,"img",65),n(2,"div",66),a(3),r(),n(4,"div",67),a(5),r()()}if(s&2){let e=h.$implicit;l(),C("src",(e.photos==null?null:e.photos[0])||"/assets/placeholder.png",L),l(2),$(e.sku),l(2),$(e.name)}}function Ke(s,h){if(s&1&&B(0,Ye,6,3,"div",63,K),s&2){let e=p();W(e.filteredProducts)}}function Ze(s,h){if(s&1){let e=I();n(0,"div",68),g("click",function(){m(e);let t=p();return c(t.closeAddCustomerModal())}),n(1,"div",69),g("click",function(t){return m(e),c(t.stopPropagation())}),n(2,"div",70)(3,"h5"),a(4,"Add New Customer"),r(),n(5,"button",71),g("click",function(){m(e);let t=p();return c(t.closeAddCustomerModal())}),a(6,"\xD7"),r()(),n(7,"div",72)(8,"form",73),g("ngSubmit",function(){m(e);let t=p();return c(t.saveNewCustomer())}),n(9,"div",74)(10,"div",75)(11,"label",76),a(12,"First Name *"),r(),n(13,"input",77),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.firstName,t)||(o.newCustomer.firstName=t),c(t)}),r()(),n(14,"div",75)(15,"label",76),a(16,"Last Name"),r(),n(17,"input",78),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.lastName,t)||(o.newCustomer.lastName=t),c(t)}),r()(),n(18,"div",75)(19,"label",76),a(20,"Phone *"),r(),n(21,"input",79),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.phone,t)||(o.newCustomer.phone=t),c(t)}),r()(),n(22,"div",75)(23,"label",76),a(24,"Email *"),r(),n(25,"input",80),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.email,t)||(o.newCustomer.email=t),c(t)}),r()(),n(26,"div",81)(27,"label",76),a(28,"Address"),r(),n(29,"input",82),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.address,t)||(o.newCustomer.address=t),c(t)}),r()(),n(30,"div",83)(31,"label",76),a(32,"City"),r(),n(33,"input",84),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.city,t)||(o.newCustomer.city=t),c(t)}),r()(),n(34,"div",83)(35,"label",76),a(36,"State"),r(),n(37,"input",85),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.state,t)||(o.newCustomer.state=t),c(t)}),r()(),n(38,"div",83)(39,"label",76),a(40,"PIN"),r(),n(41,"input",86),S("ngModelChange",function(t){m(e);let o=p();return v(o.newCustomer.pin,t)||(o.newCustomer.pin=t),c(t)}),r()()(),n(42,"div",87)(43,"button",88),g("click",function(){m(e);let t=p();return c(t.closeAddCustomerModal())}),a(44,"Cancel"),r(),n(45,"button",89),a(46),r()()()()()()}if(s&2){let e=p();l(13),w("ngModel",e.newCustomer.firstName),l(4),w("ngModel",e.newCustomer.lastName),l(4),w("ngModel",e.newCustomer.phone),l(4),w("ngModel",e.newCustomer.email),l(4),w("ngModel",e.newCustomer.address),l(4),w("ngModel",e.newCustomer.city),l(4),w("ngModel",e.newCustomer.state),l(4),w("ngModel",e.newCustomer.pin),l(4),C("disabled",e.loading),l(),y(" ",e.loading?"Saving...":"Save Customer"," ")}}function Je(s,h){if(s&1&&(n(0,"div",103)(1,"strong"),a(2),M(3,"number"),r()()),s&2){let e=p(3);l(2),y("Change: \u20B9",k(3,1,e.change,"1.2-2"),"")}}function Xe(s,h){if(s&1){let e=I();n(0,"div",98)(1,"label",76),a(2,"Cash Received"),r(),n(3,"input",102),S("ngModelChange",function(t){m(e);let o=p(2);return v(o.cashAmount,t)||(o.cashAmount=t),c(t)}),g("input",function(){m(e);let t=p(2);return c(t.calculateChange())}),r(),E(4,Je,4,4,"div",103),r()}if(s&2){let e=p(2);l(3),w("ngModel",e.cashAmount),l(),b(e.change>0?4:-1)}}function et(s,h){s&1&&(f(0,"i",95),a(1," Cash "))}function tt(s,h){s&1&&(f(0,"i",32),a(1," Card "))}function it(s,h){s&1&&(f(0,"i",96),a(1," UPI "))}function ot(s,h){s&1&&(f(0,"i",97),a(1," Wallet "))}function nt(s,h){if(s&1){let e=I();n(0,"div",112)(1,"input",113),S("ngModelChange",function(t){m(e);let o=p().$implicit;return v(o.amount,t)||(o.amount=t),c(t)}),g("input",function(){m(e);let t=p().$implicit,o=p(3);return c(o.onMultiplePaymentAmountChange(t.method))})("blur",function(){m(e);let t=p().$implicit,o=p(3);return c(o.roundPaymentAmount(t))}),r()()}if(s&2){let e=p().$implicit;l(),w("ngModel",e.amount)}}function rt(s,h){if(s&1){let e=I();n(0,"div",105)(1,"div",109)(2,"input",110),g("change",function(){let t=m(e).$implicit,o=p(3);return c(o.toggleMultiplePayment(t.method))}),r(),n(3,"label",111),E(4,et,2,0)(5,tt,2,0)(6,it,2,0)(7,ot,2,0),r()(),E(8,nt,2,1,"div",112),r()}if(s&2){let e=h.$implicit;l(2),C("id","payment-"+e.method)("checked",e.enabled),l(),C("for","payment-"+e.method),l(),b(e.method==="cash"?4:-1),l(),b(e.method==="card"?5:-1),l(),b(e.method==="upi"?6:-1),l(),b(e.method==="wallet"?7:-1),l(),b(e.enabled?8:-1)}}function at(s,h){if(s&1&&(n(0,"div",107)(1,"span"),a(2,"Change:"),r(),n(3,"strong"),a(4),M(5,"number"),r()()),s&2){let e=p(3);l(4),y("\u20B9",k(5,1,e.getMultiplePaymentChange(),"1.2-2"),"")}}function st(s,h){if(s&1&&(n(0,"div",108)(1,"span"),a(2,"Remaining:"),r(),n(3,"strong"),a(4),M(5,"number"),r()()),s&2){let e=p(3);l(4),y("\u20B9",k(5,1,e.getRemainingMultiplePayment(),"1.2-2"),"")}}function lt(s,h){if(s&1&&(n(0,"div",99)(1,"label",76),a(2,"Select Payment Methods"),r(),n(3,"div",104),B(4,rt,9,8,"div",105,Re),r(),n(6,"div",106)(7,"div",26)(8,"span"),a(9,"Total Paid:"),r(),n(10,"strong"),a(11),M(12,"number"),r()(),n(13,"div",26)(14,"span"),a(15,"Order Total:"),r(),n(16,"strong"),a(17),M(18,"number"),r()(),E(19,at,6,4,"div",107)(20,st,6,4,"div",108),r()()),s&2){let e=p(2);l(4),W(e.multiplePayments),l(7),y("\u20B9",k(12,4,e.calculateMultiplePaymentTotal(),"1.2-2"),""),l(6),y("\u20B9",k(18,7,e.totals.total,"1.2-2"),""),l(2),b(e.getMultiplePaymentChange()>0?19:-1),l(),b(e.getRemainingMultiplePayment()>0?20:-1)}}function dt(s,h){if(s&1){let e=I();n(0,"div",68),g("click",function(){m(e);let t=p();return c(t.showPaymentModal=!1)}),n(1,"div",90),g("click",function(t){return m(e),c(t.stopPropagation())}),n(2,"div",70)(3,"h5"),a(4,"Process Payment"),r(),n(5,"button",71),g("click",function(){m(e);let t=p();return c(t.showPaymentModal=!1)}),a(6,"\xD7"),r()(),n(7,"div",72)(8,"div",91)(9,"h3"),a(10),M(11,"number"),r()(),n(12,"div",92)(13,"label",76),a(14,"Payment Method"),r(),n(15,"div",93)(16,"button",94),g("click",function(){m(e);let t=p();return t.paymentMethod="cash",c(t.calculateChange())}),f(17,"i",95),a(18," Cash "),r(),n(19,"button",94),g("click",function(){m(e);let t=p();return t.paymentMethod="card",c(t.calculateChange())}),f(20,"i",32),a(21," Card "),r(),n(22,"button",94),g("click",function(){m(e);let t=p();return t.paymentMethod="upi",c(t.calculateChange())}),f(23,"i",96),a(24," UPI "),r(),n(25,"button",94),g("click",function(){m(e);let t=p();return t.paymentMethod="wallet",c(t.calculateChange())}),f(26,"i",97),a(27," Wallet "),r()()(),E(28,Xe,5,2,"div",98)(29,lt,21,10,"div",99),n(30,"div",100)(31,"button",101),g("click",function(){m(e);let t=p();return c(t.showPaymentModal=!1)}),a(32,"Cancel"),r(),n(33,"button",29),g("click",function(){m(e);let t=p();return c(t.processPayment())}),f(34,"i",30),a(35),r()()()()()}if(s&2){let e=p();l(10),y("Total: \u20B9",k(11,25,e.totals.total,"1.2-2"),""),l(6),A("active",e.paymentMethod==="cash")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),A("active",e.paymentMethod==="card")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),A("active",e.paymentMethod==="upi")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),A("active",e.paymentMethod==="wallet")("disabled",e.paymentMethod==="multiple"),C("disabled",e.paymentMethod==="multiple"),l(3),b(e.paymentMethod==="cash"?28:-1),l(),b(e.paymentMethod==="multiple"?29:-1),l(4),C("disabled",e.loading||e.paymentMethod==="cash"&&e.cashAmount<e.totals.total||e.paymentMethod==="multiple"&&!e.isMultiplePaymentValid()),l(2),y(" ",e.loading?"Processing...":"Complete Payment"," ")}}var Ve=(()=>{class s{route;firestore;toast;authService;router;invoiceService;productSearchInput;storeId="";loading=!1;productSearch="";searchResults=[];showSearchResults=!1;customers=[];selectedCustomer=null;customerSearch="";showCustomerDropdown=!1;showAddCustomerModal=!1;status="publish";invoiceFormat="format1";orderItems=[];totals={subtotal:0,shipping:0,tax:0,total:0};allProducts=[];filteredProducts=[];selectedFilter="all";categories=[];collections=[];shippingSettings=null;taxSettings=null;pricingMode="inclusive";storeInfo=null;showPaymentModal=!1;paymentMethod="cash";cashAmount=0;change=0;multiplePayments=[{method:"cash",amount:0,enabled:!1},{method:"card",amount:0,enabled:!1},{method:"upi",amount:0,enabled:!1},{method:"wallet",amount:0,enabled:!1}];newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""};constructor(e,i,t,o,d,u){this.route=e,this.firestore=i,this.toast=t,this.authService=o,this.router=d,this.invoiceService=u}ngOnInit(){return P(this,null,function*(){let e=this.route.parent?.parent?.snapshot.paramMap.get("slug");if(!e){this.router.navigate(["/not-found"]);return}this.storeId=e,yield Promise.all([this.loadCustomers(),this.loadProducts(),this.loadCategories(),this.loadCollections(),this.loadSettings(),this.loadStoreInfo()])})}handleClickOutside(e){let i=e.target;!i.closest(".customer-dropdown")&&!i.closest(".search-results")&&(this.showCustomerDropdown=!1,this.showSearchResults=!1)}loadSettings(){return P(this,null,function*(){try{let e=O(this.firestore,`stores/${this.storeId}/settings/shipping`),i=yield U(e);i.exists()&&(this.shippingSettings=i.data());let t=O(this.firestore,`stores/${this.storeId}/settings/customisation`),o=yield U(t);if(o.exists()){let d=o.data();this.pricingMode=d.pricingMode||"inclusive"}}catch(e){console.error("Error loading settings:",e)}})}loadStoreInfo(){return P(this,null,function*(){try{let e=O(this.firestore,`stores/${this.storeId}`),i=yield U(e);i.exists()&&(this.storeInfo=i.data())}catch(e){console.error("Error loading store info:",e)}})}generateOrderNumber(){let e=Date.now(),i=Math.floor(Math.random()*1e3);return`ORD-${e}-${i}`}loadCustomers(){return P(this,null,function*(){try{let e=z(this.firestore,`stores/${this.storeId}/customers`),i=yield R(e);this.customers=i.docs.map(t=>q(V({id:t.id},t.data()),{fullName:`${t.data().firstName||""} ${t.data().lastName||""}`.trim()}))}catch(e){console.error("Error loading customers:",e)}})}filterCustomers(){if(!this.customerSearch){this.showCustomerDropdown=!1;return}this.showCustomerDropdown=!0}selectCustomer(e){this.selectedCustomer=e,this.customerSearch=e.fullName,this.showCustomerDropdown=!1}openAddCustomerModal(){this.showAddCustomerModal=!0}closeAddCustomerModal(){this.showAddCustomerModal=!1,this.newCustomer={firstName:"",lastName:"",phone:"",email:"",address:"",city:"",state:"",pin:""}}saveNewCustomer(){return P(this,null,function*(){if(!this.newCustomer.firstName||!this.newCustomer.phone||!this.newCustomer.email){this.toast.show("Please fill all required fields","error");return}this.loading=!0;try{let e=z(this.firestore,`stores/${this.storeId}/customers`);yield ce(e,q(V({},this.newCustomer),{createdAt:H.now()})),this.toast.show("Customer added successfully","success"),yield this.loadCustomers(),this.closeAddCustomerModal()}catch(e){console.error("Error saving customer:",e),this.toast.show("Failed to save customer","error")}finally{this.loading=!1}})}loadProducts(){return P(this,null,function*(){try{let e=z(this.firestore,`stores/${this.storeId}/products`),i=Q(e,G("activeStatus","==",!0)),t=yield R(i);this.allProducts=t.docs.map(o=>V({id:o.id},o.data())),this.filteredProducts=this.allProducts}catch(e){console.error("Error loading products:",e)}})}searchProducts(){return P(this,null,function*(){let e=this.productSearch.trim().toLowerCase();if(e.length<2){this.searchResults=[],this.showSearchResults=!1;return}try{let i=z(this.firestore,`stores/${this.storeId}/products`),t=Q(i,G("nameKeywords","array-contains",e),Y(10)),o=yield R(t),d=Q(i,G("sku","==",this.productSearch.toUpperCase()),Y(5)),u=yield R(d),T=new Map;o.docs.forEach(_=>{let x=_.data();T.set(_.id,V({id:_.id},x))}),u.docs.forEach(_=>{let x=_.data();T.set(_.id,V({id:_.id},x))}),this.searchResults=Array.from(T.values()),this.showSearchResults=this.searchResults.length>0}catch(i){console.error("Search error:",i),this.searchResults=[],this.showSearchResults=!1}})}addProductFromSearch(e){this.addProductToOrder(e),this.productSearch="",this.showSearchResults=!1,this.productSearchInput?.nativeElement?.focus()}addProductToOrder(e,i){let o=(e.sizes||[]).filter(x=>(x.inventory||0)>0);if(o.length===0){this.toast.show("Product out of stock","error");return}let d=i||o[0].label,u=o.find(x=>x.label===d);if(!u||(u.inventory||0)<=0){this.toast.show("Selected size out of stock","error");return}let T=u.price??e.price??0,_=this.orderItems.find(x=>x.productId===e.id&&x.selectedSize===d);_?(_.qty+=1,_.total=_.price*_.qty):this.orderItems.push({productId:e.id,name:e.name||"Unknown",sku:e.sku||"",sizes:o.map(x=>x.label),selectedSize:d,qty:1,price:T,total:T,photo:e.photos?.[0]||""}),this.calculateTotals()}updateQuantity(e,i){e.qty=Math.max(1,e.qty+i),e.total=e.price*e.qty,this.calculateTotals()}removeItem(e){this.orderItems=this.orderItems.filter(i=>i!==e),this.calculateTotals()}loadCategories(){return P(this,null,function*(){try{let e=z(this.firestore,`stores/${this.storeId}/category`),i=yield R(e);this.categories=i.docs.map(t=>V({id:t.id},t.data()))}catch(e){console.error("Error loading categories:",e)}})}loadCollections(){return P(this,null,function*(){try{let e=z(this.firestore,`stores/${this.storeId}/collections`),i=yield R(e);this.collections=i.docs.map(t=>V({id:t.id},t.data()))}catch(e){console.error("Error loading collections:",e)}})}filterByCategories(){this.selectedFilter="categories",this.filteredProducts=this.allProducts}filterByCollections(){this.selectedFilter="collections",this.filteredProducts=this.allProducts}calculateTotals(){if(this.totals.subtotal=this.orderItems.reduce((e,i)=>e+i.total,0),this.shippingSettings?.enabled){let e=this.shippingSettings.tiers||[],i=0;for(let t of e)if(this.totals.subtotal>=t.min&&(!t.max||this.totals.subtotal<=t.max)){i=t.rate||0;break}i===0&&this.shippingSettings.applyDefaultIfNoTier&&(i=this.shippingSettings.defaultRate||0),this.totals.shipping=i}else this.totals.shipping=0;this.totals.tax=this.totals.subtotal*.18,this.totals.total=this.totals.subtotal+this.totals.shipping+this.totals.tax}openPaymentModal(){if(this.orderItems.length===0){this.toast.show("Please add products to order","error");return}this.showPaymentModal=!0,this.cashAmount=this.totals.total,this.calculateChange()}calculateChange(){this.paymentMethod==="cash"&&this.cashAmount>=this.totals.total?this.change=Math.round((this.cashAmount-this.totals.total)*100)/100:this.change=0,this.cashAmount&&(this.cashAmount=Math.round(this.cashAmount*100)/100)}toggleMultiplePayment(e){let i=this.multiplePayments.find(t=>t.method===e);if(i)if(i.enabled=!i.enabled,!i.enabled)i.amount=0;else{let t=this.multiplePayments.filter(u=>u.enabled).length,o=this.calculateMultiplePaymentTotal(),d=this.totals.total-o;t===1?i.amount=this.totals.total:(t===2&&d>0,i.amount=0)}}calculateMultiplePaymentTotal(){return this.multiplePayments.filter(e=>e.enabled).reduce((e,i)=>e+(i.amount||0),0)}getMaxAmountForPayment(e){let i=this.multiplePayments.find(o=>o.method===e);if(!i||!i.enabled)return 0;let t=this.multiplePayments.filter(o=>o.enabled&&o.method!==e).reduce((o,d)=>o+(d.amount||0),0);return Math.max(0,this.totals.total-t)}roundPaymentAmount(e){e.amount!==null&&e.amount!==void 0?e.amount=Math.round(e.amount*100)/100:e.amount=0}onMultiplePaymentAmountChange(e){let i=this.multiplePayments.find(d=>d.method===e);if(!i||!i.enabled)return;i.amount!==null&&i.amount!==void 0&&(i.amount=Math.round(i.amount*100)/100);let t=this.multiplePayments.filter(d=>d.enabled&&d.method!==e);if(t.length===0)return;let o=i.amount||0;if(t.length===1){let d=t[0];if(d.amount>=this.totals.total-.01)d.amount=Math.max(0,Math.round((this.totals.total-o)*100)/100);else{let u=Math.max(0,this.totals.total-o);d.amount=Math.round(u*100)/100}}else{let d=t[0];if(d.amount>=this.totals.total-.01)d.amount=Math.max(0,Math.round((this.totals.total-o)*100)/100);else{let u=Math.max(0,this.totals.total-o);d.amount=Math.round(u*100)/100}for(let u=1;u<t.length;u++)t[u].amount=0}}getRemainingMultiplePayment(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,this.totals.total-e)}getMultiplePaymentChange(){let e=this.calculateMultiplePaymentTotal();return Math.max(0,e-this.totals.total)}isMultiplePaymentValid(){let e=this.calculateMultiplePaymentTotal();return this.multiplePayments.some(t=>t.enabled)&&e>=this.totals.total}getMultiplePaymentMethodString(){return`Multiple (${this.multiplePayments.filter(i=>i.enabled&&i.amount>0).map(i=>`${i.method.charAt(0).toUpperCase()+i.method.slice(1)}: \u20B9${i.amount.toFixed(2)}`).join(", ")})`}processPayment(){return P(this,null,function*(){if(this.paymentMethod==="multiple"&&!this.isMultiplePaymentValid()){this.toast.show("Total payment amount must equal or exceed the order total","error");return}if(this.paymentMethod==="cash"&&this.cashAmount<this.totals.total){this.toast.show("Insufficient cash amount","error");return}if(!this.selectedCustomer){this.toast.show("Please select a customer","error");return}this.loading=!0;try{if(!(yield this.authService.getCurrentUserId()))throw new Error("User not authenticated");let i={channel:"POS",paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,pricingMode:this.pricingMode,status:this.status==="publish"?"Completed":"Draft",createdAt:H.now(),firstName:this.selectedCustomer.firstName||"",lastName:this.selectedCustomer.lastName||"",email:this.selectedCustomer.email||"",phone:this.selectedCustomer.phone||"",address:this.selectedCustomer.address||"",apartment:this.selectedCustomer.apartment||"",landmark:this.selectedCustomer.landmark||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||"",customerId:this.selectedCustomer.id,items:this.orderItems.map(d=>({id:d.productId,productId:d.productId,name:d.name,quantity:d.qty,unitPrice:d.price,total:d.total,selectedSize:d.selectedSize,photos:[d.photo].filter(Boolean)})),subtotal:this.totals.subtotal,discount:0,shipping:this.totals.shipping,tax:{cgst:0,sgst:0,igst:this.totals.tax,total:this.totals.tax},total:this.totals.total,invoiceFormat:this.invoiceFormat},t=this.generateOrderNumber();i.orderNumber=t;let o="";yield pe(this.firestore,d=>P(this,null,function*(){let u=[],T=[];for(let x of this.orderItems){let F=O(this.firestore,`stores/${this.storeId}/products/${x.productId}`);u.push(F);let D=yield d.get(F);T.push({ref:F,snap:D,item:x})}let _=O(z(this.firestore,`stores/${this.storeId}/orders`));o=_.id,d.set(_,i);for(let{ref:x,snap:F,item:D}of T)if(F.exists()){let $e=(F.data()?.sizes||[]).map(j=>j.label===D.selectedSize?q(V({},j),{inventory:Math.max(0,(j.inventory||0)-D.qty)}):j);d.update(x,{sizes:$e})}})),this.toast.show("Order saved successfully!","success");try{let d={orderId:o,orderNumber:t,date:new Date,customer:{name:`${this.selectedCustomer.firstName||""} ${this.selectedCustomer.lastName||""}`.trim(),phone:this.selectedCustomer.phone||"",email:this.selectedCustomer.email||"",address:this.selectedCustomer.address||"",city:this.selectedCustomer.city||"",state:this.selectedCustomer.state||"",pin:this.selectedCustomer.pin||""},items:this.orderItems.map(u=>({name:u.name,sku:u.sku,size:u.selectedSize,quantity:u.qty,unitPrice:u.price,total:u.total})),subtotal:this.totals.subtotal,shipping:this.totals.shipping,tax:this.totals.tax,total:this.totals.total,paymentMethod:this.paymentMethod==="multiple"?this.getMultiplePaymentMethodString():this.paymentMethod,storeName:this.storeInfo?.name||"Store",storeAddress:this.storeInfo?.address||"",storePhone:this.storeInfo?.phone||"",storeEmail:this.storeInfo?.email||""};yield this.invoiceService.downloadInvoice(d,this.invoiceFormat)}catch(d){console.error("Invoice download error:",d),this.toast.show("Order saved but invoice download failed","error")}this.orderItems=[],this.selectedCustomer=null,this.customerSearch="",this.calculateTotals(),this.showPaymentModal=!1}catch(e){console.error("Payment error:",e);let i="Failed to process payment";e.message?i=e.message:e.code&&(i=`Error: ${e.code}`),this.toast.show(i,"error")}finally{this.loading=!1}})}saveAndPrint(){this.status="publish",this.openPaymentModal()}multiplePay(){this.paymentMethod="multiple",this.multiplePayments.forEach(e=>{e.enabled=!1,e.amount=0}),this.openPaymentModal()}cashPay(){this.paymentMethod="cash",this.openPaymentModal()}static \u0275fac=function(i){return new(i||s)(N(le),N(me),N(ke),N(Me),N(de),N(Ie))};static \u0275cmp=J({type:s,selectors:[["app-pos"]],viewQuery:function(i,t){if(i&1&&te(Be,5),i&2){let o;ie(o=oe())&&(t.productSearchInput=o.first)}},hostBindings:function(i,t){i&1&&g("click",function(d){return t.handleClickOutside(d)},!1,X)},standalone:!0,features:[re],decls:105,vars:33,consts:[["productSearchInput",""],[1,"pos-container"],[1,"pos-layout"],[1,"pos-left-panel"],[1,"add-product-section"],[1,"search-box"],[1,"bi","bi-search"],["type","text","placeholder","Search product name / SKU / scan bar code",1,"form-control",3,"ngModelChange","input","ngModel"],[1,"bi","bi-upc-scan","barcode-icon"],[1,"search-results"],[1,"form-row"],[1,"form-group"],[1,"customer-dropdown"],["type","text","placeholder","Select customer",1,"form-control",3,"ngModelChange","input","focus","ngModel"],[1,"btn","btn-success","btn-sm",3,"click"],[1,"bi","bi-plus-lg"],[1,"customer-dropdown-menu"],[1,"form-control",3,"ngModelChange","ngModel"],["value","draft"],["value","publish"],["value","format1"],["value","format2"],["value","format3"],[1,"order-summary"],[1,"order-table"],[1,"payment-summary"],[1,"summary-row"],[1,"summary-row","total-row"],[1,"action-buttons"],[1,"btn","btn-success","btn-lg",3,"click","disabled"],[1,"bi","bi-check-circle"],[1,"btn","btn-primary","btn-lg",3,"click","disabled"],[1,"bi","bi-credit-card"],[1,"btn","btn-secondary","btn-lg",3,"click","disabled"],[1,"bi","bi-cash-coin"],[1,"pos-right-panel"],[1,"filter-buttons"],[1,"btn","btn-success",3,"click"],[1,"products-grid"],[1,"empty-state"],[1,"modal-overlay"],[1,"search-result-item"],[1,"search-result-item",3,"click"],["alt","",1,"result-image",3,"src"],[1,"result-info"],[1,"result-name"],[1,"result-sku"],[1,"result-price"],[1,"customer-item"],[1,"customer-item",3,"click"],[1,"customer-name"],[1,"customer-contact"],["colspan","6",1,"text-center","text-muted"],[1,"product-cell"],["alt","",1,"product-thumb",3,"src"],[1,"product-name"],[1,"product-sku"],[1,"form-control","form-control-sm",3,"ngModelChange","change","ngModel"],[3,"value"],[1,"quantity-controls"],[1,"btn","btn-sm",3,"click"],[1,"btn","btn-sm","btn-danger",3,"click"],[1,"bi","bi-x"],[1,"product-card"],[1,"product-card",3,"click"],["alt","",1,"product-image",3,"src"],[1,"product-code"],[1,"product-description"],[1,"modal-overlay",3,"click"],[1,"modal-content",3,"click"],[1,"modal-header"],[1,"btn-close",3,"click"],[1,"modal-body"],[3,"ngSubmit"],[1,"row","g-3"],[1,"col-md-6"],[1,"form-label"],["type","text","name","firstName","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","lastName",1,"form-control",3,"ngModelChange","ngModel"],["type","tel","name","phone","required","",1,"form-control",3,"ngModelChange","ngModel"],["type","email","name","email","required","",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-12"],["type","text","name","address",1,"form-control",3,"ngModelChange","ngModel"],[1,"col-md-4"],["type","text","name","city",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","state",1,"form-control",3,"ngModelChange","ngModel"],["type","text","name","pin",1,"form-control",3,"ngModelChange","ngModel"],[1,"modal-actions","mt-3"],["type","button",1,"btn","btn-secondary",3,"click"],["type","submit",1,"btn","btn-success",3,"disabled"],[1,"modal-content","payment-modal",3,"click"],[1,"payment-total"],[1,"payment-methods"],[1,"payment-options"],[1,"btn","btn-outline-primary",3,"click","disabled"],[1,"bi","bi-cash"],[1,"bi","bi-phone"],[1,"bi","bi-wallet"],[1,"cash-payment"],[1,"multiple-payment"],[1,"modal-actions"],[1,"btn","btn-secondary",3,"click"],["type","number","placeholder","Enter amount",1,"form-control","form-control-lg",3,"ngModelChange","input","ngModel"],[1,"change-amount"],[1,"multiple-payment-methods"],[1,"multiple-payment-item"],[1,"multiple-payment-summary"],[1,"summary-row","change-row"],[1,"summary-row","remaining-row"],[1,"payment-checkbox"],["type","checkbox",3,"change","id","checked"],[1,"payment-method-label",3,"for"],[1,"payment-amount-input"],["type","number","placeholder","Enter amount","min","0","step","0.01",1,"form-control",3,"ngModelChange","input","blur","ngModel"]],template:function(i,t){if(i&1){let o=I();n(0,"div",1)(1,"div",2)(2,"div",3)(3,"div",4)(4,"div",5),f(5,"i",6),n(6,"input",7,0),S("ngModelChange",function(u){return m(o),v(t.productSearch,u)||(t.productSearch=u),c(u)}),g("input",function(){return m(o),c(t.searchProducts())}),r(),f(8,"i",8),r(),E(9,Oe,3,0,"div",9),r(),n(10,"div",10)(11,"div",11)(12,"label"),a(13,"Customer"),r(),n(14,"div",12)(15,"input",13),S("ngModelChange",function(u){return m(o),v(t.customerSearch,u)||(t.customerSearch=u),c(u)}),g("input",function(){return m(o),c(t.filterCustomers())})("focus",function(){return m(o),c(t.filterCustomers())}),r(),n(16,"button",14),g("click",function(){return m(o),c(t.openAddCustomerModal())}),f(17,"i",15),r(),E(18,qe,3,0,"div",16),r()(),n(19,"div",11)(20,"label"),a(21,"Status"),r(),n(22,"select",17),S("ngModelChange",function(u){return m(o),v(t.status,u)||(t.status=u),c(u)}),n(23,"option",18),a(24,"Draft"),r(),n(25,"option",19),a(26,"Publish"),r()()(),n(27,"div",11)(28,"label"),a(29,"Invoice Format"),r(),n(30,"select",17),S("ngModelChange",function(u){return m(o),v(t.invoiceFormat,u)||(t.invoiceFormat=u),c(u)}),n(31,"option",20),a(32,"Format 1 (Classic) \u2B50 Default"),r(),n(33,"option",21),a(34,"Format 2 (Modern)"),r(),n(35,"option",22),a(36,"Format 3 (Compact)"),r()()()(),n(37,"div",23)(38,"h6"),a(39,"Order Summary"),r(),n(40,"table",24)(41,"thead")(42,"tr")(43,"th"),a(44,"PRODUCT"),r(),n(45,"th"),a(46,"SIZES"),r(),n(47,"th"),a(48,"QTY"),r(),n(49,"th"),a(50,"PRICE"),r(),n(51,"th"),a(52,"TOTAL"),r(),f(53,"th"),r()(),n(54,"tbody"),E(55,Le,3,0,"tr")(56,Ge,2,0),r()()(),n(57,"div",25)(58,"h6"),a(59,"Payment Summary"),r(),n(60,"div",26)(61,"span"),a(62,"Subtotal (Gross Base):"),r(),n(63,"span"),a(64),M(65,"number"),r()(),n(66,"div",26)(67,"span"),a(68,"Shipping:"),r(),n(69,"span"),a(70),M(71,"number"),r()(),n(72,"div",26)(73,"span"),a(74,"Tax:"),r(),n(75,"span"),a(76),M(77,"number"),r()(),n(78,"div",27)(79,"span"),a(80,"Total:"),r(),n(81,"span"),a(82),M(83,"number"),r()()(),n(84,"div",28)(85,"button",29),g("click",function(){return m(o),c(t.saveAndPrint())}),f(86,"i",30),a(87," Save & Print "),r(),n(88,"button",31),g("click",function(){return m(o),c(t.multiplePay())}),f(89,"i",32),a(90," Multiple Pay "),r(),n(91,"button",33),g("click",function(){return m(o),c(t.cashPay())}),f(92,"i",34),a(93," Cash "),r()()(),n(94,"div",35)(95,"div",36)(96,"button",37),g("click",function(){return m(o),c(t.filterByCategories())}),a(97," All Categories "),r(),n(98,"button",37),g("click",function(){return m(o),c(t.filterByCollections())}),a(99," All Collections "),r()(),n(100,"div",38),E(101,He,3,0,"div",39)(102,Ke,2,0),r()()()(),E(103,Ze,47,10,"div",40)(104,dt,36,28,"div",40)}i&2&&(l(6),w("ngModel",t.productSearch),l(3),b(t.showSearchResults&&t.searchResults.length>0?9:-1),l(6),w("ngModel",t.customerSearch),l(3),b(t.showCustomerDropdown&&t.customers.length>0?18:-1),l(4),w("ngModel",t.status),l(8),w("ngModel",t.invoiceFormat),l(25),b(t.orderItems.length===0?55:56),l(9),y("\u20B9",k(65,21,t.totals.subtotal,"1.2-2"),""),l(6),y("\u20B9",k(71,24,t.totals.shipping,"1.2-2"),""),l(6),y("\u20B9",k(77,27,t.totals.tax,"1.2-2"),""),l(6),y("\u20B9",k(83,30,t.totals.total,"1.2-2"),""),l(3),C("disabled",t.orderItems.length===0||t.loading),l(3),C("disabled",t.orderItems.length===0||t.loading),l(3),C("disabled",t.orderItems.length===0||t.loading),l(5),A("active",t.selectedFilter==="categories"),l(2),A("active",t.selectedFilter==="collections"),l(3),b(t.filteredProducts.length===0?101:102),l(2),b(t.showAddCustomerModal?103:-1),l(),b(t.showPaymentModal?104:-1))},dependencies:[se,ae,Pe,_e,Ce,we,ue,be,ye,he,ge,Se,ve,xe,fe],styles:[`.pos-container{height:calc(100vh - 60px);background:#f5f5f5;padding:1rem;overflow:hidden}.pos-layout{display:grid;grid-template-columns:1fr 1fr;gap:1rem;height:100%}.pos-left-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.add-product-section{margin-bottom:1.5rem;position:relative}.search-box{display:flex;gap:.5rem;align-items:center;position:relative}.search-box i:first-child{position:absolute;left:12px;color:#666;z-index:1}.search-box .barcode-icon{position:absolute;right:12px;color:#666;z-index:1;font-size:1.1rem;cursor:pointer}.search-box .barcode-icon:hover{color:#28a745}.search-box input{flex:1;padding-left:35px;padding-right:40px}.search-results{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:300px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.search-result-item{display:flex;align-items:center;padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.search-result-item:hover{background:#f8f9fa}.search-result-item:last-child{border-bottom:none}.result-image{width:50px;height:50px;object-fit:cover;border-radius:4px;margin-right:.75rem}.result-info{flex:1}.result-name{font-weight:500;margin-bottom:.25rem}.result-sku{font-size:.85rem;color:#666;margin-bottom:.25rem}.result-price{font-weight:600;color:#28a745}.form-row{display:grid;grid-template-columns:2fr 1fr 1fr;gap:1rem;margin-bottom:1.5rem}.form-group{position:relative}.form-group label{font-size:.85rem;font-weight:500;margin-bottom:.25rem;display:block;color:#333}.customer-dropdown{position:relative;display:flex;gap:.25rem}.customer-dropdown-menu{position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #ddd;border-radius:4px;margin-top:.25rem;max-height:200px;overflow-y:auto;z-index:1000;box-shadow:0 4px 12px #00000026}.customer-item{padding:.75rem;border-bottom:1px solid #f0f0f0;cursor:pointer;transition:background .2s}.customer-item:hover{background:#f8f9fa}.customer-item:last-child{border-bottom:none}.customer-name{font-weight:500;margin-bottom:.25rem}.customer-contact{font-size:.85rem;color:#666}.order-summary{flex:1;margin-bottom:1.5rem;overflow-y:auto}.order-summary h6{font-weight:600;margin-bottom:1rem;color:#333}.order-table{width:100%;border-collapse:collapse;font-size:.9rem}.order-table thead{background:#f8f9fa;position:sticky;top:0}.order-table th{padding:.75rem;text-align:left;font-weight:600;font-size:.85rem;color:#666;border-bottom:2px solid #dee2e6}.order-table td{padding:.75rem;border-bottom:1px solid #f0f0f0;vertical-align:middle}.product-cell{display:flex;align-items:center;gap:.75rem}.product-thumb{width:50px;height:50px;object-fit:cover;border-radius:4px}.product-name{font-weight:500;margin-bottom:.25rem}.product-sku{font-size:.85rem;color:#666}.quantity-controls{display:flex;align-items:center;gap:.5rem}.quantity-controls button{width:30px;height:30px;padding:0;display:flex;align-items:center;justify-content:center}.payment-summary{background:#f8f9fa;padding:1rem;border-radius:4px;margin-bottom:1.5rem}.payment-summary h6{font-weight:600;margin-bottom:.75rem;color:#333}.summary-row{display:flex;justify-content:space-between;padding:.5rem 0;font-size:.9rem}.total-row{border-top:2px solid #dee2e6;margin-top:.5rem;padding-top:.75rem;font-weight:700;font-size:1.1rem;color:#28a745}.action-buttons{display:flex;gap:.75rem}.action-buttons .btn{flex:1;padding:.75rem;font-weight:600}.pos-right-panel{background:#fff;border-radius:8px;padding:1.5rem;display:flex;flex-direction:column;overflow-y:auto;box-shadow:0 2px 8px #0000001a}.filter-buttons{display:flex;gap:.75rem;margin-bottom:1.5rem}.filter-buttons .btn{flex:1;padding:.75rem;font-weight:600}.filter-buttons .btn.active{background:#28a745;border-color:#28a745;color:#fff}.products-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1rem;flex:1}.product-card{cursor:pointer;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;transition:transform .2s,box-shadow .2s}.product-card:hover{transform:translateY(-2px);box-shadow:0 4px 12px #00000026}.product-image{width:100%;height:180px;object-fit:cover}.product-code{padding:.5rem;font-size:.85rem;font-weight:600;color:#333;background:#f8f9fa}.product-description{padding:.5rem;font-size:.85rem;color:#666;line-height:1.4}.empty-state{text-align:center;padding:3rem;color:#999}.modal-overlay{position:fixed;inset:0;background:#00000080;display:flex;align-items:center;justify-content:center;z-index:2000}.modal-content{background:#fff;border-radius:8px;width:90%;max-width:600px;max-height:90vh;overflow-y:auto;box-shadow:0 4px 20px #0000004d}.modal-header{display:flex;justify-content:space-between;align-items:center;padding:1.5rem;border-bottom:1px solid #e0e0e0}.modal-header h5{margin:0;font-weight:600}.btn-close{background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;width:30px;height:30px;display:flex;align-items:center;justify-content:center;padding:0}.btn-close:hover{color:#333}.modal-body{padding:1.5rem}.payment-modal{max-width:500px}.payment-total{text-align:center;padding:1.5rem;background:#f8f9fa;border-radius:4px;margin-bottom:1.5rem}.payment-total h3{margin:0;color:#28a745;font-size:2rem}.payment-methods{margin-bottom:1.5rem}.payment-options{display:grid;grid-template-columns:repeat(2,1fr);gap:.75rem;margin-top:.75rem}.payment-options button{padding:1rem;font-size:1rem;display:flex;flex-direction:column;align-items:center;gap:.5rem}.payment-options button.active{background:#007bff;color:#fff;border-color:#007bff}.payment-options button.disabled{opacity:.5;cursor:not-allowed;pointer-events:none}.cash-payment{margin-bottom:1.5rem}.change-amount{margin-top:.75rem;padding:.75rem;background:#d4edda;border-radius:4px;text-align:center;color:#155724}.multiple-payment{margin-bottom:1.5rem}.multiple-payment-methods{display:flex;flex-direction:column;gap:1rem;margin-top:.75rem}.multiple-payment-item{display:flex;align-items:center;gap:1rem;padding:.75rem;border:1px solid #e0e0e0;border-radius:8px;background:#f8f9fa}.payment-checkbox{display:flex;align-items:center;flex:1;min-width:150px}.payment-checkbox input[type=checkbox]{width:18px;height:18px;margin-right:.75rem;cursor:pointer}.payment-method-label{display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:500;-webkit-user-select:none;user-select:none}.payment-amount-input{flex:1;max-width:200px;position:relative}.payment-amount-input input{width:100%}.payment-amount-input input.is-invalid{border-color:#dc3545;background-color:#fff5f5}.payment-amount-input .invalid-feedback{position:absolute;top:100%;left:0;width:100%;margin-top:.25rem;font-size:.875rem;color:#dc3545;background:#fff;padding:.25rem .5rem;border-radius:4px;box-shadow:0 2px 4px #0000001a;z-index:10}.multiple-payment-summary{margin-top:1.5rem;padding:1rem;background:#f8f9fa;border-radius:8px;border:1px solid #e0e0e0}.summary-row{display:flex;justify-content:space-between;align-items:center;padding:.5rem 0;font-size:.95rem}.summary-row:not(:last-child){border-bottom:1px solid #e0e0e0}.summary-row strong{font-size:1.1rem;color:#333}.change-row{color:#155724;background:#d4edda;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.remaining-row{color:#856404;background:#fff3cd;padding:.75rem;border-radius:4px;margin-top:.5rem;border:none!important}.modal-actions{display:flex;gap:.75rem;justify-content:flex-end}@media (max-width: 1200px){.pos-layout{grid-template-columns:1fr;grid-template-rows:auto 1fr}.pos-right-panel{max-height:400px}}@media (max-width: 768px){.form-row{grid-template-columns:1fr}.action-buttons{flex-direction:column}.products-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}
`],encapsulation:2})}return s})();var Mt=[{path:"",component:Ve,data:{title:"Point of Sale",breadcrumb:[{label:"POS",link:""}]}}];export{Mt as posRoutes};
