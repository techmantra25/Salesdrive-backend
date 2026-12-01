const numberToWords = require("./numberToWords");

// ---------------------------------------------------------------------------
// This file intentionally mirrors generateSalesOrderHTML.js structure,
// section-for-section, so a Bill (Tax Invoice) prints with the exact same
// header, retailer/details block, items table, summary, note/signature and
// channel-partners footer as a Sales Order — and, on multi-page bills, that
// entire block repeats on every page the same way it does for orders.
//
// DIFFERENCE FROM generateSalesOrderHTML.js: line items are always sorted
// by Product Type first, then Product Name, both A-Z, before pagination.
// See `sortLineItemsByTypeAndName` below.
// ---------------------------------------------------------------------------

const escapeHtml = (value) => {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const formatDate = (dateString) => {
  if (!dateString) return "";

  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatCurrency = (amount) => {
  const value = Number(amount);
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
};

const formatAmountInWords = (amount) => {
  const value = Number(amount) || 0;
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);

  if (!rupees && !paise) {
    return "Zero Rupees Only";
  }

  let text = `${numberToWords(rupees)} Rupees`;

  if (paise > 0) {
    text += ` and ${numberToWords(paise)} Paise`;
  }

  return `${text} Only`;
};

const getStatusLabel = (status) => {
  if (status === "Completed_Billed") return "Completely Billed";
  if (status === "Partially_Billed") return "Partially Billed";
  return status || "";
};

// ---------------------------------------------------------------------------
// SORTING — line items are always ordered by Product Type (A-Z) first, then
// Product Name (A-Z) within each type. This runs once, right after the
// zero-qty items are filtered out and before pagination, so it applies
// uniformly across every page of a multi-page bill.
//
// Falls back gracefully if a product has no explicit "type" field: it tries
// a few common field names, and items with no type sort after typed items
// but are still ordered by name among themselves.
// ---------------------------------------------------------------------------
const getProductType = (item) => {
  const product = item?.product || {};
  return (
    product?.type ||
    product?.productType ||
    product?.product_type ||
    product?.category ||
    product?.categoryName ||
    ""
  );
};

const getProductName = (item) => item?.product?.name || "";

const sortLineItemsByTypeAndName = (items) => {
  return items.slice().sort((a, b) => {
    const typeA = getProductType(a);
    const typeB = getProductType(b);

    // Items with no type are pushed after items that do have a type.
    if (!typeA && typeB) return 1;
    if (typeA && !typeB) return -1;

    const typeCompare = String(typeA).localeCompare(String(typeB), "en", {
      sensitivity: "base",
      numeric: true,
    });

    if (typeCompare !== 0) return typeCompare;

    return String(getProductName(a)).localeCompare(String(getProductName(b)), "en", {
      sensitivity: "base",
      numeric: true,
    });
  });
};

// Channel partner logos stored in Firebase — kept as constants so escapeHtml can be applied at render time
const CHANNEL_PARTNER_LOGOS = [
  {
    url: "https://firebasestorage.googleapis.com/v0/b/lux-file-storage.appspot.com/o/dms%2Fdms_1782883585753.png?alt=media",
    alt: "Ultra Max",
  },
  {
    url: "https://firebasestorage.googleapis.com/v0/b/lux-file-storage.appspot.com/o/dms%2Fdms_1782720406592.png?alt=media",
    alt: "TMT BAR",
  },
  {
    url: "https://firebasestorage.googleapis.com/v0/b/lux-file-storage.appspot.com/o/dms%2Fdms_1782720435420.png?alt=media",
    alt: "SKIPPER PIPES",
  },
  {
    url: "https://firebasestorage.googleapis.com/v0/b/lux-file-storage.appspot.com/o/dms%2Fdms_1782720467231.png?alt=media",
    alt: "DALMIA CEMENT",
  },
];

// ---------------------------------------------------------------------------
// PAGINATION CAPACITY — identical two-tier approach to the Sales Order file.
// Every page repeats the summary/bank/note/signature/footer block, so
// capacity is the same on every page.
// ---------------------------------------------------------------------------
const LAST_PAGE_ROWS_BASE = 20;
const LAST_PAGE_ROWS_MIN = 20;
const getPageRowBudget = () => LAST_PAGE_ROWS_BASE;

const paginateLineItems = (items) => {
  const rowsPerPage = Math.max(LAST_PAGE_ROWS_MIN, getPageRowBudget());

  if (items.length === 0) {
    return [[]];
  }

  const pages = [];
  let remaining = items.slice();

  while (remaining.length > 0) {
    pages.push(remaining.slice(0, rowsPerPage));
    remaining = remaining.slice(rowsPerPage);
  }

  return pages;
};

// ---------------------------------------------------------------------------
// Small render helpers — each returns a chunk of markup, repeated on every
// printed page instead of only once at the very top of the document.
// ---------------------------------------------------------------------------

const renderChannelPartnerImgs = () =>
  CHANNEL_PARTNER_LOGOS.map(
    ({ url, alt }) =>
      `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" title="${escapeHtml(alt)}" style="height:82px; width:110px; object-fit:contain; transform:scale(1.08);" onerror="this.style.display='none'">`,
  ).join("\n            ");

const renderCompanyHeader = (distributor, options) => `
          <!-- HEADER: logo left, company info right -->
          <div style="display:flex; align-items:center; justify-content:space-between; padding:6px 12px; border-bottom:1px solid #000;">
           <div style="flex:0 0 105px; height:105px; display:flex; align-items:center; justify-content:center;">
  <img
    src="${escapeHtml(
  options?.logoBase64 ||
  options?.logoUrl ||
  "https://firebasestorage.googleapis.com/v0/b/lux-file-storage.appspot.com/o/dms%2Fdms_1775744543343.png?alt=media",
)}"
    alt="Company Logo"
    style="width:100%; height:100%; object-fit:contain; display:block;"
    onerror="this.style.display='none'"
  />
</div>
            <div style="flex:1; text-align:right; padding-left:8px;">
  <div style="font-size:20px; font-weight:bold; letter-spacing:0.5px;">
    ${escapeHtml(distributor?.name || "Company Name")}
  </div>
              ${distributor?.address1
    ? `<div style="font-size:9px; margin-top:2px;">${escapeHtml(distributor.address1)}${distributor?.address2 ? `, ${escapeHtml(distributor.address2)}` : ""}</div>`
    : ""
  }
              <div style="font-size:9px; margin-top:1px;">
${distributor?.email ? `Email : ${escapeHtml(distributor.email)}` : ""}${distributor?.email && distributor?.phone ? ", " : ""}${distributor?.phone ? `Phone : ${escapeHtml(distributor.phone)}` : ""}              </div>
              ${distributor?.gst_no || distributor?.stateId?.name
    ? `<div style="font-size:9px; margin-top:1px;">${distributor?.gst_no ? `GSTIN: <strong>${escapeHtml(distributor.gst_no)}</strong>` : ""}${distributor?.gst_no && distributor?.stateId?.name ? " &nbsp;&nbsp; " : ""}${distributor?.stateId?.name ? `State: ${escapeHtml(distributor.stateId.name)}` : ""}</div>`
    : ""
  }
            </div>
          </div>

          <!-- TAX INVOICE TITLE -->
          <div style="text-align:center; padding:3px 0; border-bottom:1px solid #000; background:#fff;">
            <span style="font-size:10px; font-weight:bold; letter-spacing:2px; text-decoration:underline;">TAX INVOICE</span>
          </div>`;

const renderRetailerAndBillDetails = (
  retailer,
  bill,
  order,
  salesman,
  route,
) => `
          <!-- RETAILER + BILL DETAILS -->
          <table class="details-table">
            <tbody>
              <tr>
                <td class="left-section">
                  <table>
                    <tbody>
                      <tr>
                        <td colspan="2" class="bold" style="font-size:9px;">Retailer Details</td>
                      </tr>
                      <tr>
                        <td style="width: 30%; font-size:9px;">Name</td>
                        <td style="font-size:9px;">: <strong>${escapeHtml(retailer?.outletName || "")}</strong>${retailer?.outletUID ? ` (${escapeHtml(retailer.outletUID)})` : ""}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Outlet Code</td>
                        <td style="font-size:9px;">: ${escapeHtml(retailer?.outletCode || "")}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Add/City/Pincode</td>
                        <td style="font-size:9px;">: ${escapeHtml(retailer?.address1 || "")}${retailer?.city ? ` / ${escapeHtml(retailer.city)}` : ""}${retailer?.pin ? ` / ${escapeHtml(retailer.pin)}` : ""}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Phone No.</td>
                        <td style="font-size:9px;">: <strong>${escapeHtml(retailer?.mobile1 || "")}</strong></td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Email</td>
                        <td style="font-size:9px;">: ${escapeHtml(retailer?.email || "")}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">GSTIN No.</td>
                        <td style="font-size:9px;">: <strong>${escapeHtml(retailer?.gstin || "")}</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </td>

                <td class="right-section">
                  <table>
                    <tbody>
                    <tr>
                        <td colspan="2" class="bold" style="font-size:9px;">Bill Details</td>
                      </tr>
                      <tr>
                        <td style="width: 38%; font-size:9px;">Bill No.</td>
                        <td style="font-size:9px;">: <strong>${escapeHtml(bill?.new_billno || bill?.billNo || "")}</strong></td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Bill Date</td>
                        <td style="font-size:9px;">: ${escapeHtml(formatDate(bill?.createdAt))}</td>
                      </tr>
                      ${order?.orderNo
    ? `<tr>
                        <td style="font-size:9px;">Order No.</td>
                        <td style="font-size:9px;">: ${escapeHtml(order.orderNo)}</td>
                      </tr>`
    : ""
  }
                      ${order?.createdAt
    ? `<tr>
                        <td style="font-size:9px;">Order Date</td>
                        <td style="font-size:9px;">: ${escapeHtml(formatDate(order.createdAt))}</td>
                      </tr>`
    : ""
  }
                      ${order?.orderSource
    ? `<tr>
                        <td style="font-size:9px;">Order Source</td>
                        <td style="font-size:9px;">: ${escapeHtml(order.orderSource)}</td>
                      </tr>`
    : ""
  }
                                          ${order?.paymentMode || bill?.paymentMode
    ? `<tr>
                        <td style="font-size:9px;">Payment Mode</td>
                        <td style="font-size:9px;">: ${escapeHtml(order?.paymentMode || bill?.paymentMode)}</td>
                      </tr>`
    : ""
  }
                      <tr>
                        <td style="font-size:9px;">Sales Man</td>
                        <td style="font-size:9px;">: ${escapeHtml(salesman?.name || "")}${salesman?.empId ? ` (${escapeHtml(salesman.empId)})` : ""}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Beat</td>
                        <td style="font-size:9px;">: ${escapeHtml(route?.name || "")}${route?.code ? ` (${escapeHtml(route.code)})` : ""}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Status</td>
                        <td style="font-size:9px;">: ${escapeHtml(getStatusLabel(bill?.status))}</td>
                      </tr>
                                   ${bill?.vehicleNumber || bill?.loadSheetId?.vehicleId?.vehicle_no
    ? `<tr>
                        <td style="font-size:9px;">Vehicle No.</td>
                        <td style="font-size:9px;">: ${escapeHtml(bill?.vehicleNumber || bill?.loadSheetId?.vehicleId?.vehicle_no)}</td>
                      </tr>`
    : ""
  }
                      ${bill?.eWayBillNo || bill?.eInvoice?.eWayBillNo
    ? `<tr>
                        <td style="font-size:9px;">E-Way Bill No.</td>
                        <td style="font-size:9px;">: ${escapeHtml(bill?.eWayBillNo || bill?.eInvoice?.eWayBillNo)}</td>
                      </tr>`
    : ""
  }
                      <tr>
                        <td style="font-size:9px;">Remarks</td>
                        <td style="font-size:9px;">: ${escapeHtml(bill?.remark || "")}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>`;

// Minimum number of rows the items table should always show on any page,
// regardless of how many real line items landed on that page. If a page
// has fewer real items than this, the shortfall is padded out with blank
// "-" rows so the table never looks sparse/collapsed to just a couple rows.
const MIN_TABLE_ROWS = 20;

const renderBlankItemsRow = () => `
              <tr>
                <td class="text-center" style="font-size:9px;">-</td>
                <td class="text-left" style="font-size:9px;">-</td>
                <td class="text-right" style="font-size:9px;">-</td>
                <td class="text-right" style="font-size:9px;">-</td>
                <td class="text-right" style="font-size:9px;">-</td>
                <td class="text-center" style="font-size:9px;">-</td>
                <td class="text-right" style="font-size:9px;">-</td>
                <td class="text-right" style="font-size:9px;">-</td>
              </tr>`;

const renderItemsTable = (itemsForPage, startIndex, minRows = MIN_TABLE_ROWS) => {
  const blankRowsNeeded = Math.max(0, minRows - itemsForPage.length);

  return `
          <!-- LINE ITEMS TABLE (sorted by Product Type, then Product Name, A-Z) -->
          <table class="items-table">
            <thead>
              <tr>
                <th style="width: 3%;">SL</th>
                <th style="width: 24%; text-align:center;">Item Description</th>
                <th style="width: 7%; text-align:center;">HSN</th>
                <th style="width: 5%; text-align:center;">Qty</th>
                <th style="width: 8%; text-align:center;">MRP</th>
                <th style="width: 7%;">Disc%</th>
                <th style="width: 8%; text-align:center;">Basic Price</th>
                <th style="width: 10%; text-align:center;">Basic Amt</th>
              </tr>
            </thead>
            <tbody>
              ${itemsForPage
      .map((item, index) => {
        const product = item?.product || {};

        const discPct = Number(item?.totalDiscountPercentage || 0);
        const qty = Number(item?.billQty || 0);

        const mrp = Number(
          item?.price?.mrp_price || item?.price?.rlp_price || 0
        );

        // Basic Price / Basic Amt now derived the same way as the Sales
        // Order generator: taxableAmt (falling back to netAmt) is the row
        // total, and dividing by qty gives the effective per-unit price.
        const effectiveAmount = Number(item?.taxableAmt || item?.netAmt || 0);

        const effectivePrice = qty > 0 ? effectiveAmount / qty : 0;

        return `
              <tr>
                <td class="text-center" style="font-size:9px;">${startIndex + index + 1}</td>
                <td class="text-left" style="font-size:9px;">${escapeHtml(product?.name || "")}</td>
                <td class="text-right" style="font-size:9px;">${escapeHtml(product?.product_hsn_code || "")}</td>
                <td class="text-right" style="font-size:9px;">${qty}</td>
                <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(mrp))}</td>
                <td class="text-center" style="font-size:9px;">${discPct > 0 ? discPct.toFixed(2) + "%" : "0.00%"}</td>
                <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(effectivePrice))}</td>
                 <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(effectiveAmount))}</td>
              </tr>`;
      })
      .join("")}
              ${Array.from({ length: blankRowsNeeded }, renderBlankItemsRow).join("")}
            </tbody>
          </table>`;
};

