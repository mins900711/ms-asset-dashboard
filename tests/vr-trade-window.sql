-- Exercise a temporary copy of the sync function against synthetic rows only.
-- The production source, holdings, run log and cron jobs are never written.
begin;
create temp table state(id int, revision bigint, state jsonb);
create temp table asset_sync_runs(account text,cycle_date date,source_revision bigint,synced_at timestamptz,primary key(account,cycle_date));
create temp table portfolio_holdings(owner_key text,account_name text,asset_name text,quantity numeric,updated_at timestamptz);
create temp table ms_dashboard_assets(asset_name text,amount_krw numeric,updated_at timestamptz);
create temp table ms_dashboard_summary(singleton boolean,total_krw numeric,total_usd numeric,updated_at timestamptz);
create temp table market_prices(price_key text,is_active boolean,price numeric);
create temp table ms_asset_config(asset_name text,price_key text,fixed_price numeric,direct_value boolean,home_mode text,home_category text,special_role text,currency text,liability boolean);
insert into pg_temp.portfolio_holdings values ('dad','해외자산','TQQQ',0,null),('dad','해외자산','USD 현금 (TQQQ)',0,null),
 ('mom','해외자산','TQQQ',0,null),('mom','해외자산','USD 현금',0,null);
insert into pg_temp.market_prices values ('USD/KRW',true,1300);
insert into pg_temp.ms_asset_config select distinct asset_name,null,case when asset_name='TQQQ' then 100 else 1 end,false,'direct','테스트',null,'USD',false from pg_temp.portfolio_holdings;
insert into pg_temp.ms_dashboard_assets values ('테스트',0,null);
insert into pg_temp.ms_dashboard_summary values (true,0,0,null);
insert into pg_temp.state values (1,1,'{"demo":false,"baselineConfirmed":true,"records":[
 {"source":"web","account":"minsu","cycleDate":"2027-01-12","asOf":"2027-01-07","actualTradeDate":"2027-01-07","holdings":10,"pool":30},
 {"source":"web","account":"bobae","cycleDate":"2027-01-12","asOf":"2027-01-15","actualTradeDate":"2027-01-15","holdings":20,"pool":50},
 {"source":"web","account":"minsu","cycleDate":"2027-01-26","asOf":"2027-01-26","holdings":12,"pool":35},
 {"source":"web","account":"bobae","cycleDate":"2027-01-26","asOf":"2027-01-26","actualTradeDate":"2027-01-26","holdings":24,"pool":55},
 {"source":"web","account":"minsu","cycleDate":"2027-02-09","asOf":"2027-02-10","actualTradeDate":"2027-02-10","holdings":13,"pool":42},
 {"source":"excel","account":"bobae","cycleDate":"2027-02-09","asOf":"2027-02-09","holdings":27,"pool":38}
]}');
do $copy$
declare src text:=pg_get_functiondef('vr_private.sync_asset_dashboard(timestamptz)'::regprocedure);
begin
 execute replace(replace(src,'vr_private.','pg_temp.'),'public.','pg_temp.');
end $copy$;
do $test$
declare t record; result jsonb;
begin
 for t in select * from (values
  ('2027-01-08 09:00+09',0,0),('2027-01-13 08:59+09',0,0),
  ('2027-01-13 09:00+09',1,1030),('2027-01-13 09:01+09',0,1030),
  ('2027-01-14 09:00+09',0,1030),('2027-01-15 09:00+09',0,1030),
  ('2027-01-16 09:00+09',1,3080),('2027-01-16 09:01+09',0,3080),
  ('2027-01-20 09:00+09',0,3080),('2027-01-27 09:00+09',2,3690),
  ('2027-02-10 09:00+09',0,3690),('2027-02-11 09:00+09',1,3797)
 ) cases(run_at,expected,usd) loop
  result:=pg_temp.sync_asset_dashboard(t.run_at::timestamptz);
  if (result->>'imported')::int is distinct from t.expected or
     (select total_usd from pg_temp.ms_dashboard_summary) is distinct from t.usd then
   raise exception 'Unexpected sync at % (%)',t.run_at,result;
  end if;
 end loop;
 if (select count(*) from pg_temp.asset_sync_runs)<>5 or (select count(*) from pg_temp.asset_sync_runs where cycle_date='2027-01-12')<>2 then raise exception 'Wrong cycle keys'; end if;
end $test$;
select 'OK' as checks, count(*) as expected_syncs from pg_temp.asset_sync_runs;
rollback;
