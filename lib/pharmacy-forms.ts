import type { ProductInput, VendorInput } from "@/app/(admin)/pharmacy/actions";

/** Blank product / vendor forms, shared by the pharmacy page (server) and its forms (client). */
export const EMPTY_PRODUCT: ProductInput = {
  id: null, name: "", genericName: "", strength: "", sku: "", barcode: "", categoryId: "", kind: "otc", purpose: "resale", unit: "", packSize: "1",
  hsn: "", gstPct: "12", mrp: "", sellingPrice: "", batchTracked: true, reorderLevel: "0", storageNote: "", isActive: true,
};

export const EMPTY_VENDOR: VendorInput = { id: null, name: "", gstin: "", contactPerson: "", phone: "", email: "", address: "", notes: "", isActive: true };