const renderSummarySection = (
  bill,
  bankData,
  upiData,
  grossAmount,
  taxableAmount,
  invoiceAmount,
  roundOffAmount,
  netAmount,
) => `
          <!-- SUMMARY -->
          <table class="summary-table">
            <tbody>
              <tr>
                <td class="left-section">
                  <table>
                    <tbody>
                      <tr>
                        <td colspan="3" class="bold" style="font-size:9px;">E &amp; O.E</td>
                      </tr>

                      <tr>
                        <td colspan="3" style="padding-top:6px; font-size:9px;">
                          <strong>Amount In Words:</strong>
                        </td>
                      </tr>
                     <tr>
  <td colspan="3" class="bold" style="font-size:9px;">
    ${escapeHtml(formatAmountInWords(netAmount))}
  </td>
</tr>

<tr>
  <td colspan="3" style="padding:6px 0 0 0;">
    ${bankData?.bankName || upiData?.upiId
    ? `
        <table style="width:100%; border-collapse:collapse; border:1px solid #000;">
          <tbody>
            <tr>
              <td style="width:70%; padding:4px 6px; vertical-align:top; border-right:1px solid #000;">
                <table style="width:100%;">
                  <tbody>
                    <tr>
                      <td colspan="2" class="bold" style="font-size:11px;">Bank Details</td>
                    </tr>

                    ${bankData?.bankName
      ? `
                    <tr>
                      <td style="width:35%; font-size:9px;">Bank Name</td>
                      <td style="font-size:9px;">: ${escapeHtml(bankData.bankName)}</td>
                    </tr>
                    <tr>
                      <td style="font-size:9px;">Branch</td>
                      <td style="font-size:9px;">: ${escapeHtml(bankData.branchCode || "")}</td>
                    </tr>
                    <tr>
                      <td style="font-size:9px;">IFSC Code</td>
                      <td style="font-size:9px;">: ${escapeHtml(bankData.ifscCode || "")}</td>
                    </tr>
                    <tr>
                      <td style="font-size:9px;">Account Type</td>
                      <td style="font-size:9px;">: ${escapeHtml(bankData.accountType || "")}</td>
                    </tr>
                    <tr>
                      <td style="font-size:9px;">Account Number</td>
                      <td style="font-size:9px;">: ${escapeHtml(bankData.accountNumber || "")}</td>
                    </tr>
                    `
      : `
                    <tr>
                      <td colspan="2" style="font-size:9px;">
                        Bank details are not available.
                      </td>
                    </tr>`
    }

                  </tbody>
                </table>
              </td>

              <td style="width:30%; padding:4px 6px; vertical-align:top;">
                <table style="width:100%;">
                  <tbody>
                    <tr>
                      <td class="bold" style="font-size:9px;">UPI Details</td>
                    </tr>
                    <tr>
                      <td style="font-size:9px;">
                        ${upiData?.upiId
      ? escapeHtml(`UPI ID: ${upiData.upiId}`)
      : "UPI details are not available."
    }
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>

            </tr>
          </tbody>
        </table>
        `
    : `
        <table style="width:100%; border-collapse:collapse; border:1px solid #000;">
          <tbody>
            <tr>
              <td style="padding:6px; font-size:9px;">
                <strong>Bank Details</strong><br><br>
                <strong>Beneficiary :</strong> Infrawal Projects Private Limited<br>
                <strong>Bank :</strong> ICICI Bank<br>
                <strong>Branch :</strong> Liluah Branch<br>
                <strong>IFSC Code :</strong> ICIC0006948<br>
                <strong>A/C No :</strong> 694805501076<br>
                <strong>UPI ID :</strong> infra96577.ibz@icici
              </td>
            </tr>
          </tbody>
        </table>
        `
  }
  </td>
</tr>
                    </tbody>
                  </table>
                </td>

                <td class="right-section">
                  <table>
                    <tbody>
                      <tr>
                        <td style="width:60%; font-size:9px;">Gross Amount</td>
                        <td style="width:10%;" class="text-center" style="font-size:9px;">:</td>
                        <td style="width:30%;" class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(grossAmount))}</td>
                      </tr>

                      <tr>
                        <td style="font-size:9px;">Freight &amp; Handling Fee</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency((bill?.freightCharges || 0) + (bill?.handlingCharges || 0)))}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Taxable Amount</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(taxableAmount))}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">CGST</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(bill?.cgst))}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">SGST</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(bill?.sgst))}</td>
                      </tr>
                      ${Number(bill?.igst) > 0
    ? `<tr>
                        <td style="font-size:9px;">IGST</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(bill?.igst))}</td>
                      </tr>`
    : ""
  }
                      <tr>
                        <td style="font-size:9px;">Invoice Amount</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(invoiceAmount))}</td>
                      </tr>
                      <tr>
                        <td style="font-size:9px;">Round Off Amount</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(roundOffAmount))}</td>
                      </tr>
                      ${Number(bill?.cashDiscount) > 0 || bill?.cashDiscountApplied
    ? `<tr>
                        <td style="font-size:9px;">Cash Discount</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(bill?.cashDiscount))}</td>
                      </tr>`
    : ""
  }
                      ${Number(bill?.creditAmount) > 0
    ? `<tr>
                        <td style="font-size:9px;">Credit Note Adjustment</td>
                        <td class="text-center" style="font-size:9px;">:</td>
                        <td class="text-right" style="font-size:9px;">&#8377;${escapeHtml(formatCurrency(bill?.creditAmount))}</td>
                      </tr>`
    : ""
  }
                      <tr class="bold border-top-bold" style="font-weight:bold;">
                        <td style="padding-top:4px; font-size:9px;">Net Amount</td>
                        <td class="text-center" style="padding-top:4px; font-size:9px;">:</td>
                        <td class="text-right" style="padding-top:4px; font-size:9px;">&#8377;${escapeHtml(formatCurrency(netAmount))}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>`;

