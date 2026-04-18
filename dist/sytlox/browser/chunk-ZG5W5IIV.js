import{a as l}from"./chunk-JE4SLKSH.js";import{S as p}from"./chunk-IIHD3NO7.js";import{a as f}from"./chunk-P6KQUN7B.js";import{e as c,g as d}from"./chunk-RA2WU32H.js";var a=c(f());var u=(()=>{class i{downloadReturnInvoice(e){return d(this,null,function*(){let t=this.getReturnInvoiceTemplate(e);yield this.renderPdf(t,`return-invoice-${e.returnId}.pdf`)})}downloadCreditNote(e){return d(this,null,function*(){let t=this.getCreditNoteTemplate(e);yield this.renderPdf(t,`credit-note-${e.creditNoteId}.pdf`)})}downloadDebitNote(e){return d(this,null,function*(){let t=this.getDebitNoteTemplate(e);yield this.renderPdf(t,`debit-note-${e.debitNoteId}.pdf`)})}getReturnInvoiceTemplate(e){return`
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <!-- Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${e.storeName||"Store"}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${e.storeAddress||""}<br />
              Phone: ${e.storePhone||"N/A"} \xB7 Email: ${e.storeEmail||"N/A"}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #dc3545;">RETURN INVOICE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Return #: ${e.returnId}<br />
              Order #: ${e.orderId}<br />
              Date: ${e.date.toLocaleDateString("en-IN")}
            </div>
          </div>
        </div>

        <!-- Customer Info -->
        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Bill To:</h4>
          <div style="font-size: 13px; color: #555;">
            ${e.customer.name}<br />
            ${e.customer.address||""}<br />
            ${e.customer.city||""}, ${e.customer.state||""} - ${e.customer.pin||""}<br />
            Phone: ${e.customer.phone||"N/A"}<br />
            Email: ${e.customer.email||"N/A"}
          </div>
        </div>

        <!-- Return Items Table -->
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
          <thead>
            <tr style="background: #f8f9fa; border-bottom: 2px solid #dee2e6;">
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Item</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: center; font-weight: 600;">Qty</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Reason</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Unit Price</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${e.returnItems.map((t,o)=>`
              <tr style="${o%2===0?"background: #f8f9fa;":""}">
                <td style="border: 1px solid #dee2e6; padding: 10px;">${t.name}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: center;">${t.quantity}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px;">${this.getReasonLabel(t.reason)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">\u20B9${t.unitPrice.toFixed(2)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">\u20B9${t.total.toFixed(2)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <!-- Return Summary -->
        <div style="margin-left: auto; width: 300px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Return Subtotal:</span>
            <span>\u20B9${e.returnSubtotal.toFixed(2)}</span>
          </div>
          ${e.returnTax.cgst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>CGST:</span>
            <span>\u20B9${e.returnTax.cgst.toFixed(2)}</span>
          </div>
          `:""}
          ${e.returnTax.sgst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>SGST:</span>
            <span>\u20B9${e.returnTax.sgst.toFixed(2)}</span>
          </div>
          `:""}
          ${e.returnTax.igst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>IGST:</span>
            <span>\u20B9${e.returnTax.igst.toFixed(2)}</span>
          </div>
          `:""}
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Total Tax:</span>
            <span>\u20B9${e.returnTax.total.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333; margin-top: 8px;">
            <span style="font-weight: 600; font-size: 15px;">Return Total:</span>
            <span style="font-weight: 600; font-size: 15px; color: #dc3545;">\u20B9${e.returnTotal.toFixed(2)}</span>
          </div>
        </div>

        <!-- Refund Method -->
        <div style="margin-top: 24px; padding: 16px; background: #fff3cd; border: 1px solid #ffc107; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600; margin-bottom: 4px;">Refund Method:</div>
          <div style="font-size: 14px; font-weight: 600; color: #333;">${this.getRefundMethodLabel(e.refundMethod)}</div>
        </div>

        <!-- Footer -->
        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This is a computer-generated return invoice.</div>
          <div style="margin-top: 8px;">Thank you for your business!</div>
        </div>
      </div>
    `}getCreditNoteTemplate(e){return`
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${e.storeName||"Store"}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${e.storeAddress||""}<br />
              Phone: ${e.storePhone||"N/A"} \xB7 Email: ${e.storeEmail||"N/A"}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #0d6efd;">CREDIT NOTE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Credit Note #: ${e.creditNoteId}<br />
              Return #: ${e.returnId}<br />
              Order #: ${e.orderNumber||e.orderId}<br />
              Date: ${e.date.toLocaleDateString("en-IN")}
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Issued To:</h4>
          <div style="font-size: 13px; color: #555;">
            ${e.customer.name}<br />
            ${e.customer.address||""}<br />
            ${e.customer.city||""}, ${e.customer.state||""} - ${e.customer.pin||""}<br />
            Phone: ${e.customer.phone||"N/A"}<br />
            Email: ${e.customer.email||"N/A"}
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
          <thead>
            <tr style="background: #f8f9fa; border-bottom: 2px solid #dee2e6;">
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Item</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: center; font-weight: 600;">Qty</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Unit Price</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${e.items.map((t,o)=>`
              <tr style="${o%2===0?"background: #f8f9fa;":""}">
                <td style="border: 1px solid #dee2e6; padding: 10px;">${t.name}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: center;">${t.quantity}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">\u20B9${t.unitPrice.toFixed(2)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">\u20B9${t.total.toFixed(2)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div style="margin-left: auto; width: 300px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Subtotal:</span>
            <span>\u20B9${e.subtotal.toFixed(2)}</span>
          </div>
          ${e.tax.cgst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>CGST:</span>
            <span>\u20B9${e.tax.cgst.toFixed(2)}</span>
          </div>`:""}
          ${e.tax.sgst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>SGST:</span>
            <span>\u20B9${e.tax.sgst.toFixed(2)}</span>
          </div>`:""}
          ${e.tax.igst>0?`
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>IGST:</span>
            <span>\u20B9${e.tax.igst.toFixed(2)}</span>
          </div>`:""}
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Total Tax:</span>
            <span>\u20B9${e.tax.total.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333; margin-top: 8px;">
            <span style="font-weight: 600; font-size: 15px;">Credit Value:</span>
            <span style="font-weight: 600; font-size: 15px; color: #0d6efd;">\u20B9${e.total.toFixed(2)}</span>
          </div>
        </div>

        <div style="margin-top: 16px; padding: 16px; background: #e7f1ff; border: 1px solid #b6d4fe; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600;">Reason:</div>
          <div style="font-size: 13px; color: #333;">${e.reason||"Order return credit."}</div>
          ${e.notes?`<div style="font-size: 12px; color: #666; margin-top: 8px;">${e.notes}</div>`:""}
        </div>

        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This credit note can be redeemed against future purchases.</div>
          <div style="margin-top: 8px;">Thank you!</div>
        </div>
      </div>
    `}getDebitNoteTemplate(e){return`
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${e.storeName||"Store"}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${e.storeAddress||""}<br />
              Phone: ${e.storePhone||"N/A"} \xB7 Email: ${e.storeEmail||"N/A"}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #dc3545;">DEBIT NOTE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Debit Note #: ${e.debitNoteId}<br />
              Order #: ${e.orderNumber||e.orderId}<br />
              Date: ${e.date.toLocaleDateString("en-IN")}
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Customer:</h4>
          <div style="font-size: 13px; color: #555;">
            ${e.customer.name}<br />
            ${e.customer.address||""}<br />
            ${e.customer.city||""}, ${e.customer.state||""} - ${e.customer.pin||""}<br />
            Phone: ${e.customer.phone||"N/A"}<br />
            Email: ${e.customer.email||"N/A"}
          </div>
        </div>

        <div style="margin-left: auto; width: 320px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333;">
            <span style="font-weight: 600; font-size: 15px;">Debit Amount:</span>
            <span style="font-weight: 600; font-size: 15px; color: #dc3545;">\u20B9${Number(e.amount||0).toFixed(2)}</span>
          </div>
        </div>

        <div style="margin-top: 16px; padding: 16px; background: #fff5f5; border: 1px solid #fecaca; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600;">Reason:</div>
          <div style="font-size: 13px; color: #333;">${e.reason||"Amount due against tax invoice."}</div>
          ${e.notes?`<div style="font-size: 12px; color: #666; margin-top: 8px;">${e.notes}</div>`:""}
        </div>

        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This is a system-generated debit note.</div>
          <div style="margin-top: 8px;">Please settle the due amount as per terms.</div>
        </div>
      </div>
    `}renderPdf(e,t){return d(this,null,function*(){let o=document.createElement("div");o.style.position="absolute",o.style.left="-9999px",o.style.width="210mm",o.style.padding="20px",o.style.backgroundColor="white",o.innerHTML=e,document.body.appendChild(o);try{yield new Promise(m=>setTimeout(m,500));let s=yield(0,a.default)(o,{scale:2,useCORS:!0,allowTaint:!0,logging:!1,backgroundColor:"#ffffff"}),x=s.toDataURL("image/png"),n=new l("p","mm","a4"),r=n.internal.pageSize.getWidth(),g=s.height*r/s.width;n.addImage(x,"PNG",0,0,r,g,"","FAST"),n.save(t)}finally{document.body.removeChild(o)}})}getReasonLabel(e){return{defective:"Defective Product","wrong-item":"Wrong Item Received",damaged:"Damaged During Shipping","not-as-described":"Not As Described","size-issue":"Size Issue","color-issue":"Color Issue","quality-issue":"Quality Issue","customer-request":"Customer Request",other:"Other"}[e]||e}getRefundMethodLabel(e){return{cash:"Cash",card:"Card",upi:"UPI",wallet:"Wallet","credit-note":"Credit Note"}[e]||e}static \u0275fac=function(t){return new(t||i)};static \u0275prov=p({token:i,factory:i.\u0275fac,providedIn:"root"})}return i})();export{u as a};
