import mongoose, { Schema } from "mongoose";

const ProductSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    type: { type: String, default: "clothing", index: true }, // always "clothing" now
    name: { type: String, required: true, trim: true },
    brand: { type: String, default: "", index: true },
    category: { type: String, required: true, index: true },
    tags: { type: [String], default: [] },
    price: { type: Number, required: true, min: 0, index: true },
    mrp: Number,
    stock: { type: String, enum: ["in-stock", "low", "out"], default: "in-stock" },
    stockCount: Number,
    quantity: { type: Number, min: 0 }, // units on hand; stock status is derived from this
    specs: { type: Schema.Types.Mixed, default: {} }, // ordered { label: value }
    highlights: { type: [String], default: [] },
    description: { type: String, default: "" },
    images: { type: [String], default: [] }, // /api/images/<id> URLs
    art: { type: Schema.Types.Mixed }, // vector placeholder shown when no photos
    sizes: { type: [new Schema({ label: { type: String, required: true }, qty: { type: Number, default: 0, min: 0 } }, { _id: false })], default: [] },
    colors: { type: [new Schema({ name: { type: String, required: true }, hex: String, images: { type: [String], default: [] } }, { _id: false })], default: [] },
    kidSizes: { type: [new Schema({ label: { type: String, required: true }, extra: { type: Number, default: 0, min: 0 } }, { _id: false })], default: [] }, // kids age sizes; no stock, only an extra price
    videoUrl: { type: String, default: "" },
    flashPrice: Number,
    flashEndsAt: Date,
    returnable: { type: Boolean, default: true },
    exchangeable: { type: Boolean, default: true },
    fabric: { type: String, default: "" },
    washCare: { type: String, default: "" },
    careIcons: { type: [String], default: [] }, // keys from lib/extras.ts (cotton, handwash, nobleach …); shown as icons on the product page
    customStitch: { type: Boolean, default: false }, // offers custom stitching (customer's own measurements) when it is switched on in Store rules
    reorderLevel: Number, // low-stock alert level for this product; empty = use the Store rules level
    sizeGuides: { type: [String], default: [] }, // slugs of the size charts that apply (Dashboard → Size guides); empty = show all
    fit: { type: String, default: "" },
    occasion: { type: String, default: "" },
    badges: { type: [String], default: [] },
    featured: { type: Boolean, default: false, index: true },
    views: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);

export const ProductModel = mongoose.models.Product || mongoose.model("Product", ProductSchema);