const renderNoteAndSignature = (distributor) => `
          <!-- NOTE & SIGNATURE -->
          <table style="width:100%; font-size:9px; border-bottom:1px solid #000;">
            <tbody>
              <tr>
                <td style="width:60%; vertical-align:top; padding:4px 6px;">
                  <strong>Note:</strong>
                  <ul style="margin:2px 0; padding-left:14px; font-size:9px;">
                    <li>Kindly incorporate plus/minus 5% variation in quantity at the time of delivery.</li>
                    <li>Test Certificate may be provided if required.</li>
                    <li>Inspection of materials if required may be done at our godown with prior information.</li>
                    <li>Unloading arrangement to be done by buyer.</li>
                  </ul>
                </td>
                <td style="width:40%; vertical-align:bottom; text-align:center; padding:4px 6px;">
                  <p class="bold" style="margin:2px 0; font-size:9px;">For ${escapeHtml(distributor?.name || "Company Name")}</p>
                  <div class="signature-line">
                    <p style="margin:2px 0; font-size:9px;">Authorised Signatory</p>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>`;

const renderChannelPartnersFooter = () => `
          <!-- CHANNEL PARTNERS FOOTER -->
          <div style="padding:4px 8px; border-top:1px solid #000;">
            <span style="font-size:9px; font-weight:bold; color:#555;">Channel Partners for:</span><br/>
            <div style="display:flex; align-items:center; justify-content:space-evenly; margin-top:3px; flex-wrap:wrap; gap:5px;">
              ${renderChannelPartnerImgs()}
            </div>
          </div>`;

