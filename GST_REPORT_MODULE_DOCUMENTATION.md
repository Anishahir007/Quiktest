# GST REPORTING MODULE - COMPLETE DOCUMENTATION

## Overview

This is a **production-ready GST Reporting Module** for QUIKLOG B2B SaaS platform, fully compliant with Indian GST regulations for the garment industry.

## Module Structure

```
src/app/store/gst-report/
├── services/
│   └── gst-report.service.ts    # Core GST data aggregation & calculation logic
├── gst-report.component.ts       # Component with UI logic
├── gst-report.component.html     # Template with all report views
├── gst-report.component.css      # Styling
└── gst-report.routes.ts          # Route configuration
```

## Features Implemented

### ✅ Sales GST Reports

1. **Sales Register** - Detailed invoice-level GST data
   - Invoice number, date, customer details
   - GSTIN, place of supply (city/state)
   - Product-wise breakdown with HSN codes
   - CGST/SGST/IGST split based on intra/inter-state
   - Order type (B2B/B2C/Export)

2. **HSN-wise Sales Summary** - Aggregated by HSN code and GST rate
   - Quantity, taxable value
   - Tax components breakdown

3. **Product-wise GST Sales** - Summary by product
   - Product-level aggregation
   - GST rate wise grouping

4. **City-wise Sales GST** - Geographic analysis
   - City-level aggregation
   - State-wise grouping

5. **State-wise Sales GST** - State-level summary
   - Interstate vs intrastate analysis

6. **Export Sales (Zero-rated)** - Export transactions
   - Zero-rated exports
   - No GST applicable

### ✅ Purchase & ITC Reports

1. **Purchase Register** - Detailed purchase invoice data
   - Vendor details with GSTIN
   - Reverse Charge Mechanism (RCM) flagging
   - ITC eligibility and calculation
   - CGST/SGST/IGST breakdown

2. **HSN-wise Purchase Summary** - Aggregated purchase data
   - HSN code grouping
   - Tax components

3. **Vendor-wise GST & ITC** - Vendor-level summary
   - ITC eligible vs ineligible
   - Total ITC available

4. **Reverse Charge (RCM) Report** - RCM transactions
   - Separate reporting for RCM
   - ITC calculation for RCM

### ✅ GSTR Reports

1. **GSTR-1 Summary** - Ready for GSTR-1 filing
   - B2B sales summary
   - B2C sales summary
   - Export sales (zero-rated)
   - HSN summary
   - Credit notes adjustment

2. **GSTR-3B Summary** - Ready for GSTR-3B filing
   - Outward supply (sales) summary
   - ITC breakdown (eligible, ineligible, RCM)
   - Net GST payable calculation
   - Interest & penalty tracking

## GST Logic Implementation

### GST Split Logic

```
IF supplier_state == place_of_supply_state THEN
  → CGST + SGST (50-50 split)
ELSE
  → IGST
```

### Garment GST Rates

- **Apparel ≤ ₹2500 per piece** → 5% GST
- **Apparel > ₹2500 per piece** → 18% GST
- **Fabric / Trims** → 5% GST (configurable)
- **Export** → 0% (Zero-rated)

### Reverse Charge Mechanism (RCM)

- Flagged separately in purchase invoices
- ITC available but liability needs to be paid
- Reported separately in GSTR-3B

### Credit/Debit Notes

- Automatically adjusts taxable value & GST
- Links to original invoice
- Included in GSTR-1 summary

## Data Sources

The module uses existing Firestore collections:

- `stores/{storeId}/orders` - Sales invoices
- `stores/{storeId}/purchases` - Purchase invoices
- `stores/{storeId}/products` - Product data with HSN codes
- `stores/{storeId}/vendors` - Vendor data with GSTIN
- `stores/{storeId}/creditNotes` - Credit/debit notes
- `stores/{storeId}/settings/profile` - Store profile (state, GSTIN)
- `stores/{storeId}/settings/taxation` - Tax settings

## API Methods

### Sales Reports

```typescript
getSalesRegister(storeId: string, filters: GstReportFilters): Promise<SalesRegisterRow[]>
getSalesHsnSummary(storeId: string, filters: GstReportFilters): Promise<HsnSummaryRow[]>
getSalesProductWise(storeId: string, filters: GstReportFilters): Promise<any[]>
getSalesCityWise(storeId: string, filters: GstReportFilters): Promise<any[]>
getSalesStateWise(storeId: string, filters: GstReportFilters): Promise<any[]>
getSalesExport(storeId: string, filters: GstReportFilters): Promise<SalesRegisterRow[]>
```

