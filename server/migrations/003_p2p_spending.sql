-- Zelle and Venmo payments you sent were marked as transfers and left out of spending.
-- Count them as spending now, unless you set the transfer flag yourself.
update transactions
set data = data - 'transfer', updated_at = now()
where amount < 0
  and (data->>'transfer')::boolean is true
  and not coalesce(data->'locked', '[]'::jsonb) ? 'transfer'
  and (raw_name ~* '\m(zelle|venmo)\M' or coalesce(merchant_name, '') ~* '\m(zelle|venmo)\M');
