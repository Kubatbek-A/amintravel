-- Custom migration (`drizzle-kit generate --custom --name supplier_voyager`), written by hand like
-- 0005: drizzle-kit models no rows. The third supplier, Voyager (online.voyagergroup.kg, SAMO
-- Online API like the first two): its variables are SUPPLIER_3_BASE_URL and SUPPLIER_3_API_TOKEN,
-- and without them it stays "not configured". Switched on by the column's default, as the first
-- two: until its first catalog sync it sells no direction, so no search asks it. Safe to run
-- again: a row with the code already there is left as it is (an administrator may have changed it).
INSERT INTO suppliers (code, name, adapter, env_index) VALUES
  ('voyager', 'Voyager', 'samo', 3)
ON CONFLICT (code) DO NOTHING;