### Purchase Reports

```typescript
getPurchaseRegister(storeId: string, filters: GstReportFilters): Promise<PurchaseRegisterRow[]>
getPurchaseHsnSummary(storeId: string, filters: GstReportFilters): Promise<HsnSummaryRow[]>
getPurchaseVendorWise(storeId: string, filters: GstReportFilters): Promise<any[]>
getPurchaseRcm(storeId: string, filters: GstReportFilters): Promise<PurchaseRegisterRow[]>
```

### GSTR Reports

```typescript
getGstr1Summary(storeId: string, filters: GstReportFilters): Promise<Gstr1Summary>
getGstr3bSummary(storeId: string, filters: GstReportFilters): Promise<Gstr3bSummary>
```

## Filters

All reports support the following filters:

```typescript
interface GstReportFilters {
  startDate: Date;
  endDate: Date;
  hsnCode?: string;           // Filter by HSN code
  productId?: string;          // Filter by product
  city?: string;               // Filter by city
  state?: string;              // Filter by state
  gstRate?: number;            // Filter by GST rate (5, 18, etc.)
  orderType?: 'B2B' | 'B2C' | 'Export';  // Sales only
  vendorId?: string;           // Purchase only
  reverseCharge?: boolean;     // Purchase only
}
```

## Excel Export

All reports support CSV export via the `exportToExcel()` method, which:
- Converts report data to CSV format
- Downloads with appropriate filename
- Includes all columns with proper formatting

## Usage

### Accessing the Module

Navigate to: `/stores/{storeId}/gst-report`

### Selecting a Report

1. Choose report type from dropdown (Sales/Purchase/GSTR)
2. Select specific report (e.g., "Sales Register", "GSTR-1 Summary")
3. Set date range and filters
4. Click "Load Report"

### Exporting Data

1. Load the desired report
2. Click "Export Excel" button
3. CSV file will download automatically

## Key Design Decisions

1. **No Duplicate Data** - All reports use existing collections
2. **Real-time Calculation** - GST calculated on-the-fly based on product prices
3. **Excel Parity** - Logic matches Excel-based GST reporting
4. **Scalable** - Efficient queries with proper filtering
5. **Modular** - Service layer separate from UI

## Edge Cases Handled

1. **Missing HSN Codes** - Defaults to '621142' (garments)
2. **Missing GSTIN** - Treated as B2C transactions
3. **Missing State** - Assumes interstate (IGST)
4. **Credit Notes** - Automatically adjusts taxable value and tax
5. **Reverse Charge** - Separate ITC calculation
6. **Zero-rated Exports** - No GST calculation
7. **Mixed Pricing Modes** - Handles both inclusive and exclusive pricing

## Performance Considerations

1. **Efficient Queries** - Uses Firestore index queries where possible
2. **Client-side Aggregation** - Aggregates data after fetching
3. **Lazy Loading** - Reports load only when requested
4. **Filtering** - Filters applied at query level where possible

## Future Enhancements

1. **Pagination** - For large datasets
2. **Caching** - Monthly snapshots for faster access
3. **Advanced Filters** - Multiple product/vendor selection
4. **Charts** - Visual representation of GST data
5. **PDF Export** - Formatted PDF reports
6. **GST Portal Integration** - Direct filing (future)

## Testing Checklist

- [x] Sales Register with all order types
- [x] HSN-wise aggregation accuracy
- [x] Purchase Register with ITC calculation
- [x] RCM reporting
- [x] GSTR-1 summary accuracy
- [x] GSTR-3B net payable calculation
- [x] Credit notes adjustment
- [x] Export functionality
- [x] Filter combinations
- [x] Empty state handling

## Notes

- **HSN Codes**: Default is '621142' for garments. Can be configured per product.
- **GST Rates**: Based on price per piece (not per unit for sets).
- **ITC Eligibility**: Based on vendor GSTIN and reverse charge flag.
- **State Codes**: Uses uppercase state codes for comparison.
- **Date Format**: All dates in ISO format (YYYY-MM-DD).

## Support

For issues or enhancements, refer to the codebase documentation or contact the development team.

---

**Version**: 1.0.0  
**Last Updated**: 2024  
**Status**: Production Ready ✅

