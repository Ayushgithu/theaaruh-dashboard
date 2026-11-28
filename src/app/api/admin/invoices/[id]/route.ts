import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { InvoiceModel } from "@/models/Invoice";
import { HttpError, adminRoute } from "@/lib/api-helpers";
import { invoicePdf } from "@/lib/invoice-store";
import { invoiceFileName } from "@/lib/invoice-core";
import { pdfResponse } from "@/lib/pdf-response";

/** ?prices=0 prints a copy without prices (for a gift parcel); ?download=1 saves the file instead of opening it. */
export const GET = adminRoute(async (req, { params }) => {
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError("Invoice not found.", 404);
  await connectDB();
  const inv: any = await InvoiceModel.findById(id).lean();
  if (!inv) throw new HttpError("Invoice not found.", 404);
  const u = new URL(req.url);
  const bytes = await invoicePdf(inv, { hidePrices: u.searchParams.get("prices") === "0" ? true : undefined });
  return pdfResponse(bytes, invoiceFileName(inv.number), u.searchParams.get("download") === "1");
});l