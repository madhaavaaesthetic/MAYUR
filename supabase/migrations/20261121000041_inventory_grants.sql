-- 041 · Stock tables are written only by the SECURITY DEFINER stock functions: remove the default
-- write privileges Supabase gives `authenticated` on new tables (RLS already blocked them; this is belt and braces).
revoke insert, update, delete, truncate on public.product_batches, public.stock_ledger, public.purchase_orders, public.po_items,
  public.grns, public.grn_items, public.stock_adjustments, public.stock_adjustment_items, public.stock_transfers,
  public.stock_transfer_items, public.stock_transfer_lines, public.inventory_series from authenticated;
revoke delete, truncate on public.product_categories, public.vendors, public.products, public.product_branch_settings from authenticated;
