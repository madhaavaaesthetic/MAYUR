-- Branch GSTINs supplied by the client (2026-11-18). Check digits verified before applying.
-- State codes: 21 Odisha (Berhampur), 27 Maharashtra (Thane), 08 Rajasthan (Bhiwadi).
update public.branches set gstin = v.gstin
from (values ('BAM','21CWQPS6868C1Z2'), ('TNA','27CWQPS6868C1ZQ'), ('BW','08CWQPS6868C1ZQ')) as v(code, gstin)
where branches.code = v.code;