const renderPageFooter = (pageNumber, totalPages, isLastPage) => `
          <!-- PAGE NUMBER / CONTINUATION NOTICE AT BOTTOM -->
          <div style="padding:3px 8px; text-align:center; font-size:9px; color:#555; border-top:1px solid #000;">
            ${isLastPage
    ? `Page ${pageNumber} of ${totalPages}`
    : `Continue to Page No. ${pageNumber + 1}`
  }
          </div>`;

const generateBillHTML = (bill, options = {}) => {
  const distributor = bill?.distributorId || {};
  const retailer = bill?.retailerId || {};
  const salesman = bill?.salesmanName || {};
  const route = bill?.routeId || {};
  const order = bill?.orderId || {};
  const bankData = bill?.bankData || {};
  const upiData = bill?.upiData || {};

  const validLineItems = Array.isArray(bill?.lineItems)
    ? bill.lineItems.filter((item) => (Number(item?.billQty) || 0) > 0)
    : [];

  // Always sort by Product Type then Product Name, A-Z, before doing any
  // amount calculations or pagination — so totals/pagination operate on
  // the same final ordering that gets printed.
  const sortedLineItems = sortLineItemsByTypeAndName(validLineItems);

  // Gross Amount is now derived the same way as the Sales Order generator:
  // the sum of each line item's taxableAmt (falling back to netAmt), rather
  // than the bill's standalone grossAmount field.
  const grossAmount = sortedLineItems.reduce((total, item) => {
    return total + (Number(item?.taxableAmt || item?.netAmt) || 0);
  }, 0);

  // Taxable Amount is read straight from the bill's taxableAmount field —
  // the same source the Sales Order generator uses for its "Taxable
  // Amount" summary row. Crucially, this stored value already has
  // freight/handling folded in (it isn't just grossAmount - discount), so
  // it must NOT be added to again below.
  const taxableAmount = Number(bill?.taxableAmount || 0);

  // FIX: Invoice Amount was previously computed as
  //   taxableAmount + freightCharges + handlingCharges + cgst + sgst + igst
  // which double-counted freight/handling, since bill.taxableAmount already
  // includes them. Freight & Handling Fee is still shown as its own line in
  // the summary for transparency, but it is purely informational and is no
  // longer added into the Invoice Amount total.
  const invoiceAmount =
    taxableAmount +
    (Number(bill?.cgst) || 0) +
    (Number(bill?.sgst) || 0) +
    (Number(bill?.igst) || 0);

  const roundOffAmount = Math.round(invoiceAmount);
  const netAmount = roundOffAmount - (Number(bill?.creditAmount) || 0);

  // ---------------------------------------------------------------------
  // Split line items into pages dynamically (see paginateLineItems above).
  // The full header/details/summary/note/signature/footer block repeats on
  // every page, same as the Sales Order generator.
  // ---------------------------------------------------------------------
  const pages = paginateLineItems(sortedLineItems);
  const totalPages = pages.length;

  const pagesHtml = pages
    .map((itemsForPage, pageIndex) => {
      const isLastPage = pageIndex === totalPages - 1;
      const startIndex = pages
        .slice(0, pageIndex)
        .reduce((sum, p) => sum + p.length, 0);

      return `
      <div class="document-container" style="${isLastPage ? "" : "page-break-after: always;"}">
        ${renderCompanyHeader(distributor, options)}
        ${renderRetailerAndBillDetails(retailer, bill, order, salesman, route)}
        ${renderItemsTable(itemsForPage, startIndex)}
        ${renderSummarySection(bill, bankData, upiData, grossAmount, taxableAmount, invoiceAmount, roundOffAmount, netAmount)}
        ${renderNoteAndSignature(distributor)}
        ${renderChannelPartnersFooter()}
        ${renderPageFooter(pageIndex + 1, totalPages, isLastPage)}
      </div>`;
    })
    .join("\n");

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${escapeHtml(bill?.new_billno || bill?.billNo ? "Invoice_" + (bill.new_billno || bill.billNo) : "Invoice")}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 8mm 10mm;
          }

          * {
            box-sizing: border-box;
          }
         body {
  font-family: Arial, sans-serif;
  margin: 0;
  padding: 0;
  font-size: 9.5px;
  line-height: 1.3;
  color: #000;
  background: #fff;
}
          .document-container {
            border: 1px solid #000;
            width: 100%;
            max-width: 210mm;
            margin: 0 auto;
            background: #fff;
            position: relative;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          .details-table,
          .items-table,
          .summary-table,
          .bank-table,
          .signature-table {
            border-bottom: 1px solid #000;
          }
          .details-table td,
          .summary-table td,
          .bank-table td,
          .signature-table td {
            vertical-align: top;
            padding: 2px 4px;
          }
          .left-section {
            width: 50%;
            border-right: 1px solid #000;
            padding: 4px 6px;
          }
          .right-section {
            width: 50%;
            padding: 4px 6px;
          }
          .items-table th {
            border-right: 1px solid #000;
            border-bottom: 1px solid #000;
            padding: 3px 2px;
            text-align: center;
            font-weight: bold;
            background: #f5f5f5;
            font-size: 8.5px;
          }
          .items-table td {
            border-right: 1px solid #000;
            border-bottom: 1px solid #eee;
            padding: 2px 2px;
            font-size: 8.5px;
          }
          .items-table th:last-child,
          .items-table td:last-child {
            border-right: none;
          }
          .border-top-bold {
            border-top: 2px solid #000;
          }
          .text-left  { text-align: left; }
          .text-center { text-align: center; }
          .text-right { text-align: right; }
          .bold { font-weight: bold; }
          .signature-line {
            border-top: 1px solid #000;
            width: 180px;
            margin: 30px auto 0 auto;
            padding-top: 4px;
            text-align: center;
          }

          /* Prevent awkward page breaks */
          .items-table tbody tr {
            page-break-inside: avoid;
          }

          .items-table tbody tr:last-child {
            page-break-after: avoid;
          }

          /* Keep header content together */
          .document-container > div:first-child {
            page-break-after: avoid;
          }

          /* Page break after table header */
          .items-table thead {
            page-break-after: avoid;
          }

          @media print {
            body {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }

            /* Hide print buttons */
            .print-btn, .close-btn {
              display: none !important;
            }
          }
        </style>
      </head>
      <body>
        ${pagesHtml}
      </body>
    </html>
  `;
};

module.exports = generateBillHTML